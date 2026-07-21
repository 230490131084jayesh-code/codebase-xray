import React, { useState, useRef, useEffect } from 'react';
import { sendChatMessage } from '../api.js';

export default function ChatPanel({ sessionId }) {
  const [messages, setMessages] = useState([
    { role: 'assistant', content: "I've scanned the codebase. Ask me about routes, models, security findings, or how the frontend and backend connect." },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  async function handleSend() {
    const text = input.trim();
    if (!text || loading) return;

    const nextMessages = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const history = nextMessages
        .slice(1) // drop the initial assistant greeting
        .slice(-8) // keep a bounded window
        .map((m) => ({ role: m.role, content: m.content }));

      const { reply } = await sendChatMessage(sessionId, text, history.slice(0, -1));
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="chat-panel">
      <h3 className="section-title">Ask the codebase</h3>
      <div className="chat-messages" ref={scrollRef}>
        {messages.map((m, i) => (
          <div key={i} className={`chat-message ${m.role}`}>{m.content}</div>
        ))}
        {loading && <div className="chat-message assistant">Thinking…</div>}
      </div>
      {error && <div className="upload-error" style={{ marginBottom: 8 }}>{error}</div>}
      <div className="chat-input-row">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="e.g. Which routes have no auth middleware?"
          disabled={loading}
          aria-label="Ask a question about your codebase"
        />
        <button onClick={handleSend} disabled={loading || !input.trim()}>Send</button>
      </div>
    </div>
  );
}
