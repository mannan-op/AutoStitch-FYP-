# Stitchie RAG implementation plan

Stitchie today (`POST /api/chatbot`) validates the message, refuses some off-topic text with a regex, pulls up to six products and four boutiques with a MongoDB regex, and pastes those rows plus one hardcoded `AUTO_STITCH_KNOWLEDGE` string into a Groq prompt. There is no conversation memory and the widget only reads `reply`. Comments call this RAG. It is keyword lookup.

`backend/utils/embeddingService.js` is a 128-dimension hashed bag of words, with an optional Hugging Face CLIP call that returns 512 dimensions. Product create/update stores whichever vector comes back on `Product.embedding`, and product search only uses a stored vector when the lengths match. That helper is not a sentence embedding. The chatbot will not read `Product.embedding`.

## Goal

Answer from retrieved context: approved active products, approved active boutiques (public fields only), active stores, and platform FAQ/policy text. Match by meaning when a sentence embedding is available, and always keep a keyword score so the bot still answers if no model and no API key are available. If nothing relevant clears the confidence bar, do not invent catalogue facts.

## Design

Stay on Node, Express, and MongoDB. Do not add LangChain, pgvector, or a hosted vector database.

1. **Chunks.** One `KnowledgeChunk` document per passage: `key`, `source`, `title`, `text`, `url`, optional `embedding`, `embeddingModel`.
2. **Index.** `npm run rag:ingest` (and a startup ingest unless `RAG_AUTO_INGEST=false`) rebuilds the collection from code-defined policy passages plus live products, boutiques, and stores. Approving or rejecting a product or boutique updates that record without waiting for a full rebuild. Embeddings are filled in the background on those single-record updates so admin requests are not blocked on a model download.
3. **Retrieve.** Load the chunks (short in-memory cache). Score every chunk with BM25-style keyword overlap. If a query vector exists, and the vector length and `embeddingModel` match, confidence is the higher of cosine and the keyword score. Averaging them dropped true hits under 0.6: a local MiniLM check scored “how long do I have to return a dress” at cosine 0.63 against the returns passage and 0.14 against virtual try-on, while “what size is medium” was only cosine 0.44 against the size guide but 0.95 on keywords. Cosine runs in Node over arrays stored in MongoDB, so the same code works on local MongoDB and Atlas. No Atlas Vector Search index and no pgvector.
4. **Answer.** Top passages at or above `RAG_MIN_CONFIDENCE` (default **0.6**) go to Groq as the only factual context, with the last stored turns. If Groq is missing or fails, reply with a short extract of those passages. If nothing clears 0.6, reply with exactly `Please contact the boutique directly for assistance` and a `/contact` source link. Greetings and the existing off-topic refusal stay special cases and do not call the model with an empty catalogue.
5. **Widget.** Response still has `success` and `reply`. It also returns `sources` (`title`, `url`, `source`, `score`), `sessionId`, `confidence`, and `retrieval` (`hybrid`, `keyword`, or `none`). The widget shows source links and sends `sessionId`.

## Knowledge and contradictions

Indexed policy text is one canonical copy in `backend/rag/platformKnowledge.js`, not a dump of every JSX page.

| Topic | What the pages said | What the index says |
| --- | --- | --- |
| Returns window | FAQ, Returns, and InfoPage all say 14 days | 14 days, unworn / unwashed / unaltered / tagged, matching `Returns.jsx` |
| Alterations | The old chatbot string offered a 14-day alteration window. Returns and FAQ say altered and custom-stitched items are final sale | No alteration window. Altered, custom-stitched, personalized, and vintage jewelry items are final sale |
| Refund speed | FAQ and InfoPage said 5–7 business days. `Returns.jsx` says up to 21 | Up to 21 business days after inspection. FAQ and InfoPage are updated to that sentence |
| Defects | FAQ: report manufacturing defects within 3 days | Kept, as a separate rule from the 14-day return |
| Payments | FAQ listed Visa, Mastercard, JazzCash, EasyPaisa, and COD. The old prompt said Stripe plus a 2- or 3-stage plan. Checkout implements COD, a **dummy** card form (`dummyCard.js` never sends the card), and `stripe_installment` as **4** equal parts about every 14 days | Say that. Do not claim JazzCash, EasyPaisa, or a 2- or 3-stage plan. FAQ payment answer is updated. Footer badges still show JazzCash and EasyPaisa; confirm whether to remove them or build those wallets |
| Shipping fee | InfoPage and `orderController` agree: free over PKR 5,000, else PKR 250 | Use that. Delivery-time sentences are attributed to the shipping page |
| Stores | FAQ said Lahore, Karachi, and Islamabad. The store locator and `storeController` defaults are Faisalabad, Lahore, and Karachi | Index the store records (database when present, otherwise those defaults). FAQ cities updated. Confirm the published phone numbers; two look like placeholders |

Private boutique data is not indexed: `kyc`, `bankDetails`, `balance`, `payoutHistory`, `owner`, street, and postal code. City and province are. Descriptions are copied from the public listing; CNIC-shaped and IBAN-shaped strings in that text are redacted. The public boutique API still returns private fields; that is unchanged.

## Embeddings

`RAG_EMBEDDINGS=auto` (default):

1. Local quantized `Xenova/all-MiniLM-L6-v2` through `@huggingface/transformers` (384-d, mean pooled, normalized, about 23MB, no API key). The model downloads on first ingest into `backend/.cache/` (gitignored). Override with `RAG_LOCAL_MODEL`. The newer `onnx-community` MiniLM repo has no `model_quantized.onnx`, so this build stays on the Xenova weights that `dtype: 'q8'` can load.
2. If that cannot load and `HUGGINGFACE_API_KEY` is set, the Hugging Face feature-extraction API for `sentence-transformers/all-MiniLM-L6-v2`.
3. If neither works, keyword scores only. A keyword-only miss below 0.6 uses the safe fallback instead of inventing products.

`local`, `huggingface`, and `off` force one path. Vectors embedded with a different `embeddingModel` are not compared.

## Memory, limit, SRS substitutions

- `ChatSession` stores turns in MongoDB. The prompt and the saved transcript keep the **10 most recent messages**. The widget restores them with `GET /api/chatbot/session/:sessionId`. Sessions are dropped after 30 days without an update.
- The chatbot limiter is **30 requests per hour per user id** when a JWT is present, otherwise per IP. It is in-memory in this process (the app already used an in-memory limiter). A multi-instance deploy will not share counters.
- SRS FR 3.2.10 names LangChain, GPT-3.5, and pgvector. Those are not in this codebase. Groq stays the chat model. MongoDB arrays plus in-process cosine replace pgvector. The confidence line and the 10-turn memory follow the SRS. The refusal sentence when retrieval is below 0.6 follows the SRS. Clickable product links are the `sources` list (`/products/:id`).

## Run

```bash
cd backend
cp .env.example .env    # MONGO_URI and optional GROQ_API_KEY
npm install
npm run rag:ingest      # optional; the server also ingests after MongoDB connects
npm run dev
npm test -- tests/rag.test.js
```

`RAG_AUTO_INGEST=false` skips the startup rebuild. `RAG_MIN_CONFIDENCE` overrides 0.6.
