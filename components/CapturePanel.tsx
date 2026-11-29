"use client";

import { useEffect, useRef, useState } from "react";
import type { SpeechAlternativeInput } from "@/lib/ledger";

export type SpeechStatus =
  | "idle"
  | "listening"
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

export function CapturePanel({
  onSubmitTranscript,
  onSubmitSpeechAlternatives,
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
          setInterimText(interim.trim());
        }

        if (sawFinalResult) {
          gotFinalResultRef.current = true;
          setInterimText("");

          const hasNonEmpty = finalAlternatives.some(
            (alt) => alt.transcript.trim().length > 0
          );
          if (!hasNonEmpty) {
            setSpeechStatus("recognition-error");
            setSpeechErrorDetail(
              "No speech detected. Please tap the microphone and try again, or type below."
            );
            return;
          }

          setTextInput("");
          const selectedRawTranscript =
            onSubmitSpeechRef.current(finalAlternatives);
          setRecognizedTranscript(selectedRawTranscript);
        }
      };

      recognition.onerror = (event) => {
        const code = event.error;
        hadErrorRef.current = true;
        setInterimText("");
        if (code === "not-allowed" || code === "service-not-allowed") {
          setSpeechStatus("permission-denied");
          setSpeechErrorDetail(
            "Microphone permission denied. Allow mic access in browser settings or type below."
          );
        } else if (code === "no-speech") {
          setSpeechStatus("recognition-error");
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
          setSpeechStatus("idle");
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
          setSpeechStatus("recognition-error");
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
    onSubmitTranscript(trimmed);
    setTextInput("");
  };

  const handleDemoClick = (sentence: string) => {
    setTextInput("");
    onSubmitTranscript(sentence);
  };

  const isListening = speechStatus === "listening";
  const isUnsupported = speechStatus === "unsupported";

  return (
    <section
      aria-label="Voice and Text Capture"
      className="rounded-2xl border border-stone-300 bg-white p-4 shadow-sm"
    >
      <div className="flex flex-col items-center gap-3">
        <div className="w-full">
          <button
            type="button"
            onClick={handleMicToggle}
            disabled={isUnsupported}
            aria-pressed={isListening}
            className={`relative flex w-full items-center justify-center gap-3 rounded-2xl px-5 py-4 text-base font-bold transition focus:outline-none focus:ring-4 ${
              isUnsupported
                ? "cursor-not-allowed border border-stone-300 bg-stone-100 text-stone-500"
                : isListening
                  ? "bg-red-600 text-white shadow-md ring-4 ring-red-200 hover:bg-red-700 focus:ring-red-300"
                  : "bg-orange-700 text-white shadow-sm hover:bg-orange-800 active:scale-[0.99] focus:ring-orange-300"
            }`}
          >
            <span
              className={`flex h-10 w-10 items-center justify-center rounded-full ${
                isUnsupported
                  ? "bg-stone-200 text-stone-500"
                  : isListening
                    ? "animate-pulse bg-white text-red-600"
                    : "bg-orange-800 text-white"
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                className="h-5 w-5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z"
                />
              </svg>
            </span>
            <span className="text-left">
              <span className="block leading-tight">
                {isUnsupported
                  ? "Voice Input Unsupported Here"
                  : isListening
                    ? "Listening (Hindi)… Tap to Stop"
                    : "Tap to Speak (Hindi / Hinglish)"}
              </span>
              <span
                className={`block text-xs font-medium ${
                  isUnsupported
                    ? "text-stone-500"
                    : isListening
                      ? "text-red-100"
                      : "text-orange-100"
                }`}
              >
                {isUnsupported
                  ? "Browser lacks Web Speech API — use text box below"
                  : isListening
                    ? 'Speak e.g. "गुप्ता जी को 200 का उधार लिखो"'
                    : "Hindi ya Hinglish mein bolo"}
              </span>
            </span>
          </button>
          <p className="mt-1.5 text-center text-[11px] font-medium text-stone-500">
            BolKhata does not store your audio
          </p>
        </div>

        {/* Accessible live region immediately underneath microphone button for interim & recognized transcript */}
        <div aria-live="polite" className="w-full space-y-2 empty:hidden">
          {isListening && interimText && (
            <div className="w-full rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-stone-800">
              <span className="font-semibold text-orange-800">Hearing: </span>
              {interimText}
            </div>
          )}

          {recognizedTranscript && (
            <div className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-800">
              <span className="font-bold text-stone-900">
                Recognized speech:{" "}
              </span>
              &ldquo;{recognizedTranscript}&rdquo;
            </div>
          )}
        </div>

        {(speechStatus === "permission-denied" ||
          speechStatus === "recognition-error") &&
          speechErrorDetail && (
            <div
              role="alert"
              className="w-full rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950"
            >
              {speechErrorDetail}
            </div>
          )}

        {speechStatus === "unsupported" && (
          <div className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs text-stone-700">
            Web Speech API (<code>SpeechRecognition</code>) is not supported in
            this browser. Use Chrome or Edge on desktop/Android for voice, or
            type Hindi/Hinglish below.
          </div>
        )}

        {/* Text fallback input — always visible, enabled, and functional */}
        <form onSubmit={handleTextSubmit} className="flex w-full gap-2">
          <label htmlFor="khata-text-input" className="sr-only">
            Type Hindi or Hinglish ledger sentence
          </label>
          <input
            id="khata-text-input"
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder='Type e.g. "Gupta ji ko 200 ka udhaar likho"'
            className="min-h-[46px] flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm font-medium text-stone-900 placeholder:text-stone-500 focus:border-orange-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-200"
          />
          <button
            type="submit"
            disabled={!textInput.trim()}
            className="min-h-[46px] shrink-0 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
          >
            Enter
          </button>
        </form>

        {/* Collapsible demo sentence chips (collapsed by default) */}
        <div className="w-full pt-1">
          <button
            type="button"
            aria-expanded={showExamples}
            aria-controls="demo-examples-panel"
            onClick={() => setShowExamples((prev) => !prev)}
            className="flex w-full items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left text-xs font-bold text-stone-700 transition hover:bg-stone-100"
          >
            <span>Try an example</span>
            <span aria-hidden="true" className="text-[10px] text-stone-500">
              {showExamples ? "▲" : "▼"}
            </span>
          </button>

          {showExamples && (
            <div
              id="demo-examples-panel"
              className="mt-2 flex flex-wrap gap-1.5"
            >
              {DEMO_SENTENCES.map((sentence) => (
                <button
                  key={sentence}
                  type="button"
                  onClick={() => handleDemoClick(sentence)}
                  className="rounded-lg border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-left text-xs font-medium text-stone-800 transition hover:border-orange-500 hover:bg-orange-50 active:bg-orange-100"
                >
                  {sentence}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
