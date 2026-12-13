import React, { useState, useEffect, useRef } from 'react';
import { useLocation, Link } from 'react-router-dom';
import axios from 'axios';
import { io } from 'socket.io-client';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import { FiSend, FiMessageSquare } from 'react-icons/fi';

export default function ChatPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(location.state?.conversationId || null);
  const [activeConv, setActiveConv] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    axios.get('/api/chat/conversations')
      .then(r => {
        setConversations(r.data);
        if (!activeId && r.data.length > 0) {
          setActiveId(r.data[0]._id);
        }
      })
      .catch(() => toast.error('Failed to load conversations'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!activeId) return;
    axios.get(`/api/chat/${activeId}`)
      .then(r => setActiveConv(r.data))
      .catch(() => toast.error('Failed to load chat'));
  }, [activeId]);

  useEffect(() => {
    if (!user?._id) return;
    const socket = io();
    socket.emit('join', user._id);
    socket.on('receive_message', (payload) => {
      if (payload.conversationId === activeId) {
        setActiveConv(prev => prev ? {
          ...prev,
          messages: [...prev.messages, { ...payload.message, _id: Date.now().toString() }]
        } : prev);
      }
      axios.get('/api/chat/conversations').then(r => setConversations(r.data)).catch(() => {});
    });
    return () => socket.disconnect();
  }, [user?._id, activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.messages?.length]);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!message.trim() || !activeId) return;
    setSending(true);
    try {
      const content = message.trim();
      await axios.post(`/api/chat/${activeId}/message`, { content });
      setActiveConv(prev => prev ? {
        ...prev,
        messages: [...prev.messages, { _id: Date.now().toString(), sender: user._id, content, createdAt: new Date().toISOString() }]
      } : prev);
      setMessage('');
    } catch {
      toast.error('Failed to send message');
    } finally {
      setSending(false);
    }
  };

  if (loading) return <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}><div className="spinner-gold" /></div>;

  return (
    <div className="page-enter" style={{ maxWidth: 1050, margin: '0 auto', padding: '32px 24px' }}>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', marginBottom: 24 }}>Messages</h1>

      {conversations.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><FiMessageSquare size={48} /></div>
          <h3 style={{ fontFamily: 'var(--font-display)', marginBottom: 8 }}>No messages yet</h3>
          <p style={{ marginBottom: 20 }}>Start a conversation by clicking "Message Seller" on any book.</p>
          <Link to="/" className="btn-gold">Browse Books</Link>
        </div>
      ) : (
        <div className="row g-3" style={{ minHeight: 500 }}>
          <div className="col-md-4">
            <div className="card-dark" style={{ overflow: 'hidden', height: '100%' }}>
              {conversations.map(c => {
                const other = c.participants?.find(p => p._id !== user?._id) || c.participants?.[0];
                const isSelected = c._id === activeId;
                return (
                  <button key={c._id} onClick={() => setActiveId(c._id)}
                    style={{
                      width: '100%', textAlign: 'left', padding: '14px 16px',
                      background: isSelected ? 'rgba(232,197,71,0.1)' : 'transparent',
                      border: 'none', borderBottom: '1px solid var(--border-color)',
                      color: 'var(--text-primary)', cursor: 'pointer'
                    }}>
                    <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{other?.name || 'Reader'}</div>
                    {c.book?.title && (
                      <div style={{ color: 'var(--accent-primary)', fontSize: '0.78rem', marginTop: 2 }}>
                        📚 {c.book.title}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="col-md-8">
            <div className="card-dark" style={{ display: 'flex', flexDirection: 'column', height: 520 }}>
              {activeConv ? (
                <>
                  <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {(activeConv.participants?.find(p => p._id !== user?._id) || activeConv.participants?.[0])?.name || 'Conversation'}
                      </div>
                      {activeConv.book && (
                        <Link to={`/books/${activeConv.book._id}`} style={{ fontSize: '0.8rem', color: 'var(--accent-primary)' }}>
                          {activeConv.book.title}
                        </Link>
                      )}
                    </div>
                  </div>

                  <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {activeConv.messages?.length === 0 ? (
                      <div style={{ color: 'var(--text-muted)', textAlign: 'center', margin: 'auto' }}>
                        Say hello to start the conversation!
                      </div>
                    ) : activeConv.messages.map(m => {
                      const isMine = (m.sender?._id || m.sender) === user?._id;
                      return (
                        <div key={m._id} style={{
                          alignSelf: isMine ? 'flex-end' : 'flex-start',
                          maxWidth: '75%',
                          background: isMine ? 'var(--accent-primary)' : 'var(--bg-secondary)',
                          color: isMine ? 'var(--bg-primary)' : 'var(--text-primary)',
                          padding: '10px 14px',
                          borderRadius: 12,
                          fontSize: '0.9rem'
                        }}>
                          {m.content}
                        </div>
                      );
                    })}
                    <div ref={bottomRef} />
                  </div>

                  <form onSubmit={sendMessage} style={{ padding: 14, borderTop: '1px solid var(--border-color)', display: 'flex', gap: 10 }}>
                    <input className="form-control-dark" value={message} onChange={e => setMessage(e.target.value)}
                      placeholder="Write a message..." style={{ flex: 1 }} />
                    <button type="submit" className="btn-gold" disabled={sending || !message.trim()} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <FiSend size={15} /> Send
                    </button>
                  </form>
                </>
              ) : (
                <div style={{ margin: 'auto', color: 'var(--text-muted)' }}>Select a conversation</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
