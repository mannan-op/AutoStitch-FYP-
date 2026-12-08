const {
  tokenize,
  clamp01,
  cosineSimilarity,
  buildIdf,
  lexicalScore,
} = require('./text');

function minConfidence() {
  const parsed = Number(process.env.RAG_MIN_CONFIDENCE);
  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) return parsed;
  return 0.6;
}

function unpackQueryEmbedding(queryEmbedding) {
  if (!queryEmbedding) return { model: '', vector: null };
  if (Array.isArray(queryEmbedding)) return { model: '', vector: queryEmbedding };
  if (Array.isArray(queryEmbedding.vector)) {
    return { model: queryEmbedding.model || '', vector: queryEmbedding.vector };
  }
  return { model: '', vector: null };
}

function buildRetrievalQuery(message, history) {
  const prior = (history || [])
    .filter((turn) => turn && turn.role === 'user' && typeof turn.content === 'string')
    .slice(-2)
    .map((turn) => turn.content.trim())
    .filter(Boolean);
  return [...prior, String(message || '').trim()].join('\n').slice(0, 2000);
}

function rankChunks(query, chunks, options = {}) {
  const list = (chunks || []).filter((chunk) => chunk && chunk.key && chunk.text);
  const { model, vector } = unpackQueryEmbedding(options.queryEmbedding);
  const tokenized = list.map((chunk) => tokenize(`${chunk.title || ''} ${chunk.text}`));
  const docCount = tokenized.length || 1;
  const avgdl = tokenized.reduce((sum, tokens) => sum + tokens.length, 0) / docCount || 1;
  const idf = buildIdf(tokenized);
  const queryTokens = [...new Set(tokenize(query))];
  const mode = vector && vector.length ? 'hybrid' : 'keyword';

  const results = list.map((chunk, index) => {
    const lexical = lexicalScore(queryTokens, tokenized[index], idf, avgdl);
    let semantic = null;
    const modelMismatch = Boolean(model && chunk.embeddingModel && chunk.embeddingModel !== model);
    if (
      vector
      && !modelMismatch
      && Array.isArray(chunk.embedding)
      && chunk.embedding.length === vector.length
    ) {
      semantic = cosineSimilarity(vector, chunk.embedding);
    }
    // MiniLM cosine for a short question is often 0.4–0.7 even when the passage
    // is right, which would drag a strong keyword hit under 0.6 if the two
    // scores were averaged. Confidence is the stronger of the two signals.
    const semanticScore = semantic == null ? null : clamp01(semantic);
    const score = semanticScore == null
      ? lexical.normalized
      : Math.max(semanticScore, lexical.normalized);
    return {
      ...chunk,
      score,
      lexical: lexical.normalized,
      lexicalRaw: lexical.raw,
      semantic,
    };
  });

  results.sort((a, b) => b.score - a.score || b.lexicalRaw - a.lexicalRaw || String(a.title).localeCompare(String(b.title)));
  return { mode, results };
}

module.exports = {
  minConfidence,
  buildRetrievalQuery,
  rankChunks,
};
