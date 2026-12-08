const { platformChunks } = require('./platformKnowledge');
const { loadKnowledgeChunks } = require('./knowledgeStore');
const { embedQuery } = require('./embeddings');
const { generateWithGroq } = require('./groq');
const { rankChunks, buildRetrievalQuery, minConfidence } = require('./retrieve');
const { resolveSession, saveTurn, readSessionForClient, normalizeSessionId, newSessionId } = require('./sessions');
const {
  isGreeting,
  isOutOfDomain,
  OUT_OF_DOMAIN_RESPONSE,
  GREETING_RESPONSE,
} = require('./guard');
const {
  buildSystemPrompt,
  extractiveReply,
  enforceGrounding,
  toSource,
} = require('./answer');
const { LOW_CONFIDENCE_FALLBACK, CONTACT_SOURCE } = require('./constants');

function createDefaultDeps() {
  return {
    loadHistory: async (sessionId, userId) => {
      const resolved = await resolveSession(sessionId, userId);
      return resolved;
    },
    saveTurn,
    loadChunks: loadKnowledgeChunks,
    embedQuery,
    generate: async ({ message, history, chunks, systemPrompt }) => generateWithGroq({
      message,
      history,
      systemPrompt: systemPrompt || buildSystemPrompt(chunks),
    }),
  };
}

function roundScore(score) {
  return Number(Number(score || 0).toFixed(3));
}

async function handleChat({ message, sessionId, userId = null, deps = {} } = {}) {
  const resolvedDeps = { ...createDefaultDeps(), ...deps };
  const trimmed = typeof message === 'string' ? message.trim() : '';
  if (!trimmed) {
    return { status: 400, body: { success: false, message: 'Message is required' } };
  }
  if (trimmed.length > 2000) {
    return { status: 400, body: { success: false, message: 'Message must be 2000 characters or fewer' } };
  }

  let loaded;
  try {
    loaded = await resolvedDeps.loadHistory(sessionId, userId);
  } catch (error) {
    console.warn('[RAG] History load failed:', error.message);
    loaded = null;
  }
  const returnedId = Array.isArray(loaded) ? null : loaded?.sessionId;
  const activeSessionId = normalizeSessionId(returnedId)
    || normalizeSessionId(sessionId)
    || newSessionId();
  const history = Array.isArray(loaded)
    ? loaded
    : (Array.isArray(loaded?.history) ? loaded.history : []);

  let reply = '';
  let sources = [];
  let confidence = 0;
  let retrieval = 'none';

  if (isOutOfDomain(trimmed)) {
    reply = OUT_OF_DOMAIN_RESPONSE;
  } else if (isGreeting(trimmed)) {
    reply = GREETING_RESPONSE;
    confidence = 1;
  } else {
    const retrievalText = buildRetrievalQuery(trimmed, history);
    let chunks = [];
    try {
      chunks = await resolvedDeps.loadChunks(retrievalText);
    } catch (error) {
      console.warn('[RAG] Retrieval corpus failed:', error.message);
      chunks = platformChunks();
    }

    let queryEmbedding = null;
    try {
      queryEmbedding = await resolvedDeps.embedQuery(retrievalText);
    } catch (error) {
      console.warn('[RAG] Query embedding failed:', error.message);
    }

    const ranked = rankChunks(retrievalText, chunks || [], { queryEmbedding });
    retrieval = ranked.mode;
    const hits = ranked.results.filter((item) => item.score >= minConfidence()).slice(0, 6);
    confidence = roundScore(hits[0]?.score ?? ranked.results[0]?.score ?? 0);

    if (!hits.length) {
      reply = LOW_CONFIDENCE_FALLBACK;
      sources = [CONTACT_SOURCE];
    } else {
      try {
        reply = await resolvedDeps.generate({
          message: trimmed,
          history,
          chunks: hits,
          systemPrompt: buildSystemPrompt(hits),
        });
      } catch (error) {
        console.warn('[RAG] Generation failed:', error.message);
        reply = null;
      }
      reply = enforceGrounding(reply, hits) || extractiveReply(hits);
      sources = reply === LOW_CONFIDENCE_FALLBACK
        ? [CONTACT_SOURCE]
        : hits.slice(0, 4).map(toSource);
    }
  }

  try {
    await resolvedDeps.saveTurn({
      sessionId: activeSessionId,
      userId,
      history,
      userContent: trimmed,
      assistantContent: reply,
      sources,
    });
  } catch (error) {
    console.warn('[RAG] Could not store conversation turn:', error.message);
  }

  return {
    status: 200,
    body: {
      success: true,
      reply,
      sources,
      sessionId: activeSessionId,
      confidence,
      retrieval,
    },
  };
}

module.exports = {
  handleChat,
  readSessionForClient,
  createDefaultDeps,
};
