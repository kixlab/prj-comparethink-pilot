import { useEffect, useState } from "react";
import type { SessionEngine, RecordingFailure, SegmentStatus } from "./engine";
import { useI18n } from "./i18n";
import { phaseLabels } from "./timing";

const clock = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

export const failureMessages: Record<RecordingFailure["kind"], string> = {
  permission_denied:
    "Microphone permission was denied. Allow microphone access for this site in the browser settings, then press Start recording again.",
  no_device:
    "No microphone was found. Connect a microphone, then press Start recording again.",
  device_busy:
    "The microphone could not be opened. It may be in use by another app. Close that app, then press Start recording again.",
  device_error:
    "Recording could not start. Press Start recording to try again.",
  stopped_unexpectedly:
    "Recording stopped unexpectedly. Audio up to that point is kept. Press Start recording to record again.",
  storage_blocked:
    "Recording is unavailable while local storage is failing. Retry saving first.",
};
const statusMessages: Record<SegmentStatus["status"], string> = {
  saving: "Saving recording {number}…",
  saved: "Recording {number} saved",
  failed:
    "Recording {number} is not saved yet. It is kept in this tab; retry saving.",
  uncertain: "Recording {number} saved, but its end could not be confirmed.",
};

function useRecordingLabel(engine: SessionEngine) {
  const { t } = useI18n();
  return engine.recordingStarting
    ? t("Starting microphone…")
    : engine.recordingStopping
      ? t("Saving recording…")
      : engine.recording
        ? t("Stop recording")
        : t("Start recording");
}

// Neutral think-aloud reminders (Ericsson & Simon): ask to keep verbalizing, never what to think about.
const cuePrompts: Record<SessionEngine["phase"], string> = {
  before_prompt: "Before writing, please say whatever you are thinking.",
  composing: "While writing, keep saying whatever you are thinking.",
  waiting: "While the AI is working, keep saying whatever you are thinking.",
  responding: "While the reply appears, keep saying whatever you are thinking.",
  before_final:
    "Before writing your final answer, please say whatever you are thinking.",
  final_writing:
    "While writing your final answer, keep saying whatever you are thinking.",
};

/**
 * One large cue above the message box for the current step, with the only record button. It
 * flashes when the step changes. Before writing it is a gate: record (start, then stop) or skip.
 */
export function ThinkAloudCue({ engine }: { engine: SessionEngine }) {
  const { t } = useI18n();
  const label = useRecordingLabel(engine);
  const recording = engine.recording;
  const gate = engine.inputLocked;
  const prompt = cuePrompts[engine.phase];
  return (
    <div className="think-aloud-cue-live" aria-live="polite" aria-atomic="true">
      <div
        // Remounting on each step restarts the highlight animation.
        key={`${engine.turn}-${engine.phase}`}
        className={`think-aloud-cue phase-${engine.phase}${gate ? " gate" : ""}${recording ? " recording" : ""}`}
        role="group"
        aria-label={gate ? t("Think aloud before writing") : t("Think aloud")}
      >
        <p className="cue-step">
          {t("Step: {phase}", { phase: t(phaseLabels[engine.phase]) })}
        </p>
        <p className="cue-prompt">{t(prompt)}</p>
        <p className="cue-help">
          {gate
            ? recording
              ? t(
                  "Say what you are thinking. Press Stop recording when you are done to start writing.",
                )
              : t(
                  "Press Start recording, then Stop recording to start writing. Or press Skip.",
                )
            : recording
              ? t("Recording · keep talking. Each step is marked in it.")
              : engine.phase === "before_prompt" ||
                  engine.phase === "before_final"
                ? t(
                    "You can start writing. If you want to say more first, press Start recording again.",
                  )
                : t("If you have a thought, press Start recording and say it.")}
        </p>
        <div className="gate-actions">
          <button
            type="button"
            className={`record-button ${recording ? "live" : ""}`}
            aria-pressed={recording}
            disabled={
              engine.recordingStarting ||
              engine.recordingStopping ||
              engine.ending
            }
            onClick={() => void engine.toggleRecording()}
          >
            <span className={`record-dot ${recording ? "live" : ""}`} />
            {label}
          </button>
          {gate && (
            <button
              type="button"
              className="secondary"
              disabled={recording || engine.recordingStarting}
              onClick={() => engine.skipThinkAloud()}
            >
              {t("Skip")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Recording state for the session bar; the record button is in the think-aloud cue. */
export default function RecordingControl({
  engine,
}: {
  engine: SessionEngine;
}) {
  const { t } = useI18n();
  const [, tick] = useState(0);
  const recording = engine.recording;
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => tick((v) => v + 1), 250);
    return () => clearInterval(timer);
  }, [recording]);
  const status = engine.segmentStatus;
  const failure = engine.recordingFailure;
  return (
    <div className="recording-control">
      <span className="recording-state" aria-live="polite">
        <strong>{recording ? t("Recording") : t("Not recording")}</strong>
        {recording && (
          <span className="elapsed" aria-label={t("Recording time")}>
            {clock(engine.recordingElapsed ?? 0)}
          </span>
        )}
      </span>
      {status && !recording && (
        <span
          className={`segment-status ${status.status}`}
          role="status"
          data-segment-id={status.segment_id}
        >
          {t(statusMessages[status.status], { number: status.number })}
        </span>
      )}
      <small className="recording-note">
        {t("Recordings are not sent to the AI chat.")}
      </small>
      {failure && !recording && (
        <div className="alert error recording-failure" role="alert">
          {t(failureMessages[failure.kind])}
        </div>
      )}
      {recording && !engine.audioHealthy && (
        <div className="alert error" role="alert">
          {t(
            "The microphone is muted or disconnected. This part of the recording may have no audio.",
          )}
        </div>
      )}
    </div>
  );
}
