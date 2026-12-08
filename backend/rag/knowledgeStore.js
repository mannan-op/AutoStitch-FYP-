const mongoose = require('mongoose');
const Product = require('../models/Product');
const Boutique = require('../models/Boutique');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const { platformChunks } = require('./platformKnowledge');
const { buildProductChunk, buildBoutiqueChunk, defaultStoreChunks } = require('./chunks');
const { escapeRegex, keywordNeedles } = require('./text');

const CACHE_TTL_MS = 60 * 1000;
let cache = { expires: 0, chunks: null };

function invalidateChunkCache() {
  cache = { expires: 0, chunks: null };
}

async function readStoredChunks() {
  const now = Date.now();
  if (cache.chunks && cache.expires > now) return cache.chunks;
  if (mongoose.connection.readyState !== 1) return [];
  const chunks = await KnowledgeChunk.find({})
    .select('key source title text url embedding embeddingModel')
    .lean();
  cache = { expires: now + CACHE_TTL_MS, chunks };
  return chunks;
}

async function liveCatalogueChunks(query) {
  if (mongoose.connection.readyState !== 1) return [];
  const needles = keywordNeedles(query);
  if (!needles.length) return [];

  const pattern = needles.map(escapeRegex).join('|');
  const regex = new RegExp(pattern, 'i');
  const [products, boutiques] = await Promise.all([
    Product.find({
      status: 'approved',
      isActive: true,
      $or: [
        { name: regex },
        { description: regex },
        { category: regex },
        { material: regex },
        { tags: regex },
      ],
    })
      .limit(6)
      .select('name description category subCategory price discountPrice sizes colors material tags stock tryOnEnabled status isActive')
      .populate('boutique', 'name isApproved isActive')
      .lean(),
    Boutique.find({
      isApproved: true,
      isActive: true,
      $or: [
        { name: regex },
        { description: regex },
        { category: regex },
        { 'address.city': regex },
      ],
    })
      .limit(4)
      .select('name description category address.city address.province isApproved isActive reputationScore')
      .lean(),
  ]);

  const chunks = [];
  for (const product of products) {
    const boutique = product.boutique && typeof product.boutique === 'object' ? product.boutique : null;
    if (boutique && (boutique.isApproved === false || boutique.isActive === false)) continue;
    const chunk = buildProductChunk(product, boutique?.name);
    if (chunk) chunks.push(chunk);
  }
  for (const boutique of boutiques) {
    const chunk = buildBoutiqueChunk(boutique);
    if (chunk) chunks.push(chunk);
  }
  return chunks;
}

async function loadKnowledgeChunks(query) {
  let stored = [];
  try {
    stored = await readStoredChunks();
  } catch (error) {
    console.warn('[RAG] Knowledge index read failed:', error.message);
  }

  const byKey = new Map();
  let hasProduct = false;
  let hasStore = false;
  for (const chunk of stored) {
    if (!chunk?.key) continue;
    byKey.set(chunk.key, chunk);
    if (chunk.source === 'product') hasProduct = true;
    if (chunk.source === 'store') hasStore = true;
  }
  for (const chunk of platformChunks()) {
    if (!byKey.has(chunk.key)) byKey.set(chunk.key, chunk);
  }
  if (!hasStore) {
    for (const chunk of defaultStoreChunks()) byKey.set(chunk.key, chunk);
  }
  if (!hasProduct) {
    try {
      for (const chunk of await liveCatalogueChunks(query)) {
        if (!byKey.has(chunk.key)) byKey.set(chunk.key, chunk);
      }
    } catch (error) {
      console.warn('[RAG] Live catalogue lookup failed:', error.message);
    }
  }
  return [...byKey.values()];
}

module.exports = {
  invalidateChunkCache,
  loadKnowledgeChunks,
};
