const crypto = require('crypto');
const mongoose = require('mongoose');
const ChatSession = require('../models/ChatSession');

const MAX_TURNS = 10;
const MAX_CONTENT = 2000;

function normalizeSessionId(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(trimmed)) return null;
  return trimmed;
}

function newSessionId() {
  return crypto.randomUUID();
}

function clip(text) {
  return String(text || '').slice(0, MAX_CONTENT);
}

function publicSources(sources) {
  return (sources || []).slice(0, 4).map((source) => ({
    title: String(source.title || '').slice(0, 160),
    url: String(source.url || '').slice(0, 200),
    source: String(source.source || '').slice(0, 40),
    score: Number(source.score) || 0,
  }));
}

function appendTurns(history, userContent, assistantContent, sources) {
  const userTurn = { role: 'user', content: clip(userContent), createdAt: new Date() };
  const assistantTurn = {
    role: 'assistant',
    content: clip(assistantContent),
    sources: publicSources(sources),
    createdAt: new Date(),
  };
  return [...(history || []), userTurn, assistantTurn].slice(-MAX_TURNS);
}

function sameId(left, right) {
  if (!left || !right) return false;
  return String(left) === String(right);
}

async function loadSession(sessionId, userId) {
  if (mongoose.connection.readyState !== 1) return null;
  const session = await ChatSession.findOne({ sessionId }).lean();
  if (!session) return null;
  if (session.user && !sameId(session.user, userId)) return 'forbidden';
  return session;
}

async function resolveSession(sessionId, userId) {
  const safeId = normalizeSessionId(sessionId);
  if (!safeId) return { sessionId: newSessionId(), history: [] };
  const found = await loadSession(safeId, userId);
  if (found === 'forbidden') return { sessionId: newSessionId(), history: [] };
  const history = (found?.turns || [])
    .filter((turn) => turn && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string')
    .slice(-MAX_TURNS);
  return { sessionId: safeId, history };
}

async function saveTurn({ sessionId, userId, history, userContent, assistantContent, sources }) {
  const turns = appendTurns(history, userContent, assistantContent, sources);
  if (mongoose.connection.readyState !== 1) return turns;
  const update = { sessionId, turns };
  if (userId) update.user = userId;
  await ChatSession.updateOne({ sessionId }, { $set: update }, { upsert: true });
  return turns;
}

async function readSessionForClient({ sessionId, userId }) {
  const safeId = normalizeSessionId(sessionId);
  if (!safeId) {
    return { status: 400, body: { success: false, message: 'A valid session id is required' } };
  }
  const found = await loadSession(safeId, userId);
  const turns = found && found !== 'forbidden' ? found.turns || [] : [];
  const messages = turns
    .filter((turn) => turn && (turn.role === 'user' || turn.role === 'assistant'))
    .slice(-MAX_TURNS)
    .map((turn) => ({
      role: turn.role,
      content: turn.content,
      ...(turn.sources?.length ? { sources: publicSources(turn.sources) } : {}),
    }));
  return { status: 200, body: { success: true, sessionId: safeId, messages } };
}

module.exports = {
  MAX_TURNS,
  normalizeSessionId,
  newSessionId,
  appendTurns,
  resolveSession,
  saveTurn,
  readSessionForClient,
};
