const mongoose = require('mongoose');

const knowledgeChunkSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    source: {
      type: String,
      enum: ['product', 'boutique', 'store', 'faq', 'policy', 'size', 'platform'],
      required: true,
    },
    title: { type: String, required: true },
    text: { type: String, required: true },
    url: { type: String, default: '' },
    embedding: { type: [Number], default: undefined },
    embeddingModel: { type: String, default: '' },
  },
  { timestamps: true }
);

knowledgeChunkSchema.index({ source: 1 });

module.exports = mongoose.model('KnowledgeChunk', knowledgeChunkSchema);
