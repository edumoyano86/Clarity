import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const SRC_LIB = path.join(ROOT, 'src', 'lib');

let tempDir;
let dollarRate;
let currency;
let serverCache;
let marketCache;
let briefingServer;

function transpileToTemp(source, fileName, outPath) {
  const result = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
      strict: true,
    },
    fileName,
  });
  fs.writeFileSync(outPath, result.outputText);
}

before(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clarity-ola1-test-'));
  fs.writeFileSync(path.join(tempDir, 'package.json'), JSON.stringify({ type: 'commonjs' }));

  // Minimal CommonJS stubs for Genkit & feedServer so briefingServer loads without network/AI
  fs.writeFileSync(
    path.join(tempDir, '_genkitStub.js'),
    `
      const makeSchema = () => ({ describe() { return this; }, optional() { return this; } });
      exports.z = { object: makeSchema, string: makeSchema };
    `
  );
  fs.writeFileSync(
    path.join(tempDir, '_resilientStub.js'),
    `exports.resilientGenerate = async () => ({ output: null });`
  );
  fs.writeFileSync(
    path.join(tempDir, 'feedServer.js'),
    `
      exports.fetchNewsFeedServer = async () => ({ items: [] });
      exports.fetchPastryServer = async () => ({ items: [] });
      exports.fetchSportsFeedServer = async () => ({ items: [] });
    `
  );

  const directFiles = [
    { src: path.join(SRC_LIB, 'definitions.ts'), out: 'definitions.js' },
    { src: path.join(SRC_LIB, 'dollar-rate.ts'), out: 'dollar-rate.js' },
    { src: path.join(SRC_LIB, 'currency.ts'), out: 'currency.js' },
    { src: path.join(SRC_LIB, 'sentinel', 'types.ts'), out: 'types.js' },
    { src: path.join(SRC_LIB, 'sentinel', 'serverCache.ts'), out: 'serverCache.js' },
  ];

  for (const item of directFiles) {
    const raw = fs.readFileSync(item.src, 'utf8');
    transpileToTemp(raw, item.src, path.join(tempDir, item.out));
  }

  const marketCachePath = path.join(SRC_LIB, 'market-cache.ts');
  const marketCacheSrc = fs
    .readFileSync(marketCachePath, 'utf8')
    .replace('@/lib/sentinel/serverCache', './serverCache');
  transpileToTemp(marketCacheSrc, marketCachePath, path.join(tempDir, 'market-cache.js'));

  const briefingPath = path.join(SRC_LIB, 'sentinel', 'briefingServer.ts');
  const briefingSrc = fs
    .readFileSync(briefingPath, 'utf8')
    .replace("from 'genkit'", "from './_genkitStub'")
    .replace('@/ai/resilient-generate', './_resilientStub');
  transpileToTemp(briefingSrc, briefingPath, path.join(tempDir, 'briefingServer.js'));

  dollarRate = require(path.join(tempDir, 'dollar-rate.js'));
  currency = require(path.join(tempDir, 'currency.js'));
  serverCache = require(path.join(tempDir, 'serverCache.js'));
  marketCache = require(path.join(tempDir, 'market-cache.js'));
  briefingServer = require(path.join(tempDir, 'briefingServer.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Clarity Ola 1 — Preferencias de Moneda y Activos Nativos', () => {
  it('mapea los 5 tipos de dólar de DolarApi y normaliza entradas inválidas', () => {
    assert.equal(dollarRate.normalizeDollarType('MEP'), 'mep');
    assert.equal(dollarRate.normalizeDollarType('ccl'), 'ccl');
    assert.equal(dollarRate.normalizeDollarType('oficial'), 'oficial');
    assert.equal(dollarRate.normalizeDollarType('cripto'), 'crypto');
    assert.equal(dollarRate.normalizeDollarType('desconocido'), 'blue');

    assert.equal(dollarRate.getDolarApiEndpoint('blue'), 'https://dolarapi.com/v1/dolares/blue');
    assert.equal(dollarRate.getDolarApiEndpoint('mep'), 'https://dolarapi.com/v1/dolares/bolsa');
    assert.equal(dollarRate.getDolarApiEndpoint('ccl'), 'https://dolarapi.com/v1/dolares/contadoconliqui');
    assert.equal(dollarRate.getDolarApiEndpoint('oficial'), 'https://dolarapi.com/v1/dolares/oficial');
    assert.equal(dollarRate.getDolarApiEndpoint('crypto'), 'https://dolarapi.com/v1/dolares/cripto');
  });

  it('respeta moneda nativa por tipo de activo (cripto/US en USD, CEDEARs y fondos en ARS)', () => {
    assert.equal(
      currency.getAssetNativeCurrency({ assetType: 'crypto', symbol: 'BTC' }),
      'USD'
    );
    assert.equal(
      currency.getAssetNativeCurrency({ assetType: 'stock', symbol: 'AAPL', ratio: 1 }),
      'USD'
    );
    assert.equal(
      currency.getAssetNativeCurrency({ assetType: 'stock', symbol: 'AAPL', ratio: 10 }),
      'ARS'
    );
    assert.equal(
      currency.getAssetNativeCurrency({ assetType: 'stock', symbol: 'YPFD.BA' }),
      'ARS'
    );
    assert.equal(
      currency.getAssetNativeCurrency({ assetType: 'fund', symbol: undefined }),
      'ARS'
    );

    const btcNative = currency.formatAssetAmount(
      1_450_000,
      { assetType: 'crypto', symbol: 'BTC' },
      'native',
      1450
    );
    assert.equal(btcNative.currency, 'USD');
    assert.match(btcNative.primary, /1,000/);
    assert.ok(btcNative.secondary);

    const cedearNative = currency.formatAssetAmount(
      145_000,
      { assetType: 'stock', symbol: 'AAPL', ratio: 10 },
      'native',
      1450
    );
    assert.equal(cedearNative.currency, 'ARS');
    assert.ok(cedearNative.secondary);

    assert.equal(currency.convertFromArs(145000, 'USD', 1450), 100);
    assert.match(currency.formatArsInPreferred(145000, 'USD', 1450), /100/);
  });
});

describe('Clarity Ola 1 — Caché L2 y Morning Briefing', () => {
  it('aplica singleflight en getOrFetchMarketPrice y respeta shouldCache', async () => {
    serverCache.clearSentinelServerCache();

    let calls = 0;
    const loader = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 15));
      return { AAPL: { price: 225.5 } };
    };

    const [a, b] = await Promise.all([
      marketCache.getOrFetchMarketPrice('stock:AAPL', loader, (v) => Object.keys(v).length > 0),
      marketCache.getOrFetchMarketPrice('stock:AAPL', loader, (v) => Object.keys(v).length > 0),
    ]);

    assert.equal(calls, 1);
    assert.deepEqual(a, { AAPL: { price: 225.5 } });
    assert.deepEqual(b, { AAPL: { price: 225.5 } });

    let emptyCalls = 0;
    await marketCache.getOrFetchMarketPrice(
      'stock:EMPTY',
      async () => {
        emptyCalls++;
        return {};
      },
      (v) => Object.keys(v).length > 0
    );
    await marketCache.getOrFetchMarketPrice(
      'stock:EMPTY',
      async () => {
        emptyCalls++;
        return { NVDA: { price: 140 } };
      },
      (v) => Object.keys(v).length > 0
    );
    assert.equal(emptyCalls, 2);
  });

  it('construye Morning Briefing real con tarjetas por canal sin depender de IA', () => {
    const payload = briefingServer.buildFallbackMorningBriefing({
      dateKey: '2026-12-09',
      newsItems: [
        {
          id: 'n1',
          title: 'Avance local en infraestructura IA',
          description: 'Resumen técnico completo de la jornada.',
          url: 'https://www.xataka.com/ia/test',
          image_url: '',
          category: 'Noticias',
          source_name: 'Xataka',
          tags: ['IA'],
          created_at: '2026-12-09T10:00:00Z',
        },
      ],
      pastryItems: [
        {
          id: 'p1',
          title: 'Tarta de pistacho cremosa',
          description: 'Receta paso a paso con base sablée.',
          url: 'https://www.directoalpaladar.com/postres/pistacho',
          image_url: '',
          category: 'Laboratorio (Pastelería)',
          source_name: 'Directo al Paladar',
          tags: ['Postres'],
          rating: 4.9,
          created_at: '2026-12-09T10:00:00Z',
        },
      ],
      sportsItems: [
        {
          id: 's1',
          title: 'Copa del mundo XCO en Sudamérica',
          description: 'Resultados y análisis del circuito.',
          url: 'https://brujulabike.com/xco',
          image_url: '',
          category: 'Deportes',
          source_name: 'Brújula Bike',
          tags: ['MTB'],
          created_at: '2026-12-09T10:00:00Z',
        },
      ],
    });

    assert.equal(payload.aiGenerated, false);
    assert.equal(payload.dateKey, '2026-12-09');
    assert.equal(payload.cards.length, 3);
    assert.equal(payload.cards[0].categoryTarget, 'Noticias');
    assert.equal(payload.cards[1].categoryTarget, 'Laboratorio (Pastelería)');
    assert.equal(payload.cards[2].categoryTarget, 'Deportes');
    assert.equal(payload.cards[1].item?.id, 'p1');
  });
});
