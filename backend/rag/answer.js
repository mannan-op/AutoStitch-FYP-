const { LOW_CONFIDENCE_FALLBACK } = require('./constants');

const SENSITIVE_REPLY = /\b(iban|cnic|bank account|account number|payout)\b/i;

function buildSystemPrompt(chunks) {
  const blocks = chunks.map((chunk, index) => {
    const body = chunk.text.length > 900 ? `${chunk.text.slice(0, 900)}…` : chunk.text;
    return `[${index + 1}] ${chunk.title} (${chunk.url || 'no link'})\n${body}`;
  }).join('\n\n');

  return `You are Stitchie, the fashion assistant for Auto Stitch, a clothing marketplace in Pakistan.
Answer only from the retrieved context and the conversation. Quote prices in PKR exactly as written. Do not invent products, boutiques, prices, stock, or policies.
If the context does not contain the answer, reply with exactly: ${LOW_CONFIDENCE_FALLBACK}
The application shows source links separately. Do not invent URLs. Keep the reply under 120 words.

Retrieved context:
${blocks}`;
}

function extractiveReply(chunks) {
  const lines = chunks.slice(0, 4).map((chunk) => {
    const snippet = chunk.text.replace(/\s+/g, ' ').trim().slice(0, 240);
    return `• ${chunk.title}: ${snippet}`;
  });
  return `Here is what I found on Auto Stitch:\n\n${lines.join('\n')}`;
}

function enforceGrounding(reply, chunks) {
  if (!reply || typeof reply !== 'string') return null;
  const text = reply.trim();
  if (!text) return null;

  const corpus = chunks.map((chunk) => `${chunk.title}\n${chunk.text}`).join('\n');
  if (SENSITIVE_REPLY.test(text) && !SENSITIVE_REPLY.test(corpus)) return null;

  const allowed = new Set();
  for (const match of corpus.matchAll(/(?:PKR|Rs\.?)\s*([0-9][0-9,]*)/gi)) {
    allowed.add(match[1].replace(/,/g, ''));
  }
  for (const match of text.matchAll(/(?:PKR|Rs\.?)\s*([0-9][0-9,]*)/gi)) {
    const amount = match[1].replace(/,/g, '');
    if (!allowed.has(amount)) return null;
  }
  return text.slice(0, 1500);
}

function toSource(chunk) {
  return {
    title: chunk.title,
    url: chunk.url || '',
    source: chunk.source || '',
    score: Number(Number(chunk.score || 0).toFixed(3)),
  };
}

module.exports = {
  buildSystemPrompt,
  extractiveReply,
  enforceGrounding,
  toSource,
};
