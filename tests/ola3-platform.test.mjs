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
let multiCurrency;
let investmentsPro;
let copilotTools;
let pastryKitchen;
let recommendationEngine;
let portfolioRadar;

function transpileToTemp(source, fileName, outPath) {
  const rewritten = source.replace(/@\/lib\/([a-zA-Z0-9_-]+)/g, './$1');
  const result = ts.transpileModule(rewritten, {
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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clarity-ola3-test-'));
  fs.writeFileSync(path.join(tempDir, 'package.json'), JSON.stringify({ type: 'commonjs' }));
  fs.mkdirSync(path.join(tempDir, 'node_modules'), { recursive: true });
  fs.symlinkSync(
    path.join(ROOT, 'node_modules', 'date-fns'),
    path.join(tempDir, 'node_modules', 'date-fns'),
    'dir'
  );

  const files = [
    ['definitions.ts', 'definitions.js'],
    ['dollar-rate.ts', 'dollar-rate.js'],
    ['currency.ts', 'currency.js'],
    ['multi-currency.ts', 'multi-currency.js'],
    ['investments-pro.ts', 'investments-pro.js'],
    ['copilot-tools.ts', 'copilot-tools.js'],
    [path.join('sentinel', 'pastryKitchen.ts'), 'pastryKitchen.js'],
    [path.join('sentinel', 'recommendationEngine.ts'), 'recommendationEngine.js'],
    [path.join('sentinel', 'portfolioRadar.ts'), 'portfolioRadar.js'],
  ];

  for (const [srcRel, outName] of files) {
    const fullPath = path.join(SRC_LIB, srcRel);
    transpileToTemp(fs.readFileSync(fullPath, 'utf8'), fullPath, path.join(tempDir, outName));
  }

  multiCurrency = require(path.join(tempDir, 'multi-currency.js'));
  investmentsPro = require(path.join(tempDir, 'investments-pro.js'));
  copilotTools = require(path.join(tempDir, 'copilot-tools.js'));
  pastryKitchen = require(path.join(tempDir, 'pastryKitchen.js'));
  recommendationEngine = require(path.join(tempDir, 'recommendationEngine.js'));
  portfolioRadar = require(path.join(tempDir, 'portfolioRadar.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Clarity Ola 3 — Multi-Moneda Nativa e Inflación Comparativa (2.2)', () => {
  it('codifica y decodifica metadata FX dentro de notes sin romper reglas ni modificar nominales', () => {
    const rate = multiCurrency.getExchangeRateToArs('USD', 1450);
    assert.equal(rate, 1450);
    const amountArs = multiCurrency.convertNativeToArs(120, 'USD', rate);
    assert.equal(amountArs, 174000);

    const encoded = multiCurrency.encodeTransactionFxNotes(120, 'USD', rate, 'Suscripción AWS');
    const parsed = multiCurrency.parseTransactionFxMeta({
      amount: amountArs,
      currency: 'USD',
      notes: encoded,
    });
    assert.equal(parsed.isForeign, true);
    assert.equal(parsed.currency, 'USD');
    assert.equal(parsed.originalAmount, 120);
    assert.equal(parsed.exchangeRate, 1450);
    assert.equal(parsed.cleanNotes, 'Suscripción AWS');
  });

  it('construye serie comparativa IPC y USD constantes en modo solo lectura preservando nominales', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    const txs = [
      { id: '1', type: 'ingreso', amount: 100000, date: new Date('2026-01-10T12:00:00Z').getTime(), description: 'Sueldo Ene' },
      { id: '2', type: 'gasto', amount: 60000, date: new Date('2026-01-12T12:00:00Z').getTime(), description: 'Gasto Ene' },
      { id: '3', type: 'ingreso', amount: 120000, date: new Date('2026-06-05T12:00:00Z').getTime(), description: 'Sueldo Jun' },
    ];

    const nominal = multiCurrency.buildMonthlyComparisonSeries(txs, { monthsBack: 6, lens: 'nominal', now });
    const janNom = nominal.find((p) => p.monthKey === '2026-01');
    assert.equal(janNom.displayIngresos, 100000);
    assert.equal(janNom.nominalIngresos, 100000);

    const ipc = multiCurrency.buildMonthlyComparisonSeries(txs, { monthsBack: 6, lens: 'ipc_adjusted', now });
    const janIpc = ipc.find((p) => p.monthKey === '2026-01');
    const junIpc = ipc.find((p) => p.monthKey === '2026-06');
    assert.ok(janIpc.displayIngresos > janIpc.nominalIngresos);
    assert.equal(janIpc.nominalIngresos, 100000);
    assert.equal(junIpc.displayIngresos, 120000);

    const usd = multiCurrency.buildMonthlyComparisonSeries(txs, { monthsBack: 6, lens: 'constant_usd', currentDollarRate: 1450, now });
    const junUsd = usd.find((p) => p.monthKey === '2026-06');
    assert.equal(junUsd.displayIngresos, Math.round((120000 / 1450) * 100) / 100);
  });
});

describe('Clarity Ola 3 — Inversiones Pro v2 (2.4)', () => {
  it('calcula devengamiento TNA, P&L realizado vs no realizado, alertas y rebalanceo', () => {
    const now = new Date('2026-04-01T12:00:00Z').getTime();
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;

    const accrual = investmentsPro.calculateTnaAccrual(1000000, 36.5, thirtyDaysAgo, now);
    assert.equal(accrual.daysElapsed, 30);
    assert.ok(Math.abs(accrual.accruedInterest - 30000) < 5);

    const investments = [
      { id: 'pf-1', assetType: 'plazo_fijo', name: 'PF Galicia', amount: 500000, tna: 36.5, purchaseDate: thirtyDaysAgo },
      { id: 'bitcoin', assetType: 'crypto', name: 'Bitcoin', symbol: 'BTC', coinGeckoId: 'bitcoin', amount: 0.5, purchaseDate: thirtyDaysAgo, purchasePrice: 90000000, targetPrice: 95000, alertDirection: 'above' },
      { id: 'AAPL', assetType: 'stock', name: 'Apple CEDEAR', symbol: 'AAPL', amount: 10, ratio: 10, purchaseDate: thirtyDaysAgo, purchasePrice: 30000 },
    ];
    const currentPrices = {
      bitcoin: { price: 145000000 }, // 100k USD @ 1450
      AAPL: { price: 350000 }, // / ratio 10 = 35000 ARS
    };
    const trades = [{ id: 't1', investmentId: 'ETH', assetName: 'Ethereum', assetType: 'crypto', amount: 1, sellUnitPriceArs: 4000000, costBasisUnitArs: 3200000, totalProceedsArs: 4000000, realizedPnlArs: 800000, date: now }];
    const dividends = [{ id: 'd1', assetName: 'Apple', amountArs: 25000, kind: 'dividendo', date: now }];

    const summary = investmentsPro.calculateRealizedVsUnrealizedSummary(
      investments,
      currentPrices,
      new Map(),
      trades,
      dividends,
      now
    );
    assert.equal(summary.realizedPnlArs, 800000);
    assert.equal(summary.totalDividendsArs, 25000);
    assert.ok(summary.unrealizedPnlArs > 27000000);

    const alerts = investmentsPro.evaluatePriceTargetAlerts(investments, currentPrices, 1450);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].triggered, true);
    assert.equal(alerts[0].currentPrice, 100000);

    const rebalance = investmentsPro.calculateRebalancingSuggestions(investments, currentPrices, 'conservador', now);
    const cryptoBucket = rebalance.buckets.find((b) => b.bucket === 'cripto');
    assert.equal(cryptoBucket.action, 'reducir');
  });
});

describe('Clarity Ola 3 — Copilot Tools (3.1), Pastelería (4.3/5.2), Para Ti v2 (4.5) y Radar (5.3)', () => {
  it('simula cancelación de deudas con estrategia bola de nieve y avalancha', () => {
    const accounts = [
      { id: 'a1', name: 'Internet Fibra', remaining: 40000, dueDate: 100 },
      { id: 'a2', name: 'Tarjeta Visa', remaining: 180000, dueDate: 200 },
    ];
    const sim = copilotTools.simulateDebtPayoffImpact(accounts, 60000, 'bola_de_nieve');
    assert.equal(sim.debtsClearedCount, 1);
    assert.equal(sim.allocations[0].name, 'Internet Fibra');
    assert.equal(sim.allocations[0].fullyPaid, true);
    assert.equal(sim.totalDebtAfter, 160000);
  });

  it('extrae timers desde pasos de receta y preserva versiones de horneado en notas', () => {
    const timers = pastryKitchen.extractTimersFromSteps([
      'Batir la crema 4 minutos hasta montar.',
      'Hornear a 180°C durante 35-40 min hasta dorar.',
      'Reposar en heladera 1 hora y media.',
    ]);
    assert.equal(timers.length, 3);
    assert.equal(timers[0].durationSec, 240);
    assert.equal(timers[1].durationSec, 2100);
    assert.equal(timers[2].durationSec, 5400);

    const serialized = pastryKitchen.serializeBakingNotes('Muy rica', [
      { id: 'v1', createdAt: '2026-12-09', title: 'Sin TACC', note: 'Quedó esponjosa' },
    ]);
    const parsed = pastryKitchen.parseBakingNotes(serialized);
    assert.equal(parsed.plainNotes, 'Muy rica');
    assert.equal(parsed.versions.length, 1);
    assert.equal(parsed.versions[0].title, 'Sin TACC');
  });

  it('aplica decaimiento temporal, feedback negativo/positivo y fuentes silenciadas en Para Ti v2', () => {
    const now = Date.now();
    const recentDecay = recommendationEngine.computeTemporalDecay(now - 2 * 86400000, now);
    const oldDecay = recommendationEngine.computeTemporalDecay(now - 90 * 86400000, now);
    assert.ok(recentDecay > oldDecay);

    const profile = recommendationEngine.buildUserTasteProfile(
      [],
      [],
      {
        feedback: [
          {
            id: 'f1',
            action: 'more',
            category: 'Noticias',
            sourceName: 'Xataka',
            keywords: ['inteligencia', 'artificial'],
            createdAt: now,
          },
          {
            id: 'f2',
            action: 'less',
            category: 'Noticias',
            sourceName: 'Tabloide',
            keywords: ['farandula'],
            createdAt: now,
          },
        ],
        mutedSources: ['SpamNews'],
        mutedTopics: [],
      },
      [
        {
          category: 'Noticias',
          sourceName: 'Xataka',
          keywords: ['nvidia'],
          dwellMs: 25000,
          createdAt: now,
        },
      ],
      now
    );

    const feed = [
      { id: '1', title: 'Escándalo de farándula', url: 'https://a.com/1', image_url: '', category: 'Noticias', source_name: 'Tabloide', tags: [], created_at: new Date().toISOString() },
      { id: '2', title: 'Noticia bloqueada', url: 'https://b.com/2', image_url: '', category: 'Noticias', source_name: 'SpamNews', tags: [], created_at: new Date().toISOString() },
      { id: '3', title: 'Avances de inteligencia artificial con Nvidia', url: 'https://c.com/3', image_url: '', category: 'Noticias', source_name: 'Xataka', tags: [], created_at: new Date().toISOString() },
    ];

    const ranked = recommendationEngine.scoreFeedItemsByTaste(feed, profile, 'Noticias');
    assert.equal(ranked.some((i) => i.source_name === 'SpamNews'), false);
    assert.equal(ranked[0].id, '3');
  });

  it('cruza noticias de Sentinel con los activos del portafolio del usuario (5.3)', () => {
    const news = [
      { id: 'n1', title: 'Bitcoin supera nuevo máximo anual tras flujo institucional', url: 'https://x.com/1', image_url: '', category: 'Noticias', source_name: 'Ámbito', tags: ['Finanzas'], created_at: new Date().toISOString() },
      { id: 'n2', title: 'Resultado del torneo regional de tenis', url: 'https://x.com/2', image_url: '', category: 'Deportes', source_name: 'Olé', tags: [], created_at: new Date().toISOString() },
    ];
    const holdings = [
      { id: 'bitcoin', assetType: 'crypto', name: 'Bitcoin', symbol: 'BTC', coinGeckoId: 'bitcoin' },
    ];

    const res = portfolioRadar.matchNewsToPortfolio(news, holdings, 5);
    assert.equal(res.isFallbackHeadlines, false);
    assert.equal(res.matches.length, 1);
    assert.deepEqual(res.matches[0].matchedAssets, ['BTC']);
  });
});
