'use client';

import { useState, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Mic, MicOff, X, Send, Loader2 } from 'lucide-react';

interface VoiceButtonProps {
  onTranscript?: (text: string) => void;
  onCommand?: (text: string) => void;
  className?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export default function VoiceButton({ onTranscript, onCommand, className }: VoiceButtonProps) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const [showOverlay, setShowOverlay] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [mounted, setMounted] = useState(false);
  const recognitionRef = useRef<ReturnType<typeof createRecognition> | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const SR = (window as unknown as Record<string, unknown>).SpeechRecognition ||
               (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) setSupported(false);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);

  // Lock body scroll when overlay is open
  useEffect(() => {
    if (showOverlay) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [showOverlay]);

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

  const sendToAI = async (message: string) => {
    if (!message.trim()) return;

    const userMsg: ChatMessage = { role: 'user', content: message.trim() };
    setChatHistory(prev => [...prev, userMsg]);
    setAiLoading(true);

    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: message.trim(),
          history: chatHistory.slice(-10),
        }),
      });
      const data = await res.json();
      if (data.reply) {
        setChatHistory(prev => [...prev, { role: 'assistant', content: data.reply }]);
      } else if (data.error) {
        setChatHistory(prev => [...prev, { role: 'assistant', content: `Error: ${data.error}` }]);
      }
    } catch {
      setChatHistory(prev => [...prev, { role: 'assistant', content: 'Failed to connect to AI.' }]);
    } finally {
      setAiLoading(false);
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
        onTranscript?.(text);
        onCommand?.(text);
        sendToAI(text);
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
  }, [supported, onTranscript, onCommand, chatHistory]);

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
  }, [stopListening]);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (textInput.trim()) {
      sendToAI(textInput);
      setTextInput('');
    }
  };

  if (!supported) {
    return (
      <button
        onClick={() => alert('Voice not supported. Try Chrome.')}
        className={className}
        aria-label="Voice not supported"
      >
        <MicOff className="w-[18px] h-[18px] text-white opacity-50" strokeWidth={2.5} />
      </button>
    );
  }

  const overlayJSX = (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100dvh',
        backgroundColor: '#0F1419',
        color: '#F1F5F9',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '16px',
          borderBottom: '1px solid #2A3544',
          flexShrink: 0,
        }}
      >
        <h3 style={{ fontWeight: 600, fontSize: '16px', color: '#F1F5F9', margin: 0 }}>Scope Assistant</h3>
        <button
          onClick={closeOverlay}
          style={{
            width: 40,
            height: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '50%',
            backgroundColor: '#243040',
            color: '#94A3B8',
            border: 'none',
            cursor: 'pointer',
          }}
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Chat area */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {chatHistory.length === 0 && (
          <div style={{ textAlign: 'center', paddingTop: '48px', paddingBottom: '48px' }}>
            <Mic style={{ width: 40, height: 40, margin: '0 auto 16px', color: '#FF6B2B', display: 'block' }} />
            <p style={{ color: '#94A3B8', fontSize: '14px', margin: '0 0 8px' }}>
              Ask me anything about restoration scope, IICRC standards, or protocols.
            </p>
            <p style={{ color: '#64748B', fontSize: '12px', margin: 0 }}>
              Tap the mic to speak or type below.
            </p>
          </div>
        )}
        {chatHistory.map((msg, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start' }}>
            <div
              style={{
                maxWidth: '85%',
                borderRadius: '12px',
                padding: '12px 16px',
                fontSize: '14px',
                lineHeight: '1.6',
                backgroundColor: msg.role === 'user' ? '#22C55E' : '#1C2530',
                color: msg.role === 'user' ? '#fff' : '#F1F5F9',
                border: msg.role === 'assistant' ? '1px solid #2A3544' : 'none',
                whiteSpace: 'pre-wrap',
              }}
            >
              {msg.content}
            </div>
          </div>
        ))}
        {aiLoading && (
          <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
            <div style={{ borderRadius: '12px', padding: '12px 16px', backgroundColor: '#1C2530', border: '1px solid #2A3544' }}>
              <Loader2 className="w-4 h-4 animate-spin" style={{ color: '#94A3B8' }} />
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Input area */}
      <div
        style={{
          padding: '16px',
          paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 24px))',
          borderTop: '1px solid #2A3544',
          flexShrink: 0,
        }}
      >
        <form onSubmit={handleTextSubmit} style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={listening ? stopListening : startListening}
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              backgroundColor: listening ? '#EF4444' : '#FF6B2B',
              border: 'none',
              cursor: 'pointer',
            }}
            aria-label={listening ? 'Stop' : 'Speak'}
          >
            {listening ? <MicOff className="w-5 h-5 text-white" /> : <Mic className="w-5 h-5 text-white" />}
          </button>
          <input
            type="text"
            value={textInput}
            onChange={e => setTextInput(e.target.value)}
            placeholder={listening ? 'Listening...' : 'Type or tap mic...'}
            style={{
              flex: 1,
              borderRadius: '12px',
              padding: '12px 16px',
              fontSize: '14px',
              minHeight: '48px',
              backgroundColor: '#1C2530',
              color: '#F1F5F9',
              border: '1px solid #2A3544',
              outline: 'none',
            }}
          />
          <button
            type="submit"
            disabled={!textInput.trim() || aiLoading}
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              backgroundColor: '#3B82F6',
              border: 'none',
              cursor: 'pointer',
              opacity: !textInput.trim() || aiLoading ? 0.3 : 1,
            }}
            aria-label="Send"
          >
            <Send className="w-5 h-5 text-white" />
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      <button
        onClick={() => { setShowOverlay(true); }}
        className={className}
        aria-label="Open scope assistant"
      >
        <Mic className="w-[18px] h-[18px] text-white" strokeWidth={2.5} />
      </button>

      {showOverlay && mounted && createPortal(overlayJSX, document.body)}
    </>
  );
}
