/**
 * AIAssistantPage.tsx
 * Interactive local AI Assistant prototype.
 * Receives conversation history, prompt suggestions, and the async reply
 * handler from App.tsx (backed by serviceFactory -> active data source).
 * Zero direct imports of mockData.ts or demoService.ts.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, RotateCcw, ArrowRight } from 'lucide-react';
import { EmptyState } from '../components/AsyncState';
import type { AssistantReply, ChatMessage, NavSection } from '../types';

interface AIAssistantPageProps {
  messages: ChatMessage[];
  promptSuggestions: string[];
  onResetChat: () => void;
  onAddMessage: (message: ChatMessage) => void;
  onAskAssistant: (prompt: string) => Promise<AssistantReply>;
  onNavigate: (section: NavSection) => void;
}

function currentTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const AIAssistantPage: React.FC<AIAssistantPageProps> = ({
  messages,
  promptSuggestions,
  onResetChat,
  onAddMessage,
  onAskAssistant,
  onNavigate,
}) => {
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const activeRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activeRequestIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking]);

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isThinking) return;

    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}-${requestId}`,
      sender: 'user',
      text: trimmed,
      timestamp: currentTimeLabel(),
    };
    onAddMessage(userMessage);
    setInput('');
    setIsThinking(true);

    try {
      const reply = await onAskAssistant(trimmed);
      if (activeRequestIdRef.current !== requestId) return;

      const botMessage: ChatMessage = {
        id: `bot-${Date.now()}-${requestId}`,
        sender: 'assistant',
        text: reply.text,
        timestamp: currentTimeLabel(),
        suggestedSection: reply.suggestedSection,
      };
      onAddMessage(botMessage);
    } catch (err) {
      if (activeRequestIdRef.current !== requestId) return;

      const errorDetail = err instanceof Error ? err.message : 'Unexpected error.';
      onAddMessage({
        id: `bot-err-${Date.now()}-${requestId}`,
        sender: 'assistant',
        text: `Unable to generate a response right now (${errorDetail}). Please try again.`,
        timestamp: currentTimeLabel(),
      });
    } finally {
      if (isMountedRef.current && activeRequestIdRef.current === requestId) {
        setIsThinking(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  const handleReset = () => {
    activeRequestIdRef.current += 1;
    setIsThinking(false);
    onResetChat();
  };

  return (
    <div className="assistant-shell">
      <div className="card chat-card">
        <div className="chat-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              className="kpi-icon"
              style={{ background: 'var(--accent-ai-soft)', color: 'var(--accent-ai)' }}
            >
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="card-title">TaskPilot Copilot</h2>
              <p className="card-subtitle">Local rule-based demo simulation · Zero paid APIs</p>
            </div>
          </div>

          <button type="button" className="btn btn-ghost btn-sm" onClick={handleReset}>
            <RotateCcw size={14} /> Reset Chat
          </button>
        </div>

        <div className="chat-messages">
          {messages.length === 0 ? (
            <EmptyState
              compact
              title="No messages yet"
              description="Ask a question below or pick a quick prompt to analyze the active workspace."
            />
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                  gap: '6px',
                }}
              >
                <div
                  className={`chat-bubble ${
                    msg.sender === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'
                  }`}
                >
                  {msg.text}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>
                    {msg.sender === 'user' ? 'You' : 'TaskPilot AI (Demo)'} · {msg.timestamp}
                  </span>
                  {msg.suggestedSection && msg.id !== 'msg-welcome' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ height: '24px', padding: '0 8px', color: 'var(--accent-primary)' }}
                      onClick={() => onNavigate(msg.suggestedSection!)}
                    >
                      Open {msg.suggestedSection.replace('-', ' ')} <ArrowRight size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}

          {isThinking && (
            <div className="chat-bubble chat-bubble-assistant" style={{ color: 'var(--text-muted)' }}>
              Analyzing demo workspace...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form className="chat-input-bar" onSubmit={handleSubmit}>
          <input
            type="text"
            className="input"
            placeholder="Ask about sprint progress, blockers, workload, or standup notes..."
            aria-label="Ask AI Assistant"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={!input.trim() || isThinking}>
            <Send size={15} /> Send
          </button>
        </form>
      </div>

      {/* Prompt Suggestions Sidebar */}
      <aside style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: '12px' }}>
            Quick Prompts
          </h3>
          {promptSuggestions.length === 0 ? (
            <EmptyState
              compact
              title="No suggested prompts"
              description="Type your own question in the chat box to get started."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {promptSuggestions.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="btn btn-secondary"
                  style={{
                    justifyContent: 'flex-start',
                    height: 'auto',
                    padding: '10px 12px',
                    whiteSpace: 'normal',
                    textAlign: 'left',
                    fontSize: '13px',
                  }}
                  onClick={() => void sendPrompt(prompt)}
                  disabled={isThinking}
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
        </div>

        <div
          className="card"
          style={{ background: 'var(--accent-ai-soft)', borderColor: 'var(--accent-ai-border)' }}
        >
          <h3
            className="card-title"
            style={{ color: 'var(--accent-ai)', fontSize: '14px', marginBottom: '6px' }}
          >
            Privacy & Cost Note
          </h3>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            This prototype runs 100% inside your browser. No prompts leave your computer, and no
            external LLM keys or paid services are used.
          </p>
        </div>
      </aside>
    </div>
  );
};
