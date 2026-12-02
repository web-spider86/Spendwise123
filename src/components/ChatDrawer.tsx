import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ChatMessage } from '../types';
import { apiFetch } from '../utils/api';

const QUICK_PROMPTS = [
  'Where can I save 15% this month?',
  'Analyze my top spending leaks',
  'How fast can I hit my savings goal?',
  'Give me a budget plan for next month',
];

export const ChatPanelContent: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { user, pushToast } = useApp();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ messages: ChatMessage[] }>('/api/chat');
        if (active) setMessages(res.messages);
      } catch {
        // ignore
      } finally {
        if (active) setLoadingHistory(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    setErrorMsg('');
    if (!textOverride) setInput('');
    setSending(true);

    const optimisticUser: ChatMessage = {
      id: Date.now(),
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await apiFetch<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>('/api/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send message';
      setErrorMsg(msg);
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      pushToast(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  const clearChat = async () => {
    try {
      await apiFetch('/api/chat', { method: 'DELETE' });
      setMessages([]);
      setErrorMsg('');
      pushToast('Conversation cleared', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not clear chat', 'error');
    }
  };

  return (
    <div className={`flex flex-col ${compact ? 'h-full' : 'h-[calc(100vh-11rem)] min-h-[480px]'}`}>
      <div className="flex items-center justify-between px-4 py-3 border-b sw-border">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl sw-btn-primary flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold truncate">SpendWise Financial Advisor</div>
            <div className="text-xs sw-muted truncate">
              Discusses your live {user?.currency} expenses, leaks & goals
            </div>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={clearChat}
            title="Clear chat"
            className="p-2 rounded-lg sw-surface-alt sw-muted hover:text-rose-500 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loadingHistory ? (
          <div className="text-sm sw-muted">Loading conversation...</div>
        ) : messages.length === 0 ? (
          <div className="space-y-4 py-4">
            <div className="rounded-2xl sw-surface-alt p-4 text-sm leading-relaxed">
              Hi {user?.name?.split(' ')[0] || 'there'}! I have your current month spending, category budgets,
              detected leaks, and savings goals in context ({user?.currency}). Ask me anything about cutting costs,
              planning budgets in Pakistan or abroad, or reaching a goal sooner.
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => sendMessage(p)}
                  className="text-xs font-medium px-3 py-2 rounded-xl border sw-border sw-card hover:opacity-80 transition text-left cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'sw-btn-primary rounded-br-sm'
                    : 'sw-surface-alt border sw-border rounded-bl-sm'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl sw-surface-alt border sw-border px-4 py-2.5 text-sm sw-muted">
              Reviewing your numbers...
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
            {errorMsg}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="p-3 border-t sw-border flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your spending, budgets, or savings..."
          className="flex-1 rounded-xl border sw-border sw-surface-alt px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/40"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send message"
          className="w-10 h-10 rounded-xl sw-btn-primary flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};

export const ChatDrawer: React.FC = () => {
  const { isChatOpen, closeChat } = useApp();
  if (!isChatOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs">
      <div className="w-full max-w-md h-full sw-card border-l sw-border shadow-2xl flex flex-col">
        <div className="flex items-center justify-end px-3 pt-3">
          <button
            type="button"
            onClick={closeChat}
            aria-label="Close Advisor"
            className="w-9 h-9 rounded-xl sw-surface-alt flex items-center justify-center hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <ChatPanelContent compact />
        </div>
      </div>
    </div>
  );
};
