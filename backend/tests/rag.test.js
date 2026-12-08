const { platformChunks } = require('../rag/platformKnowledge');
const { buildBoutiqueChunk, buildProductChunk, defaultStoreChunks } = require('../rag/chunks');
const { assembleChunks } = require('../rag/ingest');
const { rankChunks, buildRetrievalQuery } = require('../rag/retrieve');
const { appendTurns, MAX_TURNS } = require('../rag/sessions');
const { handleChat } = require('../rag/chat');
const { embedQuery } = require('../rag/embeddings');
const { LOW_CONFIDENCE_FALLBACK } = require('../rag/constants');
const { createRateLimit } = require('../middleware/rateLimiter');

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

describe('Stitchie retrieval', () => {
  const policyText = () => platformChunks().map((chunk) => chunk.text).join('\n');

  it('indexes one reconciled policy instead of the old contradictions', () => {
    const text = policyText();
    expect(text).toContain('14 days');
    expect(text).toContain('21 business days');
    expect(text).toContain('final sale');
    expect(text).toContain('Pay in 4');
    expect(text).not.toMatch(/2 or 3/);
    expect(text).toMatch(/does not accept JazzCash or EasyPaisa/);
    expect(text.toLowerCase()).not.toContain('14-day alteration');
  });

  it('ranks the returns passage above try-on for a return-policy question', () => {
    const ranked = rankChunks('what is your return policy', platformChunks(), { queryEmbedding: null });
    expect(ranked.mode).toBe('keyword');
    expect(ranked.results[0].key).toBe('policy:returns');
    expect(ranked.results[0].score).toBeGreaterThanOrEqual(0.6);
    const tryOn = ranked.results.find((item) => item.key === 'platform:try-on');
    expect(ranked.results[0].score).toBeGreaterThan(tryOn.score);
  });

  it('ranks the size guide for a medium size question', () => {
    const ranked = rankChunks('what size is medium', platformChunks(), { queryEmbedding: null });
    expect(ranked.results[0].key).toBe('size:women');
    expect(ranked.results[0].score).toBeGreaterThanOrEqual(0.6);
  });

  it('ranks the Lahore store for a store question', () => {
    const ranked = rankChunks(
      'where are your stores in Lahore',
      [...platformChunks(), ...defaultStoreChunks()],
      { queryEmbedding: null }
    );
    expect(ranked.results[0].title).toMatch(/Lahore/);
    expect(ranked.results[0].url).toBe('/stores');
  });

  it('uses a semantic match even when the words do not overlap', () => {
    const ranked = rankChunks('return policy', [
      {
        key: 'product:alpha',
        source: 'product',
        title: 'Alpha',
        text: 'alpha beta gamma',
        url: '/products/alpha',
        embedding: [1, 0],
      },
    ], { queryEmbedding: [1, 0] });
    expect(ranked.mode).toBe('hybrid');
    expect(ranked.results[0].score).toBeGreaterThanOrEqual(0.6);
    expect(ranked.results[0].semantic).toBeGreaterThan(0.99);
  });

  it('does not compare vectors from a different embedding model or a different length', () => {
    const ranked = rankChunks('return policy', [
      {
        key: 'product:wrong-model',
        source: 'product',
        title: 'Wrong model',
        text: 'alpha beta gamma',
        url: '/products/wrong',
        embedding: [1, 0],
        embeddingModel: 'hf:other',
      },
      {
        key: 'product:wrong-length',
        source: 'product',
        title: 'Wrong length',
        text: 'alpha beta gamma extra',
        url: '/products/length',
        embedding: [1, 0, 0, 0],
        embeddingModel: 'local:test',
      },
    ], { queryEmbedding: { model: 'local:test', vector: [1, 0] } });
    expect(ranked.results.every((item) => item.semantic == null)).toBe(true);
    expect(ranked.results[0].score).toBeLessThan(0.6);
  });

  it('keeps recent user turns in the retrieval query', () => {
    const query = buildRetrievalQuery('how much is it', [
      { role: 'user', content: 'silk kurta' },
      { role: 'assistant', content: 'I found one.' },
    ]);
    expect(query).toContain('silk kurta');
    expect(query).toContain('how much is it');
    expect(query).not.toContain('I found one.');
  });
});

describe('Stitchie knowledge chunks', () => {
  it('omits private boutique fields and redacts CNIC and IBAN in public text', () => {
    const chunk = buildBoutiqueChunk({
      _id: 'boutique123',
      name: 'Noor Atelier',
      description: 'Bridal studio PK36SCBL0000001123456702 cnic 1234567890123',
      isApproved: true,
      isActive: true,
      bankDetails: { iban: 'PK36SCBL0000001123456702', accountNumber: '999888777' },
      kyc: { cnic: '1234567890123' },
      balance: { available: 50000 },
      payoutHistory: [{ transactionRef: 'PAY-SECRET' }],
      owner: 'owner-secret',
      address: { street: 'Hidden Street 9', city: 'Lahore', province: 'Punjab', postalCode: '54000' },
    });
    const blob = JSON.stringify(chunk);
    expect(blob).toContain('Lahore');
    expect(blob).toContain('Punjab');
    expect(blob).not.toContain('Hidden Street');
    expect(blob).not.toContain('54000');
    expect(blob).not.toContain('PK36SCBL');
    expect(blob).not.toContain('1234567890123');
    expect(blob).not.toContain('999888777');
    expect(blob).not.toContain('PAY-SECRET');
    expect(blob).not.toContain('50000');
    expect(blob).not.toContain('owner-secret');
  });

  it('does not index an unapproved boutique or a pending product', () => {
    expect(buildBoutiqueChunk({
      _id: 'b1',
      name: 'Pending Atelier',
      isApproved: false,
      isActive: true,
    })).toBeNull();

    const chunks = assembleChunks({
      products: [
        {
          _id: '507f1f77bcf86cd799439011',
          name: 'Secret Draft',
          status: 'pending',
          isActive: true,
          price: 1000,
        },
        {
          _id: '507f1f77bcf86cd799439012',
          name: 'Hidden Lawn',
          status: 'approved',
          isActive: true,
          price: 8000,
          boutique: { name: 'Closed', isApproved: false, isActive: true },
        },
        {
          _id: '507f1f77bcf86cd799439013',
          name: 'Silk Kurta',
          status: 'approved',
          isActive: true,
          price: 12000,
          description: 'Embroidered silk.',
          boutique: { name: 'Noor Atelier', isApproved: true, isActive: true },
        },
      ],
      boutiques: [],
      stores: [],
    });
    const titles = chunks.map((chunk) => chunk.title);
    expect(titles).not.toContain('Secret Draft');
    expect(titles).not.toContain('Hidden Lawn');
    const product = chunks.find((chunk) => chunk.key === 'product:507f1f77bcf86cd799439013');
    expect(product.url).toBe('/products/507f1f77bcf86cd799439013');
    expect(product.text).toContain('PKR 12,000');
    expect(product.text).toContain('Noor Atelier');
  });

  it('keeps the 10 most recent turns', () => {
    const history = Array.from({ length: 9 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `t${index}`,
    }));
    const next = appendTurns(history, 'user-new', 'assistant-new', [
      { title: 'Silk Kurta', url: '/products/1', source: 'product', score: 0.8 },
    ]);
    expect(MAX_TURNS).toBe(10);
    expect(next).toHaveLength(10);
    expect(next[0].content).toBe('t1');
    expect(next[next.length - 1].content).toBe('assistant-new');
    expect(next[next.length - 1].sources[0].url).toBe('/products/1');
  });
});

describe('Stitchie answers', () => {
  const baseDeps = (overrides) => ({
    loadHistory: async () => ({ sessionId: 'session-12345678', history: [] }),
    saveTurn: async () => {},
    loadChunks: async () => platformChunks(),
    embedQuery: async () => null,
    generate: async () => null,
    ...overrides,
  });

  it('rejects an empty message', async () => {
    const result = await handleChat({ message: '   ', deps: baseDeps() });
    expect(result.status).toBe(400);
    expect(result.body.success).toBe(false);
  });

  it('refuses an off-topic question without calling the model', async () => {
    const generate = jest.fn();
    const result = await handleChat({
      message: 'what is the capital of france',
      sessionId: 'session-12345678',
      deps: baseDeps({ generate }),
    });
    expect(generate).not.toHaveBeenCalled();
    expect(result.body.reply).toMatch(/Stitchie/);
    expect(result.body.retrieval).toBe('none');
    expect(result.body.sources).toEqual([]);
  });

  it('greets without retrieval', async () => {
    const generate = jest.fn();
    const result = await handleChat({
      message: 'Hello!',
      sessionId: 'session-12345678',
      deps: baseDeps({ generate, loadChunks: jest.fn() }),
    });
    expect(generate).not.toHaveBeenCalled();
    expect(result.body.reply).toMatch(/Stitchie/);
    expect(result.body.confidence).toBe(1);
  });

  it('uses the safe fallback when nothing is relevant', async () => {
    const generate = jest.fn();
    const result = await handleChat({
      message: 'return policy',
      sessionId: 'session-12345678',
      deps: baseDeps({
        generate,
        loadChunks: async () => [{
          key: 'product:alpha',
          source: 'product',
          title: 'Alpha',
          text: 'alpha beta gamma',
          url: '/products/alpha',
          embedding: [0, 1],
          embeddingModel: 'local:test',
        }],
        embedQuery: async () => ({ model: 'local:test', vector: [1, 0] }),
      }),
    });
    expect(generate).not.toHaveBeenCalled();
    expect(result.body.reply).toBe(LOW_CONFIDENCE_FALLBACK);
    expect(result.body.sources[0].url).toBe('/contact');
    expect(result.body.confidence).toBeLessThan(0.6);
  });

  it('answers from a semantic hit and returns a product link', async () => {
    const generate = jest.fn(async (args) => {
      expect(args.systemPrompt).toContain('PKR 12000');
      expect(args.history).toEqual([{ role: 'user', content: 'silk kurta' }]);
      return 'It is PKR 12000.';
    });
    const result = await handleChat({
      message: 'how much is it',
      sessionId: 'session-12345678',
      deps: baseDeps({
        generate,
        loadHistory: async () => ({
          sessionId: 'session-12345678',
          history: [{ role: 'user', content: 'silk kurta' }],
        }),
        loadChunks: async () => [{
          key: 'product:1',
          source: 'product',
          title: 'Alpha Piece',
          text: 'Price: PKR 12000. alpha beta gamma',
          url: '/products/1',
          embedding: [1, 0],
          embeddingModel: 'local:test',
        }],
        embedQuery: async () => ({ model: 'local:test', vector: [1, 0] }),
      }),
    });
    expect(result.body.reply).toBe('It is PKR 12000.');
    expect(result.body.sources[0]).toMatchObject({ title: 'Alpha Piece', url: '/products/1' });
    expect(result.body.retrieval).toBe('hybrid');
    expect(result.body.sessionId).toBe('session-12345678');
  });

  it('replaces a reply that invents a price or a bank detail', async () => {
    const invented = await handleChat({
      message: 'how much is the silk kurta',
      sessionId: 'session-12345678',
      deps: baseDeps({
        generate: async () => 'It costs PKR 99999.',
        loadChunks: async () => [{
          key: 'product:1',
          source: 'product',
          title: 'Silk Kurta',
          text: 'Product: Silk Kurta. Price: PKR 12000. Embroidered silk kurta.',
          url: '/products/1',
        }],
      }),
    });
    expect(invented.body.reply).not.toContain('99999');
    expect(invented.body.reply).toContain('Silk Kurta');
    expect(invented.body.reply).toContain('PKR 12000');

    const bank = await handleChat({
      message: 'how much is the silk kurta',
      sessionId: 'session-12345678',
      deps: baseDeps({
        generate: async () => 'The IBAN is PK00SECRET.',
        loadChunks: async () => [{
          key: 'product:1',
          source: 'product',
          title: 'Silk Kurta',
          text: 'Product: Silk Kurta. Price: PKR 12000.',
          url: '/products/1',
        }],
      }),
    });
    expect(bank.body.reply.toLowerCase()).not.toContain('iban');
  });

  it('quotes the indexed payment rule when embeddings are off', async () => {
    const result = await handleChat({
      message: 'do you accept jazzcash',
      sessionId: 'session-12345678',
      deps: baseDeps({ generate: async () => null }),
    });
    expect(result.body.retrieval).toBe('keyword');
    expect(result.body.reply).toMatch(/JazzCash/);
    expect(result.body.reply.toLowerCase()).toContain('not accept');
    expect(result.body.sources.some((source) => source.url === '/checkout')).toBe(true);
  });

  it('stores the new turn on top of prior history', async () => {
    const saveTurn = jest.fn(async () => {});
    await handleChat({
      message: 'Hello!',
      sessionId: 'not-a valid id',
      deps: baseDeps({
        saveTurn,
        loadHistory: async (sessionId) => ({
          sessionId,
          history: [{ role: 'user', content: 'earlier' }],
        }),
      }),
    });
    expect(saveTurn).toHaveBeenCalledWith(expect.objectContaining({
      userContent: 'Hello!',
      history: [{ role: 'user', content: 'earlier' }],
    }));
    const savedSession = saveTurn.mock.calls[0][0].sessionId;
    expect(savedSession).not.toBe('not-a valid id');
    expect(savedSession).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
  });
});

describe('Stitchie limits', () => {
  it('skips embeddings when RAG_EMBEDDINGS=off', async () => {
    const previous = process.env.RAG_EMBEDDINGS;
    process.env.RAG_EMBEDDINGS = 'off';
    try {
      await expect(embedQuery('silk kurta')).resolves.toBeNull();
    } finally {
      if (previous === undefined) delete process.env.RAG_EMBEDDINGS;
      else process.env.RAG_EMBEDDINGS = previous;
    }
  });

  it('counts chatbot requests per user, not only per IP', () => {
    const limiter = createRateLimit(
      60 * 1000,
      2,
      'limited',
      (req) => `user:${req.user._id}`
    );
    const send = (userId) => {
      const next = jest.fn();
      const res = mockRes();
      limiter({ user: { _id: userId }, ip: '10.0.0.8' }, res, next);
      return { next, res };
    };
    expect(send('a').next).toHaveBeenCalled();
    expect(send('a').next).toHaveBeenCalled();
    const blocked = send('a');
    expect(blocked.next).not.toHaveBeenCalled();
    expect(blocked.res.statusCode).toBe(429);
    expect(send('b').next).toHaveBeenCalled();
  });
});

describe('product chunk helper', () => {
  it('builds a linkable approved product', () => {
    const chunk = buildProductChunk({
      _id: '507f1f77bcf86cd799439013',
      name: 'Silk Kurta',
      status: 'approved',
      isActive: true,
      price: 12000,
      stock: 2,
    }, 'Noor Atelier');
    expect(chunk.url).toBe('/products/507f1f77bcf86cd799439013');
    expect(chunk.text).toContain('Stock: 2 available');
  });
});
