const path = require('path');
const { vectorsFromFeatureOutput } = require('./vectorShape');

/**
 * The transformers package is imported only when an embedding is requested,
 * so tests and keyword-only mode do not load the model runtime.
 */
let pipelinePromise = null;

function modelId() {
  // Xenova publishes a single quantized ONNX file (~23MB). The newer
  // onnx-community package has no model_quantized.onnx, so dtype q8 404s there.
  return process.env.RAG_LOCAL_MODEL || 'Xenova/all-MiniLM-L6-v2';
}

async function getPipeline() {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const transformers = await import('@huggingface/transformers');
      const pipeline = transformers.pipeline;
      const env = transformers.env;
      if (!pipeline) throw new Error('Transformers pipeline export is missing');
      if (env) {
        env.cacheDir = process.env.RAG_MODEL_CACHE
          || path.join(__dirname, '..', '.cache', 'rag-models');
        env.allowLocalModels = true;
        if ('useBrowserCache' in env) env.useBrowserCache = false;
      }
      return pipeline('feature-extraction', modelId(), { dtype: 'q8' });
    })().catch((error) => {
      pipelinePromise = null;
      throw error;
    });
  }
  return pipelinePromise;
}

async function embedLocally(texts) {
  const extractor = await getPipeline();
  const vectors = [];
  const batchSize = 8;
  for (let offset = 0; offset < texts.length; offset += batchSize) {
    const batch = texts.slice(offset, offset + batchSize).map((text) => String(text || '').slice(0, 2000));
    try {
      const output = await extractor(batch, { pooling: 'mean', normalize: true });
      const parsed = vectorsFromFeatureOutput(output, batch.length);
      if (!parsed) throw new Error('Local embedding model returned an unexpected shape');
      vectors.push(...parsed);
    } catch (batchError) {
      if (batch.length === 1) throw batchError;
      for (const text of batch) {
        const single = await extractor(text, { pooling: 'mean', normalize: true });
        const parsed = vectorsFromFeatureOutput(single, 1);
        if (!parsed) throw batchError;
        vectors.push(parsed[0]);
      }
    }
  }
  return { model: `local:${modelId()}`, vectors };
}

module.exports = { embedLocally };
