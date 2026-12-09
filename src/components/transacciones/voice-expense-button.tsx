'use client';

import React, { useRef, useState } from 'react';
import { Mic, MicOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import type { VoiceParsedTransaction } from '@/app/api/transacciones/voice-parse/route';

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

interface VoiceExpenseButtonProps {
  categories: string[];
  activeTab: 'ingreso' | 'gasto';
  onParsed: (parsed: VoiceParsedTransaction, rawTranscript: string) => void;
}

export function VoiceExpenseButton({
  categories,
  activeTab,
  onParsed,
}: VoiceExpenseButtonProps) {
  const { toast } = useToast();
  const [isListening, setIsListening] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const finalTranscriptRef = useRef<string>('');

  const processTranscript = async (transcript: string) => {
    const clean = transcript.trim();
    if (!clean) return;
    setIsParsing(true);
    try {
      const res = await fetchWithFirebaseAuth('/api/transacciones/voice-parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: clean,
          categories,
          activeTab,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'No se pudo interpretar el dictado.');
      }
      const parsed = (await res.json()) as VoiceParsedTransaction;
      onParsed(parsed, clean);
      toast({
        title: 'Dictado procesado',
        description: `"${clean}" → ${parsed.description}${parsed.amount ? ` ($${parsed.amount} ${parsed.currency})` : ''}`,
      });
    } catch (err: unknown) {
      toast({
        title: 'Error en dictado por voz',
        description: err instanceof Error ? err.message : 'No se pudo procesar el audio.',
        variant: 'destructive',
      });
    } finally {
      setIsParsing(false);
      setLiveTranscript('');
    }
  };

  const handleToggleListening = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      toast({
        title: 'Dictado por voz no disponible',
        description:
          'Tu navegador no soporta Web Speech API. Prueba desde Chrome, Edge o Android.',
        variant: 'destructive',
      });
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = 'es-AR';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      finalTranscriptRef.current = '';
      setLiveTranscript('');

      recognition.onresult = (event) => {
        let collected = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const chunk = event.results[i]?.[0]?.transcript || '';
          collected += `${chunk} `;
        }
        const trimmed = collected.trim();
        finalTranscriptRef.current = trimmed;
        setLiveTranscript(trimmed);
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error && event.error !== 'no-speech' && event.error !== 'aborted') {
          toast({
            title: 'Error de micrófono',
            description: `Permiso o dispositivo no disponible (${event.error}).`,
            variant: 'destructive',
          });
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        const text = finalTranscriptRef.current;
        if (text) {
          void processTranscript(text);
        }
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      toast({
        title: 'No se pudo iniciar el micrófono',
        description: 'Verifica los permisos de micrófono del navegador.',
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant={isListening ? 'destructive' : 'outline'}
        size="sm"
        disabled={isParsing}
        onClick={handleToggleListening}
        className="text-xs h-8 shrink-0 bg-background gap-1.5"
        title="Dictar gasto o ingreso por voz (ej: Gasté 15 mil pesos en súper)"
      >
        {isParsing ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Analizando...
          </>
        ) : isListening ? (
          <>
            <MicOff className="h-3.5 w-3.5 animate-pulse" />
            Detener voz
          </>
        ) : (
          <>
            <Mic className="h-3.5 w-3.5 text-primary" />
            Dictar (Voz)
          </>
        )}
      </Button>
      {isListening && liveTranscript && (
        <span className="text-[10px] text-primary max-w-[200px] truncate">{liveTranscript}</span>
      )}
    </div>
  );
}
