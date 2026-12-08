const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'to', 'for', 'in', 'on', 'at', 'is', 'it',
  'my', 'me', 'we', 'you', 'your', 'our', 'with', 'from', 'this', 'that', 'what',
  'how', 'when', 'where', 'who', 'why', 'can', 'could', 'would', 'should', 'please',
  'tell', 'about', 'does', 'do', 'did', 'have', 'has', 'i', 'am', 'im', 'want',
  'need', 'like', 'there', 'any', 'some', 'just', 'also', 'into', 'over', 'under',
  'are', 'was', 'were', 'be', 'been', 'being', 'if', 'so', 'not', 'no', 'yes',
  'hi', 'hello', 'hey',
]);

const CANONICAL = new Map([
  ['returns', 'return'],
  ['returned', 'return'],
  ['refund', 'return'],
  ['refunds', 'return'],
  ['exchange', 'return'],
  ['exchanges', 'return'],
  ['shipping', 'delivery'],
  ['shipment', 'delivery'],
  ['shipped', 'delivery'],
  ['payments', 'payment'],
  ['paid', 'payment'],
  ['installments', 'installment'],
  ['vto', 'tryon'],
  ['stores', 'store'],
  ['sizes', 'size'],
  ['sizing', 'size'],
  ['measurement', 'size'],
  ['measurements', 'size'],
  ['items', 'item'],
  ['boutiques', 'boutique'],
]);

function tokenize(text) {
  const normalized = String(text || '')
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/try[\s-]?on/g, ' tryon ')
    .replace(/cash on delivery/g, ' cod ')
    .replace(/[^a-z0-9\s]/g, ' ');

  const tokens = [];
  for (const raw of normalized.split(/\s+/)) {
    if (!raw || raw.length < 2 || raw.length > 40 || STOP_WORDS.has(raw)) continue;
    tokens.push(CANONICAL.get(raw) || raw);
  }
  return tokens;
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecB.length === 0) {
    return 0;
  }
  const len = Math.min(vecA.length, vecB.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function buildIdf(tokenLists) {
  const docCount = tokenLists.length || 1;
  const docFreq = new Map();
  for (const tokens of tokenLists) {
    for (const token of new Set(tokens)) {
      docFreq.set(token, (docFreq.get(token) || 0) + 1);
    }
  }
  const idf = new Map();
  for (const [token, freq] of docFreq) {
    idf.set(token, Math.log(1 + (docCount - freq + 0.5) / (freq + 0.5)));
  }
  return idf;
}

/**
 * Keyword score in [0, 1]. A document that contains each query term once,
 * at average length, scores about 1. `raw` keeps the unnormalized BM25 value
 * so ties (very short queries) still prefer the passage that repeats the term.
 */
function lexicalScore(queryTokens, docTokens, idf, avgdl) {
  if (!queryTokens.length || !docTokens.length) return { normalized: 0, raw: 0 };

  const k1 = 1.2;
  const b = 0.75;
  const tf = new Map();
  for (const token of docTokens) tf.set(token, (tf.get(token) || 0) + 1);

  const dl = docTokens.length;
  const knownWeights = [...idf.values()];
  const weightCap = knownWeights.length ? Math.max(...knownWeights) : 1;
  let raw = 0;
  let reference = 0;
  for (const token of queryTokens) {
    const weight = Math.min(idf.get(token) ?? weightCap, weightCap);
    reference += weight;
    const freq = tf.get(token) || 0;
    if (!freq || weight <= 0) continue;
    const denom = freq + k1 * (1 - b + b * (dl / avgdl));
    raw += weight * (freq * (k1 + 1)) / denom;
  }
  if (reference <= 0) return { normalized: 0, raw: 0 };
  return { normalized: clamp01(raw / reference), raw };
}

function escapeRegex(text) {
  return String(text).replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

function keywordNeedles(text) {
  const raw = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && word.length <= 40 && !STOP_WORDS.has(word));
  return [...new Set(raw)].slice(0, 8);
}

module.exports = {
  STOP_WORDS,
  tokenize,
  clamp01,
  cosineSimilarity,
  buildIdf,
  lexicalScore,
  escapeRegex,
  keywordNeedles,
};
