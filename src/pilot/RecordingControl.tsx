import { useEffect, useState } from "react";
import type { SessionEngine, RecordingFailure, SegmentStatus } from "./engine";
import { useI18n } from "./i18n";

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

/** Start/stop button for participant-controlled think-aloud recordings. */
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
  const starting = engine.recordingStarting;
  const stopping = engine.recordingStopping;
  const status = engine.segmentStatus;
  const failure = engine.recordingFailure;
  const label = starting
    ? t("Starting microphone…")
    : stopping
      ? t("Saving recording…")
      : recording
        ? t("Stop recording")
        : t("Start recording");
  return (
    <div className="recording-control">
      <button
        type="button"
        className={`record-button ${recording ? "live" : ""}`}
        aria-pressed={recording}
        disabled={starting || stopping || engine.ending}
        onClick={() => void engine.toggleRecording()}
      >
        <span className={`record-dot ${recording ? "live" : ""}`} />
        {label}
      </button>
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
