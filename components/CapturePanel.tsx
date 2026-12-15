"use client";

import { useEffect, useRef, useState } from "react";
import {
  VoiceWaveform,
  type VoiceVisualState,
} from "@/components/VoiceWaveform";
import type { SpeechAlternativeInput } from "@/lib/ledger";

export type SpeechStatus =
  | "idle"
  | "listening"
  | "processing"
  | "recognized"
  | "no-speech"
  | "cancelled"
  | "permission-denied"
  | "recognition-error"
  | "unsupported";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

export const DEMO_SENTENCES: readonly string[] = [
  "Sharma ji ka beta tel le gaya, 380 hua, 200 UPI diya, 180 baaki likho",
  "Gupta ji ko 200 ka udhaar likho",
  "Verma ji ka dedh sau udhaar likho",
  "Gupta ji ne 500 diye",
  "Sharma ji ka kitna baaki hai",
  "380 hua 200 diya 100 baaki",
];

interface CapturePanelProps {
  onSubmitTranscript: (transcript: string) => void;
  onSubmitSpeechAlternatives: (alternatives: SpeechAlternativeInput[]) => string;
  lowConfidenceActive?: boolean;
}

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function getStatusPillInfo(
  speechStatus: SpeechStatus,
  lowConfidenceActive: boolean
): { label: string; dotClass: string } {
  if (speechStatus === "listening") {
    return {
      label: "Listening • Hindi (hi-IN)",
      dotClass: "bg-[#F26352] animate-pulse",
    };
  }
  if (speechStatus === "processing") {
    return {
      label: "Processing transcript…",
      dotClass: "bg-[#D4EF9C]",
    };
  }
  if (speechStatus === "recognized") {
    if (lowConfidenceActive) {
      return {
        label: "Low confidence — please review",
        dotClass: "bg-[#FBBF24]",
      };
    }
    return {
      label: "Speech recognized",
      dotClass: "bg-[#D4EF9C]",
    };
  }
  if (speechStatus === "no-speech") {
    return {
      label: "No speech detected",
      dotClass: "bg-[#FBBF24]",
    };
  }
  if (speechStatus === "cancelled") {
    return {
      label: "Voice cancelled • Ready",
      dotClass: "bg-[#B8CCB9]",
    };
  }
  if (speechStatus === "permission-denied") {
    return {
      label: "Microphone permission blocked",
      dotClass: "bg-[#FBBF24]",
    };
  }
  if (speechStatus === "recognition-error") {
    return {
      label: "Voice error • Text ready",
      dotClass: "bg-[#FBBF24]",
    };
  }
  if (speechStatus === "unsupported") {
    return {
      label: "Text mode • Voice unsupported",
      dotClass: "bg-[#B8CCB9]/60",
    };
  }
  return {
    label: "Ready • Hindi / Hinglish",
    dotClass: "bg-[#D4EF9C]",
  };
}

export function CapturePanel({
  onSubmitTranscript,
  onSubmitSpeechAlternatives,
  lowConfidenceActive = false,
}: CapturePanelProps) {
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>("idle");
  const [speechErrorDetail, setSpeechErrorDetail] = useState<string | null>(
    null
  );
  const [interimText, setInterimText] = useState<string>("");
  const [recognizedTranscript, setRecognizedTranscript] = useState<
    string | null
  >(null);
  const [textInput, setTextInput] = useState<string>("");
  const [showExamples, setShowExamples] = useState<boolean>(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const gotFinalResultRef = useRef(false);
  const hadErrorRef = useRef(false);
  const userStoppedRef = useRef(false);
  const hadInterimRef = useRef(false);
  const onSubmitSpeechRef = useRef(onSubmitSpeechAlternatives);
  onSubmitSpeechRef.current = onSubmitSpeechAlternatives;

  useEffect(() => {
    if (!getSpeechRecognitionConstructor()) {
      setSpeechStatus("unsupported");
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const handleMicToggle = () => {
    if (speechStatus === "unsupported") {
      return;
    }

    if (speechStatus === "listening" && recognitionRef.current) {
      userStoppedRef.current = true;
      try {
        recognitionRef.current.stop();
      } catch {
        setSpeechStatus("idle");
      }
      return;
    }

    const SpeechCtor = getSpeechRecognitionConstructor();
    if (!SpeechCtor) {
      setSpeechStatus("unsupported");
      return;
    }

    setSpeechErrorDetail(null);
    setInterimText("");
    gotFinalResultRef.current = false;
    hadErrorRef.current = false;
    userStoppedRef.current = false;
    hadInterimRef.current = false;

    try {
      const recognition = new SpeechCtor();
      recognition.lang = "hi-IN";
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        setSpeechStatus("listening");
        setRecognizedTranscript(null);
      };

      recognition.onresult = (event) => {
        let interim = "";
        let sawFinalResult = false;
        const finalAlternatives: SpeechAlternativeInput[] = [];

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal) {
            sawFinalResult = true;
            const altCount = Math.min(result.length, 3);
            for (let altIdx = 0; altIdx < altCount; altIdx += 1) {
              const alt = result[altIdx];
              if (alt && typeof alt.transcript === "string") {
                finalAlternatives.push({
                  transcript: alt.transcript,
                  confidence: alt.confidence,
                });
              }
            }
          } else {
            interim += result[0]?.transcript ?? "";
          }
        }

        if (interim) {
          hadInterimRef.current = true;
          setInterimText(interim.trim());
        }

        if (sawFinalResult) {
          gotFinalResultRef.current = true;
          setInterimText("");

          const hasNonEmpty = finalAlternatives.some(
            (alt) => alt.transcript.trim().length > 0
          );
          if (!hasNonEmpty) {
            setSpeechStatus("no-speech");
            setSpeechErrorDetail(
              "No speech detected. Please tap the microphone and try again, or type below."
            );
            return;
          }

          setTextInput("");
          setShowExamples(false);
          setSpeechStatus("processing");
          const selectedRawTranscript =
            onSubmitSpeechRef.current(finalAlternatives);
          setRecognizedTranscript(selectedRawTranscript);
          setSpeechStatus("recognized");
        }
      };

      recognition.onerror = (event) => {
        const code = event.error;
        hadErrorRef.current = true;
        setInterimText("");
        if (
          userStoppedRef.current &&
          !hadInterimRef.current &&
          (code === "aborted" || code === "no-speech" || code === "network")
        ) {
          setSpeechStatus("cancelled");
          return;
        }
        if (code === "not-allowed" || code === "service-not-allowed") {
          setSpeechStatus("permission-denied");
          setSpeechErrorDetail(
            "Microphone permission denied. Allow mic access in browser settings or type below."
          );
        } else if (code === "no-speech") {
          setSpeechStatus("no-speech");
          setSpeechErrorDetail(
            "No speech detected. Please tap the microphone and try again, or type below."
          );
        } else if (code === "audio-capture") {
          setSpeechStatus("recognition-error");
          setSpeechErrorDetail(
            "No microphone found. Please try again with a mic connected, or type below."
          );
        } else if (code === "network") {
          setSpeechStatus("recognition-error");
          setSpeechErrorDetail(
            "Voice recognition network error. Please try again, or type your entry below."
          );
        } else if (code === "aborted") {
          setSpeechStatus("cancelled");
        } else {
          setSpeechStatus("recognition-error");
          setSpeechErrorDetail(
            `Speech recognition failed (${code}). Please try again or use the text box below.`
          );
        }
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        setInterimText("");
        if (!gotFinalResultRef.current && !hadErrorRef.current) {
          if (userStoppedRef.current) {
            setSpeechStatus("cancelled");
            return;
          }
          setSpeechStatus("no-speech");
          setSpeechErrorDetail(
            "No speech detected. Please tap the microphone and try again, or type below."
          );
          return;
        }
        setSpeechStatus((prev) => {
          if (prev === "listening") {
            return "idle";
          }
          return prev;
        });
      };

      recognitionRef.current = recognition;
      setSpeechStatus("listening");
      recognition.start();
    } catch {
      setSpeechStatus("recognition-error");
      setSpeechErrorDetail(
        "Could not start voice recognition. Please try again or use the text input below."
      );
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) {
      return;
    }
    setSpeechErrorDetail(null);
    setRecognizedTranscript(null);
    setShowExamples(false);
    if (speechStatus !== "unsupported" && speechStatus !== "listening") {
      setSpeechStatus("idle");
    }
    onSubmitTranscript(trimmed);
    setTextInput("");
  };

  const handleDemoClick = (sentence: string) => {
    setTextInput("");
    setSpeechErrorDetail(null);
    setRecognizedTranscript(null);
    setShowExamples(false);
    if (speechStatus !== "unsupported" && speechStatus !== "listening") {
      setSpeechStatus("idle");
    }
    onSubmitTranscript(sentence);
  };

  const isListening = speechStatus === "listening";
  const isUnsupported = speechStatus === "unsupported";
  const visualState: VoiceVisualState =
    speechStatus === "recognized" && lowConfidenceActive
      ? "low-confidence"
      : speechStatus;
  const statusPill = getStatusPillInfo(speechStatus, lowConfidenceActive);

  return (
    <section
      aria-label="Voice and Text Capture"
      className="bk-voice-stage bk-animate-in relative overflow-hidden rounded-[20px] border border-[#1E4437] p-4 shadow-[0_18px_42px_-22px_rgba(16,45,36,0.55)] sm:p-5"
    >
      <div
        aria-hidden="true"
        className="bk-voice-grain pointer-events-none absolute inset-0"
      />

      <div className="relative z-10 flex flex-col gap-3.5 sm:gap-4">
        {/* Top Context & Privacy Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.09] px-3 py-1 text-[11px] font-semibold text-[#EDF3EC] ring-1 ring-white/12">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${statusPill.dotClass}`}
            />
            <span>{statusPill.label}</span>
          </div>

          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#D4E4D6]">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="h-3.5 w-3.5 shrink-0 text-[#D4EF9C]"
            >
              <rect x="3.25" y="7" width="9.5" height="6.5" rx="1.75" />
              <path
                d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"
                strokeLinecap="round"
              />
            </svg>
            <span>BolKhata does not store your audio</span>
          </p>
        </div>

        {/* Signature Voice Headline + Layered Circular Mic Stage */}
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-center sm:gap-5 sm:text-left">
          {/* Layered Microphone Control */}
          <div className="relative flex shrink-0 items-center justify-center p-1.5">
            {isListening && (
              <span
                aria-hidden="true"
                className="bk-halo-ring pointer-events-none absolute inset-0 rounded-full border-2 border-[#F26352]/65"
              />
            )}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0.5 rounded-full border transition-colors duration-200 ${
                isUnsupported
                  ? "border-white/10"
                  : isListening
                    ? "border-[#F26352]/45 bg-[#F26352]/10"
                    : "border-[#D4EF9C]/28 bg-[#D4EF9C]/[0.07]"
              }`}
            />

            <button
              type="button"
              onClick={handleMicToggle}
              disabled={isUnsupported}
              aria-pressed={isListening}
              aria-label={
                isUnsupported
                  ? "Voice input unsupported in this browser"
                  : isListening
                    ? "Listening in Hindi, tap to stop"
                    : "Tap to speak in Hindi or Hinglish"
              }
              className={`relative flex h-[72px] w-[72px] items-center justify-center rounded-full transition duration-200 focus-visible:outline-none focus-visible:ring-4 sm:h-[78px] sm:w-[78px] ${
                isUnsupported
                  ? "cursor-not-allowed border border-white/15 bg-white/[0.07] text-[#B8CCB9]/50"
                  : isListening
                    ? "bg-[#D94436] text-white shadow-[0_10px_28px_rgba(217,68,54,0.45)] hover:bg-[#C7382A] focus-visible:ring-[#F26352]/45 active:scale-[0.97]"
                    : "bg-[#D4EF9C] text-[#102D24] shadow-[0_8px_24px_rgba(212,239,156,0.28)] hover:bg-[#E0F5B5] hover:shadow-[0_10px_28px_rgba(212,239,156,0.38)] focus-visible:ring-[#D4EF9C]/50 active:scale-[0.97]"
              }`}
            >
              {isListening ? (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-7 w-7"
                >
                  <rect x="6.5" y="6.5" width="11" height="11" rx="2.2" />
                </svg>
              ) : (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.1}
                  className="h-7 w-7 sm:h-8 sm:w-8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 18.25a5.5 5.5 0 0 0 5.5-5.5v-1.25m-5.5 6.75a5.5 5.5 0 0 1-5.5-5.5v-1.25m5.5 6.75v3.25m-3.5 0h7M12 15.25a2.75 2.75 0 0 1-2.75-2.75V5.25a2.75 2.75 0 1 1 5.5 0v7.25a2.75 2.75 0 0 1-2.75 2.75Z"
                  />
                </svg>
              )}
            </button>
          </div>

          {/* Headline + Waveform + Prompt */}
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <h2 className="font-devanagari text-[21px] font-bold leading-snug tracking-tight text-[#FDFCF8] sm:text-[25px]">
                बोलिए, हिसाब रखिए।
              </h2>
              <p className="mt-0.5 text-xs font-medium leading-relaxed text-[#D4E4D6] sm:text-[13px]">
                {isUnsupported
                  ? "Voice input unavailable in this browser — type your Hindi or Hinglish entry below."
                  : isListening
                    ? 'Listening… try "गुप्ता जी को 200 का उधार लिखो" or tap stop to cancel.'
                    : "Tap the mic and speak a sale, repayment, or balance inquiry in Hindi or Hinglish."}
              </p>
            </div>

            <div className="flex flex-col items-center gap-2 sm:flex-row sm:items-center sm:justify-between">
              <VoiceWaveform state={visualState} />
              <span className="text-[11px] font-semibold tracking-wide text-[#D4EF9C]">
                {isUnsupported
                  ? "Keyboard input active"
                  : isListening
                    ? "Tap red control to stop"
                    : "Tap to Speak • Hindi ya Hinglish"}
              </span>
            </div>
          </div>
        </div>

        {/* Accessible Live Region for Interim & Recognized Speech */}
        <div aria-live="polite" className="w-full space-y-2 empty:hidden">
          {isListening && interimText && (
            <div className="w-full rounded-xl border border-[#D4EF9C]/35 bg-white/[0.08] px-3.5 py-2.5 text-sm text-[#FDFCF8]">
              <span className="font-bold text-[#D4EF9C]">Hearing: </span>
              <span className="font-devanagari">{interimText}</span>
            </div>
          )}

          {recognizedTranscript && (
            <div className="w-full rounded-xl border border-white/15 bg-white/[0.09] px-3.5 py-2.5 text-xs font-medium text-[#F5F3EB]">
              <span className="font-bold text-[#D4EF9C]">
                Recognized speech:{" "}
              </span>
              <span className="font-devanagari">
                &ldquo;{recognizedTranscript}&rdquo;
              </span>
            </div>
          )}
        </div>

        {(speechStatus === "permission-denied" ||
          speechStatus === "recognition-error" ||
          speechStatus === "no-speech") &&
          speechErrorDetail && (
            <div
              role="alert"
              className="w-full rounded-xl border border-[#E6C27A] bg-[#FFF9EC] px-3.5 py-2.5 text-xs font-semibold text-[#7A4405]"
            >
              {speechErrorDetail}
            </div>
          )}

        {speechStatus === "unsupported" && (
          <div className="w-full rounded-xl border border-white/15 bg-white/[0.07] px-3.5 py-2.5 text-xs leading-relaxed text-[#E5ECD8]">
            Web Speech API (<code className="text-[#D4EF9C]">SpeechRecognition</code>)
            is not supported in this browser. Use Chrome or Edge on
            desktop/Android for voice, or type Hindi/Hinglish below.
          </div>
        )}

        {/* Integrated Typed Fallback Bar */}
        <form
          onSubmit={handleTextSubmit}
          className="flex w-full items-center gap-1.5 rounded-xl bg-[#FDFCF8] p-1.5 shadow-xs ring-1 ring-white/15 transition focus-within:ring-2 focus-within:ring-[#D4EF9C]"
        >
          <label htmlFor="khata-text-input" className="sr-only">
            Type Hindi or Hinglish ledger sentence
          </label>
          <input
            id="khata-text-input"
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder='e.g. "Gupta ji ko 200 udhaar"'
            className="min-h-[44px] min-w-0 flex-1 bg-transparent px-3 text-[13px] font-medium text-[#18221D] placeholder:text-[#526254] focus:outline-none sm:text-sm"
          />
          <button
            type="submit"
            disabled={!textInput.trim()}
            className="min-h-[44px] shrink-0 rounded-lg bg-[#102D24] px-4 text-xs font-bold tracking-wide text-[#D4EF9C] transition hover:bg-[#22533D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#102D24]/40 disabled:cursor-not-allowed disabled:bg-[#E5ECD8] disabled:text-[#526254] sm:px-5 sm:text-sm"
          >
            Enter
          </button>
        </form>

        {/* Smooth Accordion for Quick Demo Phrases */}
        <div className="w-full">
          <button
            type="button"
            aria-expanded={showExamples}
            aria-controls="demo-examples-panel"
            onClick={() => setShowExamples((prev) => !prev)}
            className="flex min-h-[42px] w-full items-center justify-between rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-left text-xs font-semibold text-[#E5ECD8] transition hover:bg-white/[0.11] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4EF9C]/50"
          >
            <span className="inline-flex items-center gap-2">
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                className="h-3.5 w-3.5 text-[#D4EF9C]"
              >
                <path
                  d="M2.5 4.5h11M2.5 8h8M2.5 11.5h6"
                  strokeLinecap="round"
                />
              </svg>
              <span>Try an example</span>
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className={`h-3.5 w-3.5 text-[#B8CCB9] transition-transform duration-200 ${
                showExamples ? "rotate-180" : ""
              }`}
            >
              <path
                d="M4 6l4 4 4-4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <div
            id="demo-examples-panel"
            aria-hidden={!showExamples}
            className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
              showExamples
                ? "visible grid-rows-[1fr] opacity-100"
                : "pointer-events-none invisible grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="overflow-hidden">
              <div className="mt-2.5 flex flex-wrap gap-2">
                {DEMO_SENTENCES.map((sentence) => (
                  <button
                    key={sentence}
                    type="button"
                    tabIndex={showExamples ? 0 : -1}
                    onClick={() => handleDemoClick(sentence)}
                    className="min-h-[40px] rounded-lg border border-white/15 bg-white/[0.07] px-3 py-1.5 text-left text-xs font-medium text-[#F5F3EB] transition hover:border-[#D4EF9C]/60 hover:bg-[#D4EF9C]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4EF9C]/50 active:scale-[0.99]"
                  >
                    {sentence}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
