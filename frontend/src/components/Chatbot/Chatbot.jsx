import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { MessageSquare, X, Send, Minus, Sparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import API_URL from '../../config/api';
import './Chatbot.css';

const SESSION_KEY = 'stitchie.sessionId';

function readSessionId() {
  try {
    return localStorage.getItem(SESSION_KEY) || '';
  } catch {
    return '';
  }
}

function storeSessionId(id) {
  if (!id) return;
  try {
    localStorage.setItem(SESSION_KEY, id);
  } catch {
    // Ignore private-mode and quota errors. The reply still renders.
  }
}

function ensureSessionId() {
  const existing = readSessionId();
  if (existing) return existing;
  const created = globalThis.crypto?.randomUUID
    ? crypto.randomUUID()
    : `s-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  storeSessionId(created);
  return created;
}

function isSafeInternalPath(url) {
  return typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') && !url.includes('\\');
}

export default function Chatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState([
    { role: 'assistant', content: "Hello! I'm Stitchie, your fashion assistant. How can I help you today?" }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef(null);
  const startedRef = useRef(false);

  useEffect(() => {
    const existing = readSessionId();
    if (!existing) return undefined;
    let cancelled = false;
    axios.get(`${API_URL}/api/chatbot/session/${encodeURIComponent(existing)}`)
      .then(({ data }) => {
        if (cancelled || startedRef.current) return;
        if (data?.success && Array.isArray(data.messages) && data.messages.length > 0) {
          setMessages(data.messages);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isLoading) return;

    startedRef.current = true;
    const userMsg = { role: 'user', content: text };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const { data } = await axios.post(`${API_URL}/api/chatbot`, {
        message: text,
        sessionId: ensureSessionId(),
      });
      if (data.success && data.reply) {
        if (data.sessionId) storeSessionId(data.sessionId);
        setMessages(prev => [...prev, {
          role: 'assistant',
          content: data.reply,
          sources: Array.isArray(data.sources) ? data.sources : [],
        }]);
      } else {
        throw new Error(data.message || 'Failed to get reply');
      }
    } catch (error) {
      const serverMessage = error.response?.data?.message;
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: serverMessage || "Sorry, I'm having a bit of trouble connecting. Please try again later.",
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) {
    return (
      <motion.button
        drag
        dragConstraints={{ left: -window.innerWidth + 80, right: 0, top: -window.innerHeight + 80, bottom: 0 }}
        dragElastic={0.1}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9, cursor: 'grabbing' }}
        className="chatbot-toggle"
        onClick={() => setIsOpen(true)}
        style={{ cursor: 'grab', touchAction: 'none' }}
      >
        <MessageSquare size={24} />
        <span className="toggle-badge">AI</span>
      </motion.button>
    );
  }

  return (
    <div className={`chatbot-window ${isMinimized ? 'minimized' : ''}`}>
      <header className="chatbot-header">
        <div className="header-info">
          <div className="bot-avatar">
            <Sparkles size={18} fill="currentColor" />
          </div>
          <div>
            <h3>Stitchie</h3>
            <p>AI Couture Assistant</p>
          </div>
        </div>
        <div className="header-actions">
          <button onClick={() => setIsMinimized(!isMinimized)}><Minus size={18} /></button>
          <button onClick={() => setIsOpen(false)}><X size={18} /></button>
        </div>
      </header>

      {!isMinimized && (
        <>
          <div className="chatbot-messages" ref={scrollRef}>
            {messages.map((msg, i) => {
              const sources = (msg.sources || []).filter((source) => isSafeInternalPath(source.url)).slice(0, 4);
              return (
                <div key={i} className={`chat-bubble ${msg.role}`}>
                  <div className="bubble-stack">
                    <div className="bubble-content">
                      {msg.content}
                    </div>
                    {msg.role === 'assistant' && sources.length > 0 && (
                      <div className="chat-sources">
                        <span className="chat-sources-label">Sources</span>
                        <ul>
                          {sources.map((source) => (
                            <li key={`${source.url}-${source.title}`}>
                              <Link to={source.url}>{source.title}</Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {isLoading && (
              <div className="chat-bubble assistant">
                <div className="bubble-content typing">
                  <span></span><span></span><span></span>
                </div>
              </div>
            )}
          </div>

          <form className="chatbot-input" onSubmit={handleSend}>
            <input
              type="text"
              placeholder="Ask me anything..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading}
            />
            <button type="submit" disabled={!input.trim() || isLoading}>
              <Send size={18} />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
