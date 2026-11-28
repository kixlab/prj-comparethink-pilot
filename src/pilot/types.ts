import type { Task } from "../../tasks/types";
import type { TranscriptionRecord } from "./transcriptionTypes";
import { translate, type Language } from "./translations";
export type { Task, TaskOption, TaskCatalog } from "../../tasks/types";
export type MessageStatus =
  "sent" | "streaming" | "completed" | "interrupted" | "failed";
export interface Message {
  message_id: string;
  request_id: string;
  role: "user" | "assistant";
  content: string;
  created_t_ms: number;
  request_dispatched_t_ms?: number;
  headers_received_t_ms?: number;
  first_received_t_ms?: number;
  first_display_t_ms?: number;
  paint_observed_t_ms?: number;
  ended_t_ms?: number;
  status: MessageStatus;
  /** Web searches the model ran while producing this response, in call order. */
  web_searches?: WebSearch[];
  /** Task tool calls (attraction review lookups) made while producing this response. */
  tool_calls?: ToolCall[];
}
export interface ToolCall {
  call_id: string;
  name: string | null;
  /** Arguments as the model sent them (JSON text). */
  arguments?: string;
  /** Summary of what the server returned (IDs, names, review counts); the full output is task data. */
  result?: {
    attraction_ids: string[];
    found: { attraction_id: string; name: string; reviews: number }[];
    unknown_ids: string[];
    review_count: number;
  } | null;
  error?: string | null;
  started_t_ms?: number;
  done_t_ms?: number;
}
export interface WebSearch {
  call_id: string;
  status: string | null;
  /** Provider action as received, e.g. {type:"search",query}, {type:"open_page",url}. */
  action: Record<string, unknown> | null;
  started_t_ms?: number;
  done_t_ms?: number;
}
export interface RawEvent {
  event_id: string;
  session_id: string;
  sequence: number;
  t_ms: number;
  type: string;
  payload: Record<string, unknown>;
}
export interface Configuration {
  config_id: string;
  task: Task;
  model: string;
  provider: string;
  api_base_url?: string;
  project?: string;
  generation: {
    max_output_tokens: number;
    temperature?: number;
    reasoning?: { effort: string };
  };
  /** Provider tools enabled for this task; part of the fingerprinted configuration. */
  tools?: { type: string }[];
  system_prompt: string;
  app_version: string;
  app_commit: string;
  api_ready: boolean;
}
export interface AudioSegment {
  segment_id: string;
  started_t_ms: number;
  start_call_t_ms: number;
  ended_t_ms?: number;
  mime_type: string;
  track_settings: MediaTrackSettings;
  /** participant_stop, session_end, page_exit, track_ended, recorder_error, unexpected (older sessions: microphone_reconnect). */
  stop_reason?: string;
  // Fields below are set by participant-controlled recording (audio: "participant_segments").
  session_id?: string;
  participant_id?: string;
  /** 1-based order of this recording within the session. */
  number?: number;
  /** "participant": the participant pressed the record button. */
  start_reason?: string;
  /** Think-aloud phase and turn when the recording started. */
  phase?: ThinkAloudPhase;
  turn?: number;
  /**
   * Phases this recording covered, on the session clock. A recording is never cut at a phase
   * change; its span ends and the next begins at the moment of the change.
   */
  phase_spans?: PhaseSpan[];
  /** Previous recording, when this one was started again in the same phase and turn (e.g. after an accidental stop). */
  follows_segment_id?: string;
  /** Time of the button press, before the microphone was opened. */
  start_requested_t_ms?: number;
  /** Time of the stop button press (or session end); ended_t_ms is the recorder's stop event. */
  stop_requested_t_ms?: number;
  /** Session state observed when recording was requested. Later changes are in events.jsonl. */
  start_context?: RecordingContext;
}
/**
 * before_prompt: before writing message n (after reply n-1 for n > 1), until the first keystroke;
 * the message box is locked until a recording is stopped or the step is skipped. composing:
 * writing. waiting: sent, before the AI's first text. responding: while the AI's reply arrives.
 * before_final / final_writing: the same two steps in the final answer area.
 */
export type ThinkAloudPhase =
  | "before_prompt"
  | "composing"
  | "waiting"
  | "responding"
  | "before_final"
  | "final_writing";
export interface PhaseSpan {
  phase: ThinkAloudPhase;
  turn: number;
  start_t_ms: number;
  end_t_ms?: number;
}
export interface RecordingContext {
  /** Number of chat messages the participant had sent. */
  prompts_sent: number;
  last_message_id: string | null;
  last_message_role: "user" | "assistant" | null;
  last_message_status: MessageStatus | null;
  /** An AI request was in progress. */
  ai_busy: boolean;
  ai_request_id: string | null;
  /** Final answer area open (it starts closed; toggles are logged as final_panel_toggled). */
  final_panel_open: boolean;
  /** Last event sequence before the request; the timeline continues from here. */
  last_event_sequence: number;
}
export type MicrophoneErrorKind =
  "permission_denied" | "no_device" | "device_busy" | "device_error";
export function microphoneErrorKind(error: unknown): MicrophoneErrorKind {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "NotAllowedError" || name === "SecurityError")
    return "permission_denied";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "no_device";
  if (name === "NotReadableError" || name === "AbortError")
    return "device_busy";
  return "device_error";
}
export interface AudioChunk {
  chunk_id: string;
  session_id: string;
  segment_id: string;
  index: number;
  received_t_ms: number;
  recorder_timecode_ms: number | null;
  size: number;
  mime_type: string;
  blob: Blob;
}
export interface Gap {
  kind: string;
  start_t_ms: number;
  end_t_ms?: number;
  reason: string;
}
export interface Session {
  schema_version: "comparethink-session-v1";
  session_id: string;
  participant_id: string;
  ui_language?: Language;
  config: Configuration;
  instructions: { task: string; think_aloud: string; audio_notice: string };
  collection_policy?: {
    /** submitted-chat-v1: sent text only. draft-moments-v1: adds draft start, text before larger deletions, pastes and unsent text at the end. */
    version: "submitted-chat-v1" | "draft-moments-v1";
    draft_capture: boolean;
    /** continuous: one recording from task start. participant_segments: recorded only between the participant's start and stop presses. */
    audio: "continuous" | "participant_segments";
    /** gated-phase-spans-v1: think aloud (record or skip) before each message and the final answer; recordings carry phase spans. */
    think_aloud?: "gated-phase-spans-v1";
    timing: "client-observed";
  };
  clock: {
    origin_utc: string;
    performance_time_origin_ms: number;
    start_performance_ms: number;
    unit: "ms";
    method: string;
  };
  status: "active" | "completed" | "interrupted";
  collection_status: "collecting" | "complete" | "incomplete";
  issues: string[];
  gaps: Gap[];
  audio_segments: AudioSegment[];
  task_started_t_ms?: number;
  task_ended_t_ms?: number;
  ended_t_ms?: number;
  final_answer?: string;
  final_submitted_t_ms?: number;
  last_sequence: number;
  last_t_ms: number;
  environment: {
    user_agent: string;
    language: string;
    audio_constraints: MediaStreamConstraints;
  };
}
export type DraftField = "prompt" | "final_answer";
export interface Snapshot {
  session: Session;
  events: RawEvent[];
  audio: AudioChunk[];
  transcriptions?: TranscriptionRecord[];
  unsaved_transcription_ids?: string[];
  transcription_read_error?: string;
  /** "server": rebuilt from the server copy in the admin view. */
  source?: "server";
}
export const instructions = {
  task: "Read the action rules, initial state, and goal. You may chat with the AI freely while working on the action sequence. Submit your final plan yourself when you are finished.",
  think_aloud:
    "Before each message and before your final answer, you are asked to think aloud first: press Start recording, say what you are thinking, then press Stop recording. You can also press Skip. The message box is closed while the AI is answering. You may record at any other time too: while writing, while the AI is thinking, and while it answers. A recording that runs across these steps stays one recording, with each step marked in it. Say what you are thinking as naturally as possible. There is no required number of messages, recordings, or speaking order.",
  audio_notice:
    "Microphone audio is recorded only between your presses of the record and stop buttons. Sent chat messages, AI responses, and your submitted final plan are collected from task start until the session ends. When you start typing in the message or final answer box, text you delete in larger chunks, pasted text, and text left unsent at the end are also saved. Research audio and transcripts are not sent to the chat AI. After the task, recordings can be transcribed using the configured local or external transcription service. The microphone test recording is not included in the session data.",
};
export function instructionsForTask(task: Task) {
  const language = task.language === "ko" ? "ko" : "en";
  return {
    ...instructions,
    task: task.participant_instruction ?? instructions.task,
    think_aloud: translate(language, instructions.think_aloud),
    audio_notice: translate(language, instructions.audio_notice),
  };
}
export const audioConstraints = {
  audio: {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  },
  video: false,
} satisfies MediaStreamConstraints;
export const id = () => crypto.randomUUID();
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

export function requestMicrophone(timeoutMs = 30000): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(
        new Error(
          "Microphone access did not complete within 30 seconds. Check the browser permission and microphone connection, then try again.",
        ),
      );
    }, timeoutMs);
    navigator.mediaDevices.getUserMedia(audioConstraints).then(
      (stream) => {
        clearTimeout(timer);
        if (expired) stream.getTracks().forEach((t) => t.stop());
        else resolve(stream);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
