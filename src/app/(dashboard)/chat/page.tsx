'use client';

import { useEffect, useRef, useState } from 'react';
import {
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  addDoc,
  serverTimestamp,
  doc,
  setDoc,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { firestore } from '@/lib/firebase/client';
import { useAuthStore } from '@/lib/stores/auth-store';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { InlineLoader } from '@/components/shared/loaders';
import { cn } from '@/lib/utils';
import { Send, Lock, MessageSquare, Loader2 } from 'lucide-react';

const GENERAL_ROOM_ID = 'general';

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt?: { toDate?: () => Date };
}

export default function ChatPage() {
  const { tenant, user, hasPermission } = useAuthStore();
  const canAccess = hasPermission('chat.access');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [ensuringRoom, setEnsuringRoom] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Ensure the general room exists; idempotent
  useEffect(() => {
    if (!tenant || !canAccess) return;
    setEnsuringRoom(true);
    const roomRef = doc(firestore(), `${COLLECTIONS.chatRooms(tenant.id)}/${GENERAL_ROOM_ID}`);
    setDoc(
      roomRef,
      {
        name: 'General',
        description: 'Tenant-wide team chat',
        createdAt: serverTimestamp(),
      },
      { merge: true }
    )
      .catch((err) => {
        // Permission errors here would be a rules issue — log and let the subscribe still try
        console.warn('[chat ensureRoom] failed', err);
      })
      .finally(() => setEnsuringRoom(false));
  }, [tenant, canAccess]);

  // Subscribe to messages
  useEffect(() => {
    if (!tenant || !canAccess) return;
    const messagesPath = `${COLLECTIONS.chatRooms(tenant.id)}/${GENERAL_ROOM_ID}/messages`;
    const q = query(
      collection(firestore(), messagesPath),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        // Reverse so newest is at the bottom
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as ChatMessage))
          .reverse();
        setMessages(list);
        setLoading(false);
      },
      (err) => {
        console.error('[chat messages] read failed', err);
        toast.error('Failed to load chat — check permissions');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [tenant, canAccess]);

  // Scroll to bottom on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !user) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    if (trimmed.length > 2000) {
      toast.error('Message too long (max 2000 chars)');
      return;
    }
    setSending(true);
    const messagesPath = `${COLLECTIONS.chatRooms(tenant.id)}/${GENERAL_ROOM_ID}/messages`;
    try {
      await addDoc(collection(firestore(), messagesPath), {
        senderId: user.id,
        senderName: user.displayName ?? user.email,
        text: trimmed,
        createdAt: serverTimestamp(),
      });
      setText('');
    } catch (err) {
      console.error('[chat send] failed', err);
      toast.error(err instanceof Error ? err.message : 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  if (!canAccess) {
    return (
      <Card>
        <CardContent className="grid place-items-center gap-3 p-12 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">No access</p>
          <p className="text-sm text-muted-foreground">
            You don't have permission to access chat.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex h-[calc(100vh-9rem)] flex-col space-y-4">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight flex items-center gap-2">
          <MessageSquare className="h-7 w-7 text-accent" /> Team Chat
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          General — visible to everyone in your tenant.
        </p>
      </div>

      <Card className="flex flex-1 flex-col overflow-hidden">
        <CardContent className="flex flex-1 flex-col overflow-hidden p-0">
          <div className="flex-1 overflow-y-auto p-4">
            {loading || ensuringRoom ? (
              <InlineLoader message="Loading messages…" />
            ) : messages.length === 0 ? (
              <div className="grid h-full place-items-center text-center text-muted-foreground">
                <div>
                  <MessageSquare className="mx-auto h-10 w-10 opacity-40" />
                  <p className="mt-3 text-sm">No messages yet. Say hello.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((m, idx) => {
                  const isSelf = m.senderId === user?.id;
                  const prev = messages[idx - 1];
                  const showSender = !prev || prev.senderId !== m.senderId;
                  const time = m.createdAt?.toDate?.();
                  return (
                    <div
                      key={m.id}
                      className={cn(
                        'flex flex-col',
                        isSelf ? 'items-end' : 'items-start'
                      )}
                    >
                      {showSender && (
                        <div
                          className={cn(
                            'mb-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground',
                            isSelf && 'text-right'
                          )}
                        >
                          {m.senderName}
                        </div>
                      )}
                      <div
                        className={cn(
                          'max-w-[75%] rounded-lg px-3 py-2 text-sm',
                          isSelf
                            ? 'rounded-br-sm bg-accent/20 text-foreground'
                            : 'rounded-bl-sm bg-muted'
                        )}
                      >
                        {m.text}
                      </div>
                      {time && (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">
                          {time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
          <form onSubmit={handleSend} className="border-t p-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type a message…"
                maxLength={2000}
                disabled={sending}
                className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <Button type="submit" disabled={sending || !text.trim()}>
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
