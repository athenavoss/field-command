'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Mic, MicOff, X } from 'lucide-react';

interface VoiceButtonProps {
  onTranscript?: (text: string) => void;
  onCommand?: (text: string) => void;
  className?: string;
}

// Extend Window for SpeechRecognition
interface SpeechRecognitionEvent {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent {
  error: string;
}

export default function VoiceButton({ onTranscript, onCommand, className }: VoiceButtonProps) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [supported, setSupported] = useState(true);
  const [showOverlay, setShowOverlay] = useState(false);
  const recognitionRef = useRef<ReturnType<typeof createRecognition> | null>(null);

  useEffect(() => {
    const SR = (window as unknown as Record<string, unknown>).SpeechRecognition ||
               (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) setSupported(false);
  }, []);

  function createRecognition() {
    const SR = (window as unknown as Record<string, unknown>).SpeechRecognition ||
               (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new (SR as any)();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    return recognition;
  }

  const startListening = useCallback(() => {
    if (!supported) return;

    const recognition = createRecognition();
    if (!recognition) return;

    recognitionRef.current = recognition;
    setTranscript('');
    setShowOverlay(true);

    let finalTranscript = '';

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalTranscript += result[0].transcript + ' ';
        } else {
          interim += result[0].transcript;
        }
      }
      setTranscript(finalTranscript + interim);
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error !== 'aborted') {
        console.error('Speech recognition error:', event.error);
      }
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
      if (finalTranscript.trim()) {
        onTranscript?.(finalTranscript.trim());
        onCommand?.(finalTranscript.trim());
      }
    };

    recognition.start();
    setListening(true);
  }, [supported, onTranscript, onCommand]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  const closeOverlay = useCallback(() => {
    stopListening();
    setShowOverlay(false);
    setTranscript('');
  }, [stopListening]);

  if (!supported) {
    return (
      <button
        onClick={() => alert('Voice input is not supported in this browser. Try Chrome or Edge.')}
        className={className}
        aria-label="Voice not supported"
      >
        <MicOff className="w-[18px] h-[18px] text-white opacity-50" strokeWidth={2.5} />
      </button>
    );
  }

  return (
    <>
      <button
        onClick={listening ? stopListening : startListening}
        className={className}
        aria-label={listening ? 'Stop voice input' : 'Start voice input'}
      >
        <Mic className={`w-[18px] h-[18px] text-white ${listening ? 'animate-pulse' : ''}`} strokeWidth={2.5} />
      </button>

      {showOverlay && (
        <div className="fixed inset-0 z-[100] bg-bg/90 backdrop-blur-sm flex flex-col items-center justify-center p-6">
          <button
            onClick={closeOverlay}
            className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full bg-surface-alt text-muted hover:text-text transition-colors"
            aria-label="Close voice input"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex flex-col items-center gap-6 max-w-md w-full">
            {/* Pulsing mic indicator */}
            <div className={`w-20 h-20 rounded-full flex items-center justify-center ${
              listening
                ? 'bg-financial shadow-lg shadow-financial/30 voice-pulse'
                : 'bg-surface-alt'
            }`}>
              <Mic className={`w-8 h-8 ${listening ? 'text-white' : 'text-muted'}`} />
            </div>

            <p className="text-muted text-sm">
              {listening ? 'Listening...' : 'Tap mic to start'}
            </p>

            {/* Transcript display */}
            <div className="w-full min-h-[100px] bg-surface border border-border rounded-xl p-4">
              {transcript ? (
                <p className="text-text text-sm leading-relaxed">{transcript}</p>
              ) : (
                <p className="text-muted/50 text-sm italic">
                  {listening ? 'Say something...' : 'Voice transcript will appear here'}
                </p>
              )}
            </div>

            <div className="flex gap-3">
              {listening ? (
                <button
                  onClick={stopListening}
                  className="inline-flex items-center gap-2 bg-error text-white px-6 py-3 rounded-xl font-medium min-h-[48px] active:scale-95 transition-all"
                >
                  <MicOff className="w-4 h-4" />
                  Stop
                </button>
              ) : (
                <>
                  <button
                    onClick={startListening}
                    className="inline-flex items-center gap-2 bg-primary text-white px-6 py-3 rounded-xl font-medium min-h-[48px] active:scale-95 transition-all"
                  >
                    <Mic className="w-4 h-4" />
                    Start Again
                  </button>
                  <button
                    onClick={closeOverlay}
                    className="inline-flex items-center gap-2 bg-surface-alt text-muted px-6 py-3 rounded-xl font-medium min-h-[48px] active:scale-95 transition-all hover:text-text"
                  >
                    Done
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
