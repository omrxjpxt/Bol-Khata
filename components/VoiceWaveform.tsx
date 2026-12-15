"use client";

import type { CSSProperties } from "react";

export type VoiceVisualState =
  | "idle"
  | "listening"
  | "processing"
  | "recognized"
  | "low-confidence"
  | "no-speech"
  | "cancelled"
  | "permission-denied"
  | "recognition-error"
  | "unsupported";

interface VoiceWaveformProps {
  state: VoiceVisualState;
}

const BAR_HEIGHTS = [
  24, 42, 66, 48, 84, 58, 96, 72, 100, 68, 92, 54, 80, 46, 62, 36, 52, 28,
] as const;

/**
 * State-driven architectural waveform indicator.
 * Animates only during active Web Speech API listening without fabricating dB amplitude.
 */
export function VoiceWaveform({ state }: VoiceWaveformProps) {
  const isListening = state === "listening";
  const isUnavailable =
    state === "unsupported" ||
    state === "permission-denied" ||
    state === "recognition-error" ||
    state === "no-speech";
  const isRecognized = state === "recognized" || state === "processing";

  return (
    <div
      aria-hidden="true"
      className="flex h-8 items-center justify-center gap-[3px] sm:h-9 sm:justify-start"
    >
      {BAR_HEIGHTS.map((heightPct, idx) => {
        const barColor = isListening
          ? "bg-[#D4EF9C]"
          : isUnavailable
            ? "bg-[#FDFCF8]/18"
            : isRecognized
              ? "bg-[#D4EF9C]/75"
              : "bg-[#D4EF9C]/34";

        const style: CSSProperties = {
          height: isUnavailable ? "22%" : `${heightPct}%`,
          animationDelay: isListening ? `${(idx % 6) * 110}ms` : undefined,
        };

        return (
          <span
            key={idx}
            style={style}
            className={`w-[3px] rounded-full transition-[background-color,height] duration-200 ${barColor} ${
              isListening ? "bk-wave-bar-active" : ""
            }`}
          />
        );
      })}
    </div>
  );
}
