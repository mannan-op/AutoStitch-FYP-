const OpenAI = require('openai');

const PREFERRED_CHAT_MODELS = [
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'allam-2-7b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
  'mixtral-8x7b-32768',
];

let cachedModels = null;
let lastModelFetch = 0;
const MODEL_CACHE_TTL = 60 * 60 * 1000;

async function getAvailableGroqModels(groq) {
  const now = Date.now();
  if (cachedModels && now - lastModelFetch < MODEL_CACHE_TTL) return cachedModels;
  try {
    const list = await groq.models.list();
    const available = list?.data ? list.data.map((model) => model.id) : [];
    const matched = PREFERRED_CHAT_MODELS.filter((model) => available.includes(model));
    cachedModels = matched.length > 0 ? matched : PREFERRED_CHAT_MODELS;
    lastModelFetch = now;
    return cachedModels;
  } catch (error) {
    return PREFERRED_CHAT_MODELS;
  }
}

async function generateWithGroq({ message, history, systemPrompt }) {
  if (!process.env.GROQ_API_KEY || process.env.GROQ_API_KEY === 'your_groq_api_key_here') return null;

  const groq = new OpenAI({
    apiKey: process.env.GROQ_API_KEY,
    baseURL: 'https://api.groq.com/openai/v1',
  });
  const models = await getAvailableGroqModels(groq);
  const prior = (history || [])
    .filter((turn) => turn && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string')
    .slice(-10)
    .map((turn) => ({ role: turn.role, content: turn.content.slice(0, 2000) }));

  for (const modelName of models) {
    try {
      const completion = await groq.chat.completions.create({
        model: modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          ...prior,
          { role: 'user', content: message },
        ],
        temperature: 0.3,
        max_tokens: 350,
      });
      const reply = completion?.choices?.[0]?.message?.content?.trim();
      if (reply) return reply;
    } catch (error) {
      console.warn(`[RAG] Groq model ${modelName}: ${error.message}`);
    }
  }
  return null;
}

module.exports = { generateWithGroq };
