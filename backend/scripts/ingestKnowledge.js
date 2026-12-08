const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const connectDB = require('../config/db');
const { ingestKnowledgeBase } = require('../rag/ingest');

async function main() {
  await connectDB();
  const summary = await ingestKnowledgeBase();
  console.log(JSON.stringify(summary, null, 2));
  process.exit(0);
}

main().catch((error) => {
  console.error('[RAG] Ingest failed:', error.message);
  process.exit(1);
});
