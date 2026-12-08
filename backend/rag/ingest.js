const mongoose = require('mongoose');
const Product = require('../models/Product');
const Boutique = require('../models/Boutique');
const Store = require('../models/Store');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const { platformChunks } = require('./platformKnowledge');
const {
  buildProductChunk,
  buildBoutiqueChunk,
  buildStoreChunk,
  defaultStoreChunks,
} = require('./chunks');
const { embedTexts } = require('./embeddings');
const { invalidateChunkCache } = require('./knowledgeStore');

function boutiqueIsPublic(boutique) {
  return Boolean(boutique) && boutique.isApproved !== false && boutique.isActive !== false;
}

function assembleChunks({ products = [], boutiques = [], stores = [] } = {}) {
  const chunks = [...platformChunks()];

  for (const product of products) {
    const boutique = product.boutique && typeof product.boutique === 'object' ? product.boutique : null;
    if (boutique && !boutiqueIsPublic(boutique)) continue;
    const chunk = buildProductChunk(product, boutique?.name);
    if (chunk) chunks.push(chunk);
  }

  for (const boutique of boutiques) {
    const chunk = buildBoutiqueChunk(boutique);
    if (chunk) chunks.push(chunk);
  }

  const storeChunks = stores.length
    ? stores.map((store) => buildStoreChunk(store)).filter(Boolean)
    : defaultStoreChunks();
  chunks.push(...storeChunks);
  return chunks;
}

async function attachEmbeddings(chunks) {
  try {
    const embedded = await embedTexts(chunks.map((chunk) => `${chunk.title}\n${chunk.text}`));
    if (!embedded?.vectors) {
      return { chunks, model: '', withEmbeddings: 0 };
    }
    const next = chunks.map((chunk, index) => {
      const vector = embedded.vectors[index];
      if (!vector) return chunk;
      return { ...chunk, embedding: vector, embeddingModel: embedded.model };
    });
    const withEmbeddings = next.filter((chunk) => Array.isArray(chunk.embedding) && chunk.embedding.length > 0).length;
    return { chunks: next, model: embedded.model, withEmbeddings };
  } catch (error) {
    console.warn('[RAG] Embedding skipped:', error.message);
    return { chunks, model: '', withEmbeddings: 0 };
  }
}

async function bulkUpsert(chunks) {
  if (!chunks.length || mongoose.connection.readyState !== 1) return;
  const ops = chunks.map((chunk) => {
    const set = {
      key: chunk.key,
      source: chunk.source,
      title: chunk.title,
      text: chunk.text,
      url: chunk.url || '',
    };
    if (Array.isArray(chunk.embedding) && chunk.embedding.length > 0) {
      set.embedding = chunk.embedding;
      set.embeddingModel = chunk.embeddingModel || '';
      return {
        updateOne: {
          filter: { key: chunk.key },
          update: { $set: set },
          upsert: true,
        },
      };
    }
    return {
      updateOne: {
        filter: { key: chunk.key },
        update: { $set: set, $unset: { embedding: '', embeddingModel: '' } },
        upsert: true,
      },
    };
  });

  const batchSize = 100;
  for (let offset = 0; offset < ops.length; offset += batchSize) {
    await KnowledgeChunk.bulkWrite(ops.slice(offset, offset + batchSize), { ordered: false });
  }
}

let ingesting = null;

async function ingestKnowledgeBase() {
  if (ingesting) return ingesting;
  ingesting = rebuildIndex().finally(() => {
    ingesting = null;
  });
  return ingesting;
}

async function rebuildIndex() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB is not connected');
  }

  const [products, boutiques, stores] = await Promise.all([
    Product.find({ status: 'approved', isActive: true })
      .select('name description category subCategory price discountPrice sizes colors material tags stock tryOnEnabled status isActive boutique')
      .populate('boutique', 'name isApproved isActive')
      .lean(),
    Boutique.find({ isApproved: true, isActive: true })
      .select('name description category address.city address.province isApproved isActive reputationScore')
      .lean(),
    Store.find({ isActive: true })
      .select('name city address phone hours isActive')
      .lean(),
  ]);

  const assembled = assembleChunks({ products, boutiques, stores });
  const { chunks, model, withEmbeddings } = await attachEmbeddings(assembled);
  await bulkUpsert(chunks);
  const keys = chunks.map((chunk) => chunk.key);
  await KnowledgeChunk.deleteMany({ key: { $nin: keys } });
  invalidateChunkCache();

  return {
    chunks: chunks.length,
    withEmbeddings,
    embeddingModel: model || null,
    products: chunks.filter((chunk) => chunk.source === 'product').length,
    boutiques: chunks.filter((chunk) => chunk.source === 'boutique').length,
    stores: chunks.filter((chunk) => chunk.source === 'store').length,
  };
}

function scheduleEmbed(key, text) {
  setImmediate(() => {
    embedTexts([text])
      .then(async (result) => {
        if (!result?.vectors?.[0] || mongoose.connection.readyState !== 1) return;
        await KnowledgeChunk.updateOne(
          { key },
          { $set: { embedding: result.vectors[0], embeddingModel: result.model } }
        );
        invalidateChunkCache();
      })
      .catch((error) => console.warn('[RAG] Chunk embed failed:', error.message));
  });
}

async function upsertPlainChunk(chunk) {
  if (!chunk || mongoose.connection.readyState !== 1) return;
  await KnowledgeChunk.updateOne(
    { key: chunk.key },
    {
      $set: {
        key: chunk.key,
        source: chunk.source,
        title: chunk.title,
        text: chunk.text,
        url: chunk.url || '',
      },
      $unset: { embedding: '', embeddingModel: '' },
    },
    { upsert: true }
  );
  invalidateChunkCache();
  scheduleEmbed(chunk.key, `${chunk.title}\n${chunk.text}`);
}

async function removeChunk(key) {
  if (!key || mongoose.connection.readyState !== 1) return;
  await KnowledgeChunk.deleteOne({ key });
  invalidateChunkCache();
}

async function syncProductRecord(product) {
  if (!product || !product._id || mongoose.connection.readyState !== 1) return;
  const plain = typeof product.toObject === 'function' ? product.toObject() : product;
  const boutiqueId = plain.boutique?._id || plain.boutique;
  let boutique = plain.boutique && plain.boutique.name ? plain.boutique : null;
  if (!boutique && boutiqueId) {
    boutique = await Boutique.findById(boutiqueId).select('name isApproved isActive').lean();
  }
  if (boutiqueId && !boutique) {
    await removeChunk(`product:${plain._id}`);
    return;
  }
  const indexable = plain.status === 'approved'
    && plain.isActive !== false
    && (!boutique || boutiqueIsPublic(boutique));
  if (!indexable) {
    await removeChunk(`product:${plain._id}`);
    return;
  }
  const chunk = buildProductChunk(plain, boutique?.name);
  if (!chunk) {
    await removeChunk(`product:${plain._id}`);
    return;
  }
  await upsertPlainChunk(chunk);
}

async function syncBoutiqueRecord(boutique) {
  if (!boutique || !boutique._id || mongoose.connection.readyState !== 1) return;
  const plain = typeof boutique.toObject === 'function' ? boutique.toObject() : boutique;
  const productIds = await Product.find({ boutique: plain._id }).select('_id').lean();
  const productKeys = productIds.map((product) => `product:${product._id}`);

  if (plain.isApproved !== true || plain.isActive === false) {
    await removeChunk(`boutique:${plain._id}`);
    if (productKeys.length) await KnowledgeChunk.deleteMany({ key: { $in: productKeys } });
    invalidateChunkCache();
    return;
  }

  const chunk = buildBoutiqueChunk(plain);
  if (chunk) await upsertPlainChunk(chunk);

  const products = await Product.find({ boutique: plain._id, status: 'approved', isActive: true })
    .select('name description category subCategory price discountPrice sizes colors material tags stock tryOnEnabled status isActive')
    .lean();
  const activeKeys = new Set();
  for (const product of products) {
    const productChunk = buildProductChunk(product, plain.name);
    if (!productChunk) continue;
    activeKeys.add(productChunk.key);
    await upsertPlainChunk(productChunk);
  }
  const stale = productKeys.filter((key) => !activeKeys.has(key));
  if (stale.length) {
    await KnowledgeChunk.deleteMany({ key: { $in: stale } });
    invalidateChunkCache();
  }
}

function scheduleAutoIngest() {
  if (process.env.NODE_ENV === 'test') return;
  if (process.env.RAG_AUTO_INGEST === 'false') return;

  const run = () => {
    ingestKnowledgeBase()
      .then((summary) => {
        console.log(`[RAG] Indexed ${summary.chunks} chunks (${summary.withEmbeddings} embedded)`);
      })
      .catch((error) => console.warn('[RAG] Ingest failed:', error.message));
  };

  if (mongoose.connection.readyState === 1) run();
  else mongoose.connection.once('open', run);
}

module.exports = {
  assembleChunks,
  ingestKnowledgeBase,
  syncProductRecord,
  syncBoutiqueRecord,
  removeChunk,
  scheduleAutoIngest,
};
