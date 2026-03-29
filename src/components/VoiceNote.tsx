'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { Mic, MicOff, Loader2, Check, RotateCcw } from 'lucide-react';

interface VoiceNoteProps {
  value: string;
  onChange: (text: string) => void;
  onSave?: (text: string) => void;
  placeholder?: string;
  label?: string;
  showSave?: boolean;
}

export default function VoiceNote({ value, onChange, onSave, placeholder, label, showSave = false }: VoiceNoteProps) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [rawTranscript, setRawTranscript] = useState('');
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
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    return recognition;
  }

  const cleanUpWithAI = async (transcript: string) => {
    if (!transcript.trim()) return;
    setCleaning(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: transcript.trim(),
          mode: 'voice_note',
        }),
      });
      const data = await res.json();
      if (data.reply) {
        onChange(data.reply);
      }
    } catch {
      // Keep raw transcript if AI fails
    } finally {
      setCleaning(false);
    }
  };

  const startListening = useCallback(() => {
    if (!supported) return;

    if (typeof window !== 'undefined' && window.location.protocol === 'http:' && window.location.hostname !== 'localhost') {
      alert('Voice input requires HTTPS. Use the Cloudflare tunnel URL.');
      return;
    }

    const recognition = createRecognition();
    if (!recognition) return;

    recognitionRef.current = recognition;

    recognition.onresult = (event: { results: SpeechRecognitionResultList }) => {
      const result = event.results[0];
      if (result.isFinal) {
        const text = result[0].transcript;
        setRawTranscript(text);
        // Show raw transcript immediately, then clean up with AI
        onChange(text);
        cleanUpWithAI(text);
      }
    };

    recognition.onerror = () => {
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognition.start();
    setListening(true);
  }, [supported]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setListening(false);
  }, []);

  return (
    <div>
      {label && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <label style={{ fontSize: '14px', fontWeight: 500, color: '#94A3B8' }}>{label}</label>
          <div style={{ display: 'flex', gap: '4px' }}>
            {rawTranscript && !cleaning && (
              <button
                type="button"
                onClick={() => { onChange(rawTranscript); }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '4px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'transparent',
                  color: '#94A3B8',
                  border: '1px solid #2A3544',
                  cursor: 'pointer',
                  fontSize: '11px',
                }}
                title="Revert to raw transcript"
              >
                <RotateCcw style={{ width: 12, height: 12 }} />
                Raw
              </button>
            )}
            {supported && (
              <button
                type="button"
                onClick={listening ? stopListening : startListening}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: listening ? '#EF4444' : 'rgba(139, 92, 42, 0.3)',
                  border: 'none',
                  cursor: 'pointer',
                }}
                aria-label={listening ? 'Stop recording' : 'Start voice note'}
              >
                {cleaning ? (
                  <Loader2 style={{ width: 14, height: 14, color: '#94A3B8' }} className="animate-spin" />
                ) : listening ? (
                  <MicOff style={{ width: 14, height: 14, color: '#fff' }} />
                ) : (
                  <Mic style={{ width: 14, height: 14, color: '#D4A574' }} />
                )}
              </button>
            )}
          </div>
        </div>
      )}
      <textarea
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder || 'Tap the mic to dictate or type here...'}
        style={{
          width: '100%',
          backgroundColor: '#1C2530',
          border: '1px solid #2A3544',
          borderRadius: '12px',
          padding: '12px',
          color: '#F1F5F9',
          fontSize: '14px',
          resize: 'none',
          height: '96px',
          outline: 'none',
          fontFamily: 'inherit',
        }}
      />
      {cleaning && (
        <p style={{ fontSize: '11px', color: '#94A3B8', marginTop: '4px' }}>
          Cleaning up transcript...
        </p>
      )}
      {showSave && onSave && (
        <button
          type="button"
          onClick={() => onSave(value)}
          disabled={!value.trim()}
          style={{
            marginTop: '8px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 16px',
            borderRadius: '12px',
            backgroundColor: '#22C55E',
            color: '#fff',
            border: 'none',
            cursor: 'pointer',
            fontSize: '14px',
            fontWeight: 500,
            opacity: !value.trim() ? 0.3 : 1,
            minHeight: '40px',
          }}
        >
          <Check style={{ width: 16, height: 16 }} />
          Save Note
        </button>
      )}
    </div>
  );
}
