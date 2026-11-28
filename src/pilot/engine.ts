import {
  instructionsForTask,
  audioConstraints,
  id,
  errorText,
  requestMicrophone,
  microphoneErrorKind,
} from "./types";
import type {
  AudioChunk,
  AudioSegment,
  MicrophoneErrorKind,
  RecordingContext,
  ThinkAloudPhase,
  Configuration,
  DraftField,
  Gap,
  Message,
  RawEvent,
  Session,
  Snapshot,
} from "./types";
import { Journal } from "./storage";
import { messagesFromEvents } from "./export";
import { readSse } from "./stream";
import { apiFetch } from "./access";

/** Removing at least this many characters at once logs the text as it was just before. */
export const DRAFT_REMOVAL_CHARS = 5;

const plain = (text: string) =>
  text
    .replace(/[*_`#>|~[\]()-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Characters taken out of `before` to reach `after` (outside their common prefix and suffix). */
function removedChars(before: string, after: string) {
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  )
    start++;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end++;
  return before.length - start - end;
}

interface DraftState {
  current: string;
  logged: string;
}

/** What the participant sees about the most recent recording. "saved" only after local storage confirmed every chunk. */
export interface SegmentStatus {
  segment_id: string;
  number: number;
  status: "saving" | "saved" | "failed" | "uncertain";
}
export interface RecordingFailure {
  kind: MicrophoneErrorKind | "stopped_unexpectedly" | "storage_blocked";
  message: string;
}

export class SessionEngine {
  readonly session: Session;
  readonly events: RawEvent[] = [];
  readonly audio: AudioChunk[] = [];
  readonly journal: Journal;
  recording = false;
  busy = false;
  ending = false;
  recorder: MediaRecorder | null = null;
  stream: MediaStream | null = null;
  private controller: AbortController | null = null;
  private requestDone: Promise<void> | null = null;
  private stopDone: Promise<void> | null = null;
  private recordingPromise: Promise<void> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private cleanups: (() => void)[] = [];
  /** Stops the recorder of the segment in progress, if any. */
  private currentStop: ((reason: string) => void) | null = null;
  private currentSegment: AudioSegment | null = null;
  /** True once the microphone is open and the recorder start was called. */
  private awaitingRecorderStart = false;
  private stopping: Promise<void> | null = null;
  private saving: Promise<void> | null = null;
  /** Think-aloud phase now (see ThinkAloudPhase); a running recording records it as phase spans. */
  phase: ThinkAloudPhase = "before_prompt";
  /** 1-based number of the message the participant is about to write. */
  turn = 1;
  private phaseTurn = 1;
  /** Chat message box: locked before each message until a recording is stopped or the step skipped. */
  gateOpen = false;
  /** Final answer area: the same gate, once, before writing the final answer. */
  finalGateOpen = false;
  /** The final answer area is open; chat writing is closed meanwhile. */
  finalOpen = false;
  private chatPhase: Extract<
    ThinkAloudPhase,
    "before_prompt" | "composing" | "waiting" | "responding"
  > = "before_prompt";
  private finalPhase: Extract<
    ThinkAloudPhase,
    "before_final" | "final_writing"
  > = "before_final";
  /** Most recent recording, for the save indicator. */
  segmentStatus: SegmentStatus | null = null;
  /** Last recording failure to show to the participant; cleared on the next start. */
  recordingFailure: RecordingFailure | null = null;
  private lastHeartbeat = 0;
  private requestIds: { request_id: string; message_id: string } | null = null;
  private drafts: Record<DraftField, DraftState> = {
    prompt: { current: "", logged: "" },
    final_answer: { current: "", logged: "" },
  };
  constructor(
    participantId: string,
    config: Configuration,
    private changed: () => void,
  ) {
    const start = performance.now();
    this.session = {
      schema_version: "comparethink-session-v1",
      session_id: id(),
      participant_id: participantId,
      ui_language: config.task.language === "ko" ? "ko" : "en",
      config: structuredClone(config),
      instructions: instructionsForTask(config.task),
      collection_policy: {
        version: "draft-moments-v1",
        draft_capture: true,
        audio: "participant_segments",
        think_aloud: "gated-phase-spans-v1",
        timing: "client-observed",
      },
      clock: {
        origin_utc: new Date(performance.timeOrigin + start).toISOString(),
        performance_time_origin_ms: performance.timeOrigin,
        start_performance_ms: start,
        unit: "ms",
        method:
          "t_ms = performance.now() - start_performance_ms; UTC anchor = performance.timeOrigin + start_performance_ms",
      },
      status: "active",
      collection_status: "collecting",
      issues: [],
      gaps: [],
      audio_segments: [],
      last_sequence: 0,
      last_t_ms: 0,
      environment: {
        user_agent: navigator.userAgent,
        language: navigator.language,
        audio_constraints: audioConstraints,
      },
    };
    this.journal = new Journal(changed, (e) => {
      this.issue("storage", errorText(e));
      this.openGap("storage", errorText(e));
      this.log("storage_error", {
        error: errorText(e),
        pending_writes: this.journal.pending.length,
        retained_in_memory: true,
      });
    });
    this.journal.enqueue({ session: this.session, create: true });
    this.log("session_created", {
      instructions: this.session.instructions,
      task_id: config.task.task_id,
      task_kind: config.task.kind,
      ui_language: this.session.ui_language,
    });
  }
  now() {
    return Math.max(
      this.session.last_t_ms,
      Math.round(
        (performance.now() - this.session.clock.start_performance_ms) * 1000,
      ) / 1000,
    );
  }
  log(type: string, payload: Record<string, unknown> = {}, audio?: AudioChunk) {
    const event: RawEvent = {
      event_id: id(),
      session_id: this.session.session_id,
      sequence: ++this.session.last_sequence,
      t_ms: this.now(),
      type,
      payload: structuredClone(payload),
    };
    this.session.last_t_ms = event.t_ms;
    this.events.push(event);
    this.journal.enqueue({ session: this.session, event, audio });
    this.changed();
    return event;
  }
  private issue(kind: string, detail: string) {
    const text = `${kind}: ${detail}`;
    if (!this.session.issues.includes(text)) this.session.issues.push(text);
    this.session.collection_status = "incomplete";
  }
  private openGap(kind: string, reason: string, start = this.now()) {
    const gap: Gap = { kind, start_t_ms: start, reason };
    this.session.gaps.push(gap);
    this.log("collection_gap_started", { ...gap });
    return gap;
  }
  private closeGaps(kind: string) {
    for (const gap of this.session.gaps)
      if (gap.kind === kind && gap.end_t_ms === undefined) {
        gap.end_t_ms = this.now();
        this.log("collection_gap_ended", { ...gap });
      }
  }
  get audioHealthy() {
    return (
      this.recording &&
      Boolean(
        this.stream
          ?.getAudioTracks()
          .some((t) => t.readyState === "live" && !t.muted),
      )
    );
  }
  private get collecting() {
    return this.session.status === "active" && !this.ending;
  }
  private snapshotDraft(
    field: DraftField,
    reason: "before_deletion" | "unsent_at_end",
  ) {
    const d = this.drafts[field];
    if (!d.current || d.current === d.logged || !this.collecting) return;
    d.logged = d.current;
    this.log("draft_snapshot", { field, reason, text: d.current });
  }
  /**
   * Call on every change of an input box. Only specific moments are logged, never each
   * keystroke: `draft_started` when an empty box gets text, and the text as it was just
   * before a deletion of DRAFT_REMOVAL_CHARS or more, so writing something and then
   * removing it is kept.
   */
  draft(field: DraftField, text: string) {
    if (!this.collecting) return;
    // "Before writing" lasts until the first keystroke, so a recording made after an accidental
    // stop (or an afterthought) before typing still belongs to it.
    if (text) {
      if (
        field === "prompt" &&
        this.chatPhase === "before_prompt" &&
        this.gateOpen
      ) {
        this.chatPhase = "composing";
        this.updatePhase();
      }
      if (
        field === "final_answer" &&
        this.finalPhase === "before_final" &&
        this.finalGateOpen
      ) {
        this.finalPhase = "final_writing";
        this.updatePhase();
      }
    }
    const d = this.drafts[field];
    if (text === d.current) return;
    if (!d.current && text) {
      d.current = d.logged = text;
      this.log("draft_started", { field, text, ai_busy: this.busy });
      return;
    }
    if (removedChars(d.current, text) >= DRAFT_REMOVAL_CHARS)
      this.snapshotDraft(field, "before_deletion");
    d.current = text;
  }
  /** Pasted text and, when it can be found, the chat message it came from. */
  paste(field: DraftField, text: string) {
    if (!this.collecting || !text) return;
    const needle = plain(text);
    const source =
      needle.length >= 4
        ? this.messages.find((m) => plain(m.content).includes(needle))
        : undefined;
    this.log("draft_pasted", {
      field,
      text,
      source: source
        ? source.role === "assistant"
          ? "ai_message"
          : "own_message"
        : "unknown",
      source_message_id: source?.message_id ?? null,
    });
  }
  /** The participant opened part of the task data: a data tab, or an attraction's reviews. */
  taskDataViewed(payload: Record<string, unknown>) {
    if (this.collecting) this.log("task_data_viewed", payload);
  }
  /** The final answer area was opened or closed. */
  finalPanel(open: boolean) {
    if (!this.collecting) return;
    this.finalOpen = open;
    this.log("final_panel_toggled", { open });
    if (open && !this.finalGateOpen)
      this.log("think_aloud_gate_locked", { gate: "final", turn: this.turn });
    this.updatePhase();
  }
  private resetDraft(field: DraftField) {
    this.drafts[field] = { current: "", logged: "" };
  }
  get messages(): Message[] {
    return messagesFromEvents(this.events);
  }
  get snapshot(): Snapshot {
    return { session: this.session, events: this.events, audio: this.audio };
  }
  async start() {
    if (!(await this.journal.flush()))
      throw new Error(
        "Could not initialize local storage. Retry saving before starting a new session.",
      );
    // Recording is off at task start; the participant starts each recording with the button.
    this.session.task_started_t_ms = this.now();
    this.log("task_started", {
      task_id: this.session.config.task.task_id,
      task_version: this.session.config.task.version,
      recording: false,
    });
    this.log("think_aloud_phase", { phase: this.phase, turn: this.turn });
    this.log("think_aloud_gate_locked", { gate: "prompt", turn: this.turn });
    this.listen();
  }
  /** The chat box accepts text only while writing: after its gate, not while the AI answers, and not while the final answer area is open. */
  get canWrite() {
    return this.collecting && this.gateOpen && !this.busy && !this.finalOpen;
  }
  get canWriteFinal() {
    return this.collecting && this.finalOpen && this.finalGateOpen;
  }
  /** The gate the participant must clear now by stopping a recording or skipping, if any. */
  get gate(): "prompt" | "final" | null {
    if (!this.collecting || this.busy) return null;
    if (this.finalOpen) return this.finalGateOpen ? null : "final";
    return this.gateOpen ? null : "prompt";
  }
  get inputLocked() {
    return this.gate !== null;
  }
  /** Skip thinking aloud at the current gate. Not available while a recording is running. */
  skipThinkAloud() {
    const gate = this.gate;
    if (!gate || this.recording || this.recordingPromise) return;
    this.log("think_aloud_skipped", {
      gate,
      phase: this.phase,
      turn: this.turn,
    });
    this.openGate(gate, "skip");
  }
  private openGate(
    gate: "prompt" | "final",
    by: "recording" | "skip",
    segmentId?: string,
  ) {
    if (gate === "final") this.finalGateOpen = true;
    else this.gateOpen = true;
    this.log("think_aloud_gate_opened", {
      gate,
      turn: this.turn,
      by,
      segment_id: segmentId ?? null,
    });
    this.changed();
  }
  /**
   * Recomputes the phase. Recordings are never cut at a phase change: the running recording
   * closes its current phase span and opens the next one at this exact moment.
   */
  private updatePhase() {
    if (!this.collecting) return;
    const phase =
      this.busy || !this.finalOpen ? this.chatPhase : this.finalPhase;
    if (phase === this.phase && this.turn === this.phaseTurn) return;
    this.phase = phase;
    this.phaseTurn = this.turn;
    const segment = this.recording ? this.currentSegment : null;
    const at = this.log("think_aloud_phase", {
      phase,
      turn: this.turn,
      recording_segment_id: segment?.segment_id ?? null,
    }).t_ms;
    const spans = segment?.phase_spans;
    if (spans?.length) {
      spans[spans.length - 1].end_t_ms = at;
      spans.push({ phase, turn: this.turn, start_t_ms: at });
    }
    this.changed();
  }
  /** A recording is being started (microphone opening) or stopped (final chunk and save pending). */
  get recordingStarting() {
    return this.recordingPromise !== null;
  }
  get recordingStopping() {
    return this.stopping !== null;
  }
  /** Elapsed time of the recording in progress, or null. */
  get recordingElapsed() {
    return this.recording && this.currentSegment
      ? this.now() - this.currentSegment.started_t_ms
      : null;
  }
  /** One button: start a new recording, or stop the one in progress. Presses while starting or stopping are ignored. */
  toggleRecording(): Promise<void> {
    if (this.recordingPromise) return this.recordingPromise;
    if (this.stopping) return this.stopping;
    return this.recording
      ? this.stopRecording("participant_stop")
      : this.startRecording();
  }
  private recordingContext(): RecordingContext {
    const last = this.messages.at(-1);
    let finalPanelOpen = false;
    let promptsSent = 0;
    for (const event of this.events) {
      if (event.type === "prompt_sent") promptsSent++;
      if (event.type === "final_panel_toggled")
        finalPanelOpen = Boolean(event.payload.open);
    }
    return {
      prompts_sent: promptsSent,
      last_message_id: last?.message_id ?? null,
      last_message_role: last?.role ?? null,
      last_message_status: last?.status ?? null,
      ai_busy: this.busy,
      ai_request_id: this.requestIds?.request_id ?? null,
      final_panel_open: finalPanelOpen,
      last_event_sequence: this.session.last_sequence,
    };
  }
  startRecording(): Promise<void> {
    if (this.recordingPromise) return this.recordingPromise;
    if (this.recording || this.stopping || !this.collecting)
      return Promise.resolve();
    if (this.journal.blocked) {
      this.recordingFailure = {
        kind: "storage_blocked",
        message: this.journal.lastError ?? "Local storage failed",
      };
      this.changed();
      return Promise.resolve();
    }
    this.recordingFailure = null;
    const context = this.recordingContext();
    const requested = this.log("recording_start_requested", {
      reason: "participant",
      context,
    });
    this.recordingPromise = this.beginRecording(requested.t_ms, context)
      .catch((e) => {
        // The task ended while the microphone was opening: nothing was recorded or lost.
        if (!this.collecting) {
          this.log("recording_start_cancelled", {
            reason: "session_end",
            error: errorText(e),
          });
          return;
        }
        if (!this.recording) {
          this.stream?.getTracks().forEach((t) => t.stop());
          this.stream = null;
        }
        const kind = microphoneErrorKind(e);
        this.recordingFailure = { kind, message: errorText(e) };
        this.issue("recording", errorText(e));
        this.log("recording_error", {
          error: errorText(e),
          error_kind: kind,
          phase: "start",
        });
      })
      .finally(() => {
        this.recordingPromise = null;
        this.awaitingRecorderStart = false;
        this.changed();
      });
    this.changed();
    return this.recordingPromise;
  }
  /** Stops the recording in progress and waits until its chunks are stored locally. */
  stopRecording(reason = "participant_stop"): Promise<void> {
    if (this.stopping) return this.stopping;
    const stop = this.currentStop;
    const segment = this.currentSegment;
    if (!this.recording || !stop || !segment) return Promise.resolve();
    segment.stop_requested_t_ms = this.log("recording_stop_requested", {
      segment_id: segment.segment_id,
      reason,
    }).t_ms;
    stop(reason);
    this.stopping = (async () => {
      await this.waitForStop();
      if (this.recording && this.currentSegment === segment) {
        // The recorder never reported its stop: earlier chunks are kept, the end is uncertain.
        this.recording = false;
        segment.stop_reason = `${reason}_timeout`;
        this.currentStop = null;
        this.currentSegment = null;
        this.saving = this.persistSegment(segment, "uncertain");
      }
      await this.saving;
      // Stopping a recording during a before-writing step unlocks writing (saved or not:
      // unsaved audio stays in this tab and the storage error is shown separately).
      const gate = this.gate;
      if (
        reason === "participant_stop" &&
        ((gate === "prompt" && this.phase === "before_prompt") ||
          (gate === "final" && this.phase === "before_final"))
      )
        this.openGate(gate, "recording", segment.segment_id);
    })().finally(() => {
      this.stopping = null;
      this.changed();
    });
    this.changed();
    return this.stopping;
  }
  /** Confirms every chunk of a finished segment reached local storage before showing it as saved. */
  private persistSegment(
    segment: AudioSegment,
    outcome: "saved" | "uncertain" = "saved",
  ) {
    const status: SegmentStatus = {
      segment_id: segment.segment_id,
      number:
        segment.number ?? this.session.audio_segments.indexOf(segment) + 1,
      status: "saving",
    };
    this.segmentStatus = status;
    this.changed();
    return this.journal.flush().then((stored) => {
      status.status = stored ? outcome : "failed";
      if (stored) this.logSegmentSaved(segment.segment_id, outcome);
      this.changed();
    });
  }
  private logSegmentSaved(segmentId: string, outcome: string) {
    const chunks = this.audio.filter((c) => c.segment_id === segmentId);
    this.log("recording_segment_saved", {
      segment_id: segmentId,
      chunk_count: chunks.length,
      bytes: chunks.reduce((n, c) => n + c.size, 0),
      end_confirmed: outcome === "saved",
      storage: "indexeddb",
    });
  }
  private async beginRecording(
    requestedTMs: number,
    context: RecordingContext,
  ) {
    const stream = await requestMicrophone();
    if (!this.collecting) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("Session ended during microphone initialization");
    }
    this.stream = stream;
    let recorder: MediaRecorder;
    try {
      const mime = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ].find((m) => MediaRecorder.isTypeSupported(m));
      recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      throw e;
    }
    this.recorder = recorder;
    this.awaitingRecorderStart = true;
    const segment: AudioSegment = {
      segment_id: id(),
      session_id: this.session.session_id,
      participant_id: this.session.participant_id,
      number: this.session.audio_segments.length + 1,
      start_reason: "participant",
      phase: this.phase,
      turn: this.turn,
      // Recording again in the same step (e.g. after an accidental stop) links to the previous one.
      ...(() => {
        const previous = this.session.audio_segments.at(-1);
        const last = previous?.phase_spans?.at(-1);
        return previous && last?.phase === this.phase && last.turn === this.turn
          ? { follows_segment_id: previous.segment_id }
          : {};
      })(),
      start_requested_t_ms: requestedTMs,
      start_call_t_ms: this.now(),
      started_t_ms: this.now(),
      mime_type: recorder.mimeType,
      track_settings: stream.getAudioTracks()[0].getSettings(),
      start_context: context,
    };
    let chunkIndex = 0;
    let expectedStop = false;
    let stopReason = "unexpected";
    let started = false;
    let rejectStart: ((reason: unknown) => void) | undefined;
    let resolveStop!: () => void;
    this.stopDone = new Promise<void>((resolve) => {
      resolveStop = resolve;
    });
    const stopNormally = (reason: string) => {
      expectedStop = true;
      stopReason = reason;
      if (recorder.state !== "inactive") recorder.stop();
    };
    const stopUnexpectedly = (reason: string) => {
      if (expectedStop) return;
      stopReason = reason;
      if (recorder.state !== "inactive") recorder.stop();
    };
    recorder.ondataavailable = (event) => {
      if (!event.data.size) return;
      if (!segment.mime_type) segment.mime_type = event.data.type;
      const chunk: AudioChunk = {
        chunk_id: id(),
        session_id: this.session.session_id,
        segment_id: segment.segment_id,
        index: chunkIndex++,
        received_t_ms: this.now(),
        recorder_timecode_ms: Number.isFinite(event.timecode)
          ? event.timecode
          : null,
        size: event.data.size,
        mime_type: event.data.type || recorder.mimeType,
        blob: event.data,
      };
      this.audio.push(chunk);
      this.log(
        "audio_chunk_received",
        {
          chunk_id: chunk.chunk_id,
          segment_id: chunk.segment_id,
          index: chunk.index,
          size: chunk.size,
          mime_type: chunk.mime_type,
          recorder_timecode_ms: chunk.recorder_timecode_ms,
        },
        chunk,
      );
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (this.stream === stream) this.stream = null;
      rejectStart?.(new Error("Recorder stopped before starting"));
      resolveStop();
      if (!started) return;
      segment.ended_t_ms = this.now();
      segment.stop_reason = stopReason;
      const lastSpan = segment.phase_spans?.at(-1);
      if (lastSpan && lastSpan.end_t_ms === undefined)
        lastSpan.end_t_ms = segment.ended_t_ms;
      if (this.currentSegment === segment) {
        this.recording = false;
        this.currentStop = null;
        this.currentSegment = null;
      }
      if (!expectedStop) {
        this.issue("recording", "Unexpected recorder stop");
        this.openGap("audio", "Unexpected recorder stop");
        this.recordingFailure = {
          kind: "stopped_unexpectedly",
          message: stopReason,
        };
        this.log("recording_error", {
          error: "Unexpected recorder stop",
          stop_reason: stopReason,
          segment_id: segment.segment_id,
        });
      }
      this.log("recording_stopped", { ...segment, expected: expectedStop });
      this.saving = this.persistSegment(segment);
      this.changed();
    };
    recorder.onerror = (event) => {
      rejectStart?.(new Error("MediaRecorder failed to start"));
      this.issue("recording", "MediaRecorder error");
      this.log("recording_error", {
        segment_id: segment.segment_id,
        error: errorText(
          (event as Event & { error?: Error }).error ?? "MediaRecorder error",
        ),
      });
      stopUnexpectedly("recorder_error");
    };
    for (const track of stream.getAudioTracks()) {
      track.onended = () => {
        if (expectedStop) return;
        this.issue("recording", "Microphone track ended");
        this.log("recording_error", {
          error: "Microphone track ended",
          segment_id: segment.segment_id,
        });
        stopUnexpectedly("track_ended");
      };
      track.onmute = () => {
        this.issue("recording", "Microphone muted");
        this.openGap("audio_mute", "Microphone track muted");
        this.log("recording_muted", { segment_id: segment.segment_id });
      };
      track.onunmute = () => {
        this.closeGaps("audio_mute");
        this.log("recording_unmuted", { segment_id: segment.segment_id });
      };
    }
    await new Promise<void>((resolve, reject) => {
      const startTimeout = setTimeout(() => {
        rejectStart?.(
          new Error("MediaRecorder did not start within 10 seconds"),
        );
        if (recorder.state !== "inactive") recorder.stop();
        stream.getTracks().forEach((t) => t.stop());
      }, 10000);
      rejectStart = (reason) => {
        clearTimeout(startTimeout);
        rejectStart = undefined;
        reject(reason);
      };
      recorder.onstart = () => {
        clearTimeout(startTimeout);
        rejectStart = undefined;
        started = true;
        segment.started_t_ms = this.now();
        segment.phase_spans = [
          {
            phase: this.phase,
            turn: this.turn,
            start_t_ms: segment.started_t_ms,
          },
        ];
        segment.mime_type = recorder.mimeType;
        this.session.audio_segments.push(segment);
        this.currentSegment = segment;
        this.currentStop = stopNormally;
        this.recording = true;
        this.closeGaps("audio");
        this.closeGaps("audio_mute");
        this.log("recording_started", { ...segment });
        resolve();
      };
      try {
        segment.start_call_t_ms = this.now();
        recorder.start(1000);
      } catch (e) {
        clearTimeout(startTimeout);
        stream.getTracks().forEach((t) => t.stop());
        reject(e);
      }
    });
  }
  async send(text: string) {
    if (
      !text.trim() ||
      this.busy ||
      this.ending ||
      this.session.status !== "active" ||
      this.journal.blocked ||
      !this.gateOpen
    )
      return;
    const requestId = id(),
      userId = id(),
      assistantId = id();
    this.busy = true;
    // The sent text is the last draft; the next keystroke starts a new one.
    this.resetDraft("prompt");
    this.log("prompt_sent", {
      message_id: userId,
      request_id: requestId,
      text,
      turn: this.turn,
    });
    this.chatPhase = "waiting";
    this.updatePhase();
    const history = this.messages
      .filter((m) => m.role === "user" || m.content)
      .map((m) => ({ role: m.role, content: m.content }));
    this.log("ai_request_started", {
      message_id: assistantId,
      request_id: requestId,
      user_message_id: userId,
      config_id: this.session.config.config_id,
      history_message_ids: this.messages.map((m) => m.message_id),
      definition:
        "Client prepares the AI request; dispatch follows local persistence.",
    });
    this.requestIds = { request_id: requestId, message_id: assistantId };
    this.controller = new AbortController();
    this.requestDone = this.receive(
      history,
      this.requestIds,
      this.controller.signal,
    );
    await this.requestDone;
  }
  private async receive(
    history: { role: string; content: string }[],
    ids: { request_id: string; message_id: string },
    signal: AbortSignal,
  ) {
    let first = true;
    let finished = false;
    try {
      // Persist the prompt/request boundary before transmitting. Audio never enters this body.
      if (!(await this.journal.flush()))
        throw new Error("Local persistence failed before AI request");
      if (signal.aborted) throw new Error("Participant stopped response");
      this.log("ai_request_dispatched", {
        ...ids,
        definition:
          "Client calls fetch to the app server; not model receipt or generation start.",
      });
      const response = await apiFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          session_id: this.session.session_id,
          request_id: ids.request_id,
          config_id: this.session.config.config_id,
          messages: history,
        }),
      });
      this.log("ai_response_headers_received", {
        ...ids,
        http_status: response.status,
        definition:
          "Client receives HTTP response headers from the app server.",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${response.status}`);
      }
      if (!response.body) throw new Error("Missing response stream");
      for await (const event of readSse(response.body)) {
        if (signal.aborted) break;
        if (event.type === "created")
          this.log("ai_provider_response", {
            ...ids,
            response_id: event.response_id,
            provider_model: event.model,
          });
        if (
          event.type === "delta" &&
          typeof event.text === "string" &&
          event.text
        ) {
          const received = this.log("ai_text_received", {
            ...ids,
            text: event.text,
          });
          if (first) {
            first = false;
            this.chatPhase = "responding";
            this.updatePhase();
            this.log("ai_first_text_received", {
              ...ids,
              source_event_id: received.event_id,
              definition:
                "Client receives the first non-empty text delta; internal generation start is not observed.",
            });
            this.log("ai_first_display", {
              ...ids,
              definition:
                "First text made available to the React view; paint timestamp is separately observed by ai_paint_observed.",
            });
          }
        }
        if (event.type === "web_search")
          this.log("ai_web_search", {
            ...ids,
            phase: event.phase,
            call_id: event.call_id,
            status: event.status,
            action: event.action,
            definition:
              "Client receives the provider's report of a web search step (started or done); provider-side timing is not observed.",
          });
        if (event.type === "tool_call")
          this.log("ai_tool_call", {
            ...ids,
            phase: event.phase,
            call_id: event.call_id,
            name: event.name,
            ...(event.phase === "done"
              ? {
                  arguments: event.arguments,
                  result: event.result ?? null,
                  error: event.error ?? null,
                }
              : {}),
            definition:
              "The model called a task tool; the app server ran it on the task's own data and returned the result to the model.",
          });
        if (event.type === "completed") {
          this.log("ai_completed", {
            ...ids,
            response_id: event.response_id,
            usage: event.usage,
            ...(event.tool_round_usage
              ? { tool_round_usage: event.tool_round_usage }
              : {}),
          });
          finished = true;
          break;
        }
        if (event.type === "failed")
          throw new Error(
            `${event.error}${event.details ? ": " + JSON.stringify(event.details) : ""}`,
          );
      }
      if (!finished)
        throw new Error(
          signal.aborted
            ? "Participant stopped response"
            : "Stream ended before completion",
        );
    } catch (e) {
      this.issue("ai", errorText(e));
      this.log(signal.aborted ? "ai_interrupted" : "ai_failed", {
        ...ids,
        error: errorText(e),
        partial_text_retained: true,
      });
    } finally {
      this.busy = false;
      this.controller = null;
      this.requestIds = null;
      // The reply has ended (or failed): the next turn starts locked, before writing.
      if (this.collecting) {
        this.turn++;
        this.gateOpen = false;
        this.chatPhase = "before_prompt";
        this.updatePhase();
        this.log("think_aloud_gate_locked", {
          gate: "prompt",
          turn: this.turn,
        });
      }
      this.changed();
    }
  }
  observePaint(messageId: string) {
    const message = this.messages.find((m) => m.message_id === messageId);
    if (
      message &&
      !this.events.some(
        (e) =>
          e.type === "ai_paint_observed" && e.payload.message_id === messageId,
      )
    )
      this.log("ai_paint_observed", {
        message_id: messageId,
        request_id: message.request_id,
        observation:
          "requestAnimationFrame following React commit; browser paint timing is approximate",
      });
  }
  cancel() {
    if (this.busy) {
      this.log("ai_stop_requested", this.requestIds ?? {});
      this.controller?.abort();
    }
  }
  async finish(finalAnswer?: string) {
    if (this.ending || this.session.status !== "active") return;
    // Keep unsent text as it was when the task ended. A submitted answer is the final draft.
    this.snapshotDraft("prompt", "unsent_at_end");
    if (finalAnswer === undefined)
      this.snapshotDraft("final_answer", "unsent_at_end");
    this.resetDraft("final_answer");
    this.ending = true;
    this.changed();
    if (finalAnswer !== undefined) {
      this.session.final_answer = finalAnswer;
      this.session.final_submitted_t_ms = this.now();
      this.log("final_submitted", {
        text: finalAnswer,
      });
    } else
      this.issue("collector", "Participant ended without final submission");
    this.session.task_ended_t_ms = this.now();
    this.log("task_ended", {
      reason:
        finalAnswer === undefined ? "participant_aborted" : "final_submitted",
    });
    this.cancel();
    for (const cleanup of this.cleanups) cleanup();
    // A recorder already opened but not yet started finishes starting (bounded by its
    // 10 s start timeout) so it can be stopped below. A microphone still waiting for
    // permission is released by beginRecording when it resolves.
    if (this.recordingPromise && this.awaitingRecorderStart)
      await this.recordingPromise;
    // Stop audio immediately at task end; the final chunk is persisted through ondataavailable.
    if (this.stopping) await this.stopping;
    if (this.recording) await this.stopRecording("session_end");
    if (this.saving) await this.saving;
    if (this.requestDone) await this.requestDone;
    if (this.heartbeat) clearInterval(this.heartbeat);
    // Recording is optional, so a session without recordings is not an issue; a started
    // recording without audio bytes is.
    for (const segment of this.session.audio_segments) {
      if (
        !this.audio.some(
          (c) => c.segment_id === segment.segment_id && c.size > 0,
        )
      )
        this.issue(
          "recording",
          `No audio bytes in segment ${segment.segment_id}`,
        );
    }
    this.session.ended_t_ms = this.now();
    for (const gap of this.session.gaps)
      if (gap.end_t_ms === undefined) gap.end_t_ms = this.session.ended_t_ms;
    this.session.status =
      finalAnswer === undefined ? "interrupted" : "completed";
    this.session.collection_status = this.session.issues.length
      ? "incomplete"
      : "complete";
    this.log("session_ended", {
      status: this.session.status,
      collection_status: this.session.collection_status,
    });
    await this.journal.flush();
    this.changed();
  }
  private async waitForStop() {
    if (!this.stopDone) return;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.stopDone,
      new Promise<void>((resolve) => {
        timeout = setTimeout(() => {
          this.issue(
            "recording",
            "Recorder stop timed out; final audio may be missing",
          );
          this.log("recording_error", {
            error: "Recorder stop timeout",
            final_chunk_uncertain: true,
          });
          this.stream?.getTracks().forEach((t) => t.stop());
          resolve();
        }, 5000);
      }),
    ]);
    clearTimeout(timeout);
  }
  async retryStorage() {
    if (await this.journal.retry()) {
      this.closeGaps("storage");
      this.log("storage_recovered", { prior_error_retained: true });
      const stored = await this.journal.flush();
      // A recording shown as not saved becomes saved only once its chunks are confirmed stored.
      const last = this.segmentStatus;
      if (stored && last?.status === "failed") {
        const segment = this.session.audio_segments.find(
          (s) => s.segment_id === last.segment_id,
        );
        const outcome =
          segment?.ended_t_ms === undefined ? "uncertain" : "saved";
        last.status = outcome;
        this.logSegmentSaved(last.segment_id, outcome);
        this.changed();
      }
    }
  }
  private listen() {
    const on = (
      target: Window | Document,
      type: string,
      handler: EventListener,
    ) => {
      target.addEventListener(type, handler);
      this.cleanups.push(() => target.removeEventListener(type, handler));
    };
    on(window, "offline", () => {
      this.issue("network", "Browser offline");
      this.openGap("network", "Browser offline");
      this.log("network_offline");
    });
    on(window, "online", () => {
      this.closeGaps("network");
      this.log("network_online");
    });
    on(document, "visibilitychange", () =>
      this.log("visibility_changed", { visibility: document.visibilityState }),
    );
    on(window, "pagehide", () => {
      this.issue("collector", "Page hidden/unloaded before a clean end");
      this.session.status = "interrupted";
      this.openGap(
        "collector",
        "Page exit; recording after this point cannot be guaranteed",
      );
      this.log("collector_interrupted", {
        reason: "pagehide",
        persistence: "best_effort",
        recording_segment_id: this.currentSegment?.segment_id ?? null,
      });
      this.controller?.abort();
      // Chunks already delivered (every second) are in IndexedDB; the final partial chunk
      // and the segment end are not guaranteed to be written before the page unloads.
      this.currentStop?.("page_exit");
      this.stream?.getTracks().forEach((t) => t.stop());
    });
    on(window, "beforeunload", (event) => {
      if (this.session.status === "active") {
        event.preventDefault();
        (event as BeforeUnloadEvent).returnValue = "";
      }
    });
    this.lastHeartbeat = this.now();
    this.heartbeat = setInterval(() => {
      const now = this.now();
      if (now - this.lastHeartbeat > 6000) {
        this.issue(
          "collector",
          "Event loop suspension; capture continuity uncertain",
        );
        this.session.gaps.push({
          kind: "collector_suspension",
          start_t_ms: this.lastHeartbeat,
          end_t_ms: now,
          reason: "Heartbeat delayed >6 seconds; audio continuity uncertain",
        });
        this.log("collector_suspension", {
          from_t_ms: this.lastHeartbeat,
          to_t_ms: now,
        });
      }
      this.lastHeartbeat = now;
      this.log("collector_heartbeat", {
        recording: this.recording,
        recorder_state: this.recorder?.state,
        audio_bytes: this.audio.reduce((n, a) => n + a.size, 0),
        online: navigator.onLine,
      });
    }, 2000);
    if (!navigator.onLine) {
      this.issue("network", "Session started offline");
      this.openGap("network", "Session started offline");
      this.log("network_offline");
    }
  }
}
