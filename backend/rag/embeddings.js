const { vectorsFromFeatureOutput } = require('./vectorShape');
const { embedLocally } = require('./localEmbedder');

const HF_MODEL = 'sentence-transformers/all-MiniLM-L6-v2';

let localDisabled = false;

function embeddingMode() {
  return String(process.env.RAG_EMBEDDINGS || 'auto').toLowerCase();
}

async function embedWithHuggingFace(texts) {
  const apiKey = process.env.HUGGINGFACE_API_KEY;
  if (!apiKey || apiKey === 'your_huggingface_api_key_here') return null;

  const endpoint = process.env.HF_EMBEDDING_URL
    || `https://router.huggingface.co/hf-inference/models/${HF_MODEL}/pipeline/feature-extraction`;

  async function request(inputs) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inputs, options: { wait_for_model: true } }),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Hugging Face embeddings HTTP ${response.status} ${detail.slice(0, 180)}`);
    }
    return response.json();
  }

  const vectors = [];
  const batchSize = 8;
  for (let offset = 0; offset < texts.length; offset += batchSize) {
    const batch = texts.slice(offset, offset + batchSize).map((text) => String(text || '').slice(0, 2000));
    let parsed = null;
    try {
      parsed = vectorsFromFeatureOutput(await request(batch.length === 1 ? batch[0] : batch), batch.length);
    } catch (error) {
      parsed = null;
      if (batch.length === 1) throw error;
    }
    if (!parsed) {
      for (const text of batch) {
        const single = vectorsFromFeatureOutput(await request(text), 1);
        if (!single) throw new Error('Hugging Face embeddings returned an unexpected shape');
        vectors.push(single[0]);
      }
    } else {
      vectors.push(...parsed);
    }
  }

  return { model: `hf:${HF_MODEL}`, vectors };
}

async function embedWithLocal(texts) {
  if (localDisabled) return null;
  try {
    return await embedLocally(texts);
  } catch (error) {
    localDisabled = true;
    console.warn('[RAG] Local embeddings unavailable:', error.message);
    return null;
  }
}

async function embedTexts(texts) {
  const clean = (texts || []).map((text) => String(text || '').slice(0, 2000));
  if (!clean.length) return null;

  const mode = embeddingMode();
  if (mode === 'off' || mode === 'keyword') return null;
  if (mode === 'huggingface') return embedWithHuggingFace(clean);
  if (mode === 'local') return embedWithLocal(clean);

  const local = await embedWithLocal(clean);
  if (local) return local;
  if (process.env.HUGGINGFACE_API_KEY) return embedWithHuggingFace(clean);
  return null;
}

async function embedQuery(text) {
  const result = await embedTexts([text]);
  if (!result?.vectors?.[0]) return null;
  return { model: result.model, vector: result.vectors[0] };
}

module.exports = {
  embedTexts,
  embedQuery,
};
