'use client';

import React, { useRef, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useUser } from '@/firebase';
import { fetchWithFirebaseAuth } from '@/lib/sentinel/authFetch';
import { useToast } from '@/hooks/use-toast';
import {
  MessageSquareCode,
  Send,
  Bot,
  User as UserIcon,
  CheckCheck,
  Loader2,
  Copy,
  ImagePlus,
  Mic,
  X,
} from 'lucide-react';

interface ChatBubble {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  time: string;
}

export function BotSimulator() {
  const { user } = useUser();
  const { toast } = useToast();

  const [inputMsg, setInputMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [attachedMedia, setAttachedMedia] = useState<{
    kind: 'image' | 'audio';
    name: string;
    mimeType: string;
    base64: string;
  } | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<ChatBubble[]>([
    {
      id: '1',
      sender: 'bot',
      text: '👋 ¡Hola! Soy Clarity Bot v2. Puedes enviarme mensajes de texto, fotos de tickets o notas de voz (ej: *"Gasté $12.500 en Farmacity con Galicia"* o adjuntar comprobante).',
      time: 'Ahora',
    },
  ]);

  const handleAttachFile = (kind: 'image' | 'audio', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = String(ev.target?.result || '');
      if (base64) {
        setAttachedMedia({
          kind,
          name: file.name,
          mimeType: file.type || (kind === 'image' ? 'image/jpeg' : 'audio/mpeg'),
          base64,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSend = async () => {
    if ((!inputMsg.trim() && !attachedMedia) || !user?.uid) return;

    const userText = inputMsg.trim();
    const mediaLabel = attachedMedia
      ? `${userText ? `${userText}\n` : ''}[Adjunto ${attachedMedia.kind === 'image' ? 'Foto' : 'Audio'}: ${attachedMedia.name}]`
      : userText;
    const nowStr = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });

    setMessages((prev) => [
      ...prev,
      { id: Date.now().toString(), sender: 'user', text: mediaLabel, time: nowStr },
    ]);
    const mediaSnapshot = attachedMedia;
    setInputMsg('');
    setAttachedMedia(null);
    setIsLoading(true);

    try {
      const res = await fetchWithFirebaseAuth('/api/bot/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userText,
          userId: user.uid,
          ...(mediaSnapshot?.kind === 'image'
            ? { imageBase64: mediaSnapshot.base64, mimeType: mediaSnapshot.mimeType }
            : {}),
          ...(mediaSnapshot?.kind === 'audio'
            ? { audioBase64: mediaSnapshot.base64, mimeType: mediaSnapshot.mimeType }
            : {}),
        }),
      });

      const data = await res.json();
      const botReply = data.reply || data.error || 'Mensaje procesado.';

      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          sender: 'bot',
          text: botReply,
          time: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);

      if (data.success) {
        toast({
          title: 'Transacción guardada en tu cuenta',
          description: `Se registró: ${data.transaction.description} ($${data.transaction.amount})`,
        });
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          sender: 'bot',
          text: '⚠️ No se pudo conectar con el servidor del bot.',
          time: nowStr,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const webhookUrl = typeof window !== 'undefined' ? `${window.location.origin}/api/bot/webhook` : '/api/bot/webhook';

  const handleCopyWebhookUrl = () => {
    navigator.clipboard.writeText(webhookUrl);
    toast({
      title: 'URL copiada',
      description: 'Pega esta URL en tu integración de Twilio WhatsApp o Telegram BotFather.',
    });
  };

  return (
    <Card className="border-primary/20">
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <MessageSquareCode className="h-5 w-5 text-emerald-500" />
              <CardTitle>Agente Autónomo Bot (WhatsApp & Telegram)</CardTitle>
            </div>
            <CardDescription className="mt-1">
              Registra gastos dictados por mensaje natural con Gemini AI. Conecta tu bot vía Webhook o pruébalo en el simulador.
            </CardDescription>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyWebhookUrl}
            className="text-xs gap-1.5 h-8 font-mono shrink-0"
          >
            <Copy className="h-3.5 w-3.5" />
            Copiar URL Webhook
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Chat Simulator Box */}
        <div className="rounded-xl border bg-muted/20 p-3 sm:p-4 space-y-3 min-h-[220px] max-h-[340px] overflow-y-auto">
          {messages.map((m) => {
            const isBot = m.sender === 'bot';
            return (
              <div
                key={m.id}
                className={`flex items-start gap-2 ${isBot ? 'justify-start' : 'justify-end'}`}
              >
                {isBot && (
                  <div className="h-7 w-7 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-600 shrink-0 mt-0.5">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-3 text-xs leading-relaxed space-y-1 shadow-sm ${
                    isBot
                      ? 'bg-card border text-foreground'
                      : 'bg-primary text-primary-foreground font-medium'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  <div className={`flex items-center justify-end gap-1 text-[10px] ${isBot ? 'text-muted-foreground' : 'text-primary-foreground/75'}`}>
                    <span>{m.time}</span>
                    {!isBot && <CheckCheck className="h-3 w-3" />}
                  </div>
                </div>
                {!isBot && (
                  <div className="h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center text-primary shrink-0 mt-0.5">
                    <UserIcon className="h-4 w-4" />
                  </div>
                )}
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground pl-9">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Clarity Bot está pensando y registrando...</span>
            </div>
          )}
        </div>

        {attachedMedia && (
          <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-1.5 text-xs">
            <span>
              Adjunto listo ({attachedMedia.kind === 'image' ? 'Ticket' : 'Audio'}):{' '}
              <strong>{attachedMedia.name}</strong>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => setAttachedMedia(null)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {/* Input bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleAttachFile('image', e)}
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => handleAttachFile('audio', e)}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            title="Adjuntar foto de ticket"
            onClick={() => imageInputRef.current?.click()}
            disabled={isLoading}
            className="shrink-0"
          >
            <ImagePlus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            title="Adjuntar nota de voz"
            onClick={() => audioInputRef.current?.click()}
            disabled={isLoading}
            className="shrink-0"
          >
            <Mic className="h-4 w-4" />
          </Button>
          <Input
            placeholder='Escribe o adjunta ticket/audio: "Gasté $14.500 en Coto"...'
            value={inputMsg}
            onChange={(e) => setInputMsg(e.target.value)}
            disabled={isLoading}
            className="text-xs font-medium"
          />
          <Button
            type="submit"
            size="sm"
            disabled={isLoading || (!inputMsg.trim() && !attachedMedia)}
            className="gap-1.5 shrink-0"
          >
            <Send className="h-4 w-4" />
            Enviar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

