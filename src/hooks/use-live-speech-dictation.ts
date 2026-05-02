import { useCallback, useEffect, useRef, useState } from "react";
import { getSpeechRecognitionCtor } from "@/lib/speech-recognition";

type UseLiveSpeechDictationOptions = {
  /** Snapshotted when dictation starts */
  value: string;
  /** Push full next string into the controlled field */
  setValue: (next: string) => void;
  /** Stop when parent disables (e.g. sending message) */
  disabled?: boolean;
  /** BCP-47 tag, default en-US */
  lang?: string;
};

export type LiveSpeechDictation = {
  listening: boolean;
  supported: boolean;
  error: string | null;
  toggle: () => void;
  stop: () => void;
};

/**
 * Browser speech-to-text with interim results, merged into a controlled string.
 */
export function useLiveSpeechDictation({
  value,
  setValue,
  disabled,
  lang = "en-US",
}: UseLiveSpeechDictationOptions): LiveSpeechDictation {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctor = getSpeechRecognitionCtor();
  const supported = ctor !== null;

  const valueRef = useRef(value);
  valueRef.current = value;

  const recRef = useRef<SpeechRecognition | null>(null);
  const baseRef = useRef("");
  const committedRef = useRef("");

  const stop = useCallback(() => {
    const r = recRef.current;
    recRef.current = null;
    if (r) {
      try {
        r.onresult = null;
        r.onerror = null;
        r.onend = null;
        r.stop();
      } catch {
        try {
          r.abort();
        } catch {
          /* ignore */
        }
      }
    }
    setListening(false);
  }, []);

  const start = useCallback(() => {
    if (!ctor || disabled) return;
    setError(null);
    stop();

    baseRef.current = valueRef.current;
    committedRef.current = "";

    const recognition = new ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          committedRef.current += res[0]?.transcript ?? "";
        }
      }
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (!res.isFinal) {
          interim += res[0]?.transcript ?? "";
        }
      }
      setValue(baseRef.current + committedRef.current + interim);
    };

    recognition.onerror = (ev: SpeechRecognitionErrorEvent) => {
      if (ev.error === "aborted" || ev.error === "no-speech") {
        setError(null);
      } else if (ev.error === "not-allowed") {
        setError("Microphone permission denied.");
      } else {
        setError(ev.message || ev.error || "Speech recognition error.");
      }
      setListening(false);
      recRef.current = null;
    };

    recognition.onend = () => {
      recRef.current = null;
      setListening(false);
    };

    recRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start microphone.");
      recRef.current = null;
      setListening(false);
    }
  }, [ctor, disabled, lang, setValue, stop]);

  const toggle = useCallback(() => {
    if (!supported || disabled) return;
    if (listening) {
      stop();
    } else {
      start();
    }
  }, [disabled, listening, start, stop, supported]);

  useEffect(() => {
    if (disabled && listening) {
      stop();
    }
  }, [disabled, listening, stop]);

  useEffect(() => () => stop(), [stop]);

  return { listening, supported, error, toggle, stop };
}
