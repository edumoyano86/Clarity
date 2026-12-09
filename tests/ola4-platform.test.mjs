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
let monthlySummaries;
let fireSimulator;
let autoCategorizer;
let openBankingReal;
let botSecurity;
let observability;
let offlineQueue;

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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clarity-ola4-test-'));
  fs.writeFileSync(path.join(tempDir, 'package.json'), JSON.stringify({ type: 'commonjs' }));
  fs.mkdirSync(path.join(tempDir, 'node_modules'), { recursive: true });
  fs.symlinkSync(
    path.join(ROOT, 'node_modules', 'date-fns'),
    path.join(tempDir, 'node_modules', 'date-fns'),
    'dir'
  );

  // Stub firebase/firestore for monthly-summaries
  fs.writeFileSync(
    path.join(tempDir, 'node_modules', 'firebase.js'),
    'exports.firestore = {};'
  );
  fs.mkdirSync(path.join(tempDir, 'node_modules', 'firebase'), { recursive: true });
  fs.writeFileSync(
    path.join(tempDir, 'node_modules', 'firebase', 'firestore.js'),
    'exports.doc = () => ({}); exports.setDoc = async () => undefined;'
  );

  const files = [
    ['definitions.ts', 'definitions.js'],
    ['dollar-rate.ts', 'dollar-rate.js'],
    ['currency.ts', 'currency.js'],
    ['investments-pro.ts', 'investments-pro.js'],
    ['monthly-summaries.ts', 'monthly-summaries.js'],
    ['fire-simulator.ts', 'fire-simulator.js'],
    ['auto-categorizer.ts', 'auto-categorizer.js'],
    ['open-banking-real.ts', 'open-banking-real.js'],
    ['bot-security.ts', 'bot-security.js'],
    ['observability.ts', 'observability.js'],
    ['offline-queue.ts', 'offline-queue.js'],
  ];

  for (const [srcRel, outName] of files) {
    const fullPath = path.join(SRC_LIB, srcRel);
    transpileToTemp(fs.readFileSync(fullPath, 'utf8'), fullPath, path.join(tempDir, outName));
  }

  monthlySummaries = require(path.join(tempDir, 'monthly-summaries.js'));
  fireSimulator = require(path.join(tempDir, 'fire-simulator.js'));
  autoCategorizer = require(path.join(tempDir, 'auto-categorizer.js'));
  openBankingReal = require(path.join(tempDir, 'open-banking-real.js'));
  botSecurity = require(path.join(tempDir, 'bot-security.js'));
  observability = require(path.join(tempDir, 'observability.js'));
  offlineQueue = require(path.join(tempDir, 'offline-queue.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Clarity Ola 4 — Resúmenes Mensuales (1.4) & Simulador FIRE Modular (1.5)', () => {
  it('agrega transacciones en monthlySummaries por mes y categoría', () => {
    const txs = [
      { id: '1', type: 'ingreso', amount: 500000, date: new Date('2026-12-02T12:00:00Z').getTime(), description: 'Sueldo' },
      { id: '2', type: 'gasto', amount: 45000, date: new Date('2026-12-03T12:00:00Z').getTime(), description: 'Coto', categoryId: 'super' },
      { id: '3', type: 'pago', amount: 30000, date: new Date('2026-11-28T12:00:00Z').getTime(), description: 'Visa' },
    ];
    const summaries = monthlySummaries.computeMonthlySummariesFromTransactions(txs);
    assert.equal(summaries.length, 2);
    assert.equal(summaries[0].monthKey, '2026-12');
    assert.equal(summaries[0].totalIngresos, 500000);
    assert.equal(summaries[0].totalGastos, 45000);
    assert.equal(summaries[0].byCategory.super, 45000);

    const range = monthlySummaries.getPeriodDateRange('mes_actual', new Date('2026-12-15T12:00:00Z'));
    assert.ok(range.startMs > 0);
  });

  it('calcula composición FIRE considerando plazos fijos y billeteras remuneradas', () => {
    const now = new Date('2026-12-09T12:00:00Z').getTime();
    const res = fireSimulator.computePortfolioHoldings(
      [
        { id: 'pf1', assetType: 'plazo_fijo', name: 'PF Nación', amount: 1000000, tna: 36.5, purchaseDate: now - 30 * 86400000 },
        { id: 'btc', assetType: 'crypto', name: 'Bitcoin', symbol: 'BTC', coinGeckoId: 'bitcoin', amount: 0.01, purchaseDate: now },
      ],
      [{ id: 'w1', name: 'Efectivo', type: 'efectivo', balance: 200000 }],
      { bitcoin: { price: 145000000 } },
      1450,
      now
    );
    assert.ok(res.totalRealValueARS > 2600000);
    assert.equal(res.holdings.length, 3);
  });
});

describe('Clarity Ola 4 — Auto-Categorizador (3.3), Open Banking Real (3.2) & Seguridad Bot', () => {
  it('aprende comercio -> categoría/billetera desde historial real y usa heurísticas', () => {
    const categories = [
      { id: 'cat-super', name: 'Supermercado', icono: 'ShoppingBag' },
      { id: 'cat-trans', name: 'Transporte', icono: 'Car' },
    ];
    const wallets = [{ id: 'w-mp', name: 'Mercado Pago', type: 'fintech', balance: 50000 }];
    const history = [
      { id: 't1', type: 'gasto', amount: 12000, date: 1, description: 'Mercado Pago - Panaderia La Espiga', categoryId: 'cat-super', walletId: 'w-mp' },
      { id: 't2', type: 'gasto', amount: 14000, date: 2, description: 'Compra en Panaderia La Espiga', categoryId: 'cat-super', walletId: 'w-mp' },
    ];

    const index = autoCategorizer.buildMerchantLearningIndex(history);
    const learned = autoCategorizer.suggestCategoryAndWallet('Panaderia La Espiga', index, categories, wallets);
    assert.equal(learned.categoryId, 'cat-super');
    assert.equal(learned.walletId, 'w-mp');
    assert.equal(learned.source, 'history');

    const heuristic = autoCategorizer.suggestCategoryAndWallet('Viaje en Uber centro', index, categories, wallets);
    assert.equal(heuristic.categoryId, 'cat-trans');
    assert.equal(heuristic.source, 'heuristic');
  });

  it('parsea alertas bancarias, detecta duplicados y valida wallets públicas BTC/ETH', () => {
    const text = [
      '08/12/2026 Compra en Coto Digital $18.450',
      '07/12/2026 Recibiste transferencia de Cliente ARS 150.000',
    ].join('\n');
    const parsed = openBankingReal.parseBankAlertEmailText(text);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].type, 'gasto');
    assert.equal(parsed[0].amount, 18450);
    assert.equal(parsed[1].type, 'ingreso');
    assert.equal(parsed[1].amount, 150000);

    const deduped = openBankingReal.deduplicateImportedMovements(parsed, [
      { amount: 18450, description: 'Coto Digital', date: parsed[0].date },
    ]);
    assert.equal(deduped[0].isDuplicate, true);
    assert.equal(deduped[1].isDuplicate, false);

    assert.equal(openBankingReal.validatePublicCryptoAddress('btc', 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'), true);
    assert.equal(openBankingReal.validatePublicCryptoAddress('eth', '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'), true);
    assert.equal(openBankingReal.validatePublicCryptoAddress('eth', 'not-an-address'), false);
  });

  it('verifica firmas HMAC de Meta WhatsApp, Telegram secret token y normaliza payloads', () => {
    const crypto = require('node:crypto');
    const rawBody = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: { messages: [{ from: '54911', text: { body: 'Gasté 5000 en café' } }] } }] }],
    });
    const secret = 'meta-test-secret';
    const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');

    assert.equal(botSecurity.verifyMetaHubSignature256(rawBody, sig, secret), true);
    assert.equal(botSecurity.verifyMetaHubSignature256(rawBody, 'sha256=bad', secret), false);
    assert.equal(botSecurity.verifyTelegramSecretToken('tg-123', 'tg-123'), true);

    const normalized = botSecurity.normalizeInboundBotPayload(JSON.parse(rawBody));
    assert.equal(normalized.source, 'whatsapp_meta');
    assert.equal(normalized.message, 'Gasté 5000 en café');
  });
});

describe('Clarity Ola 4 — Observabilidad (7.2) y Cola Offline PWA (7.3)', () => {
  it('sanitiza secretos en reportAppError y tolera cola offline en entorno sin DOM', () => {
    observability.clearAppErrors();
    const ev = observability.reportAppError(new Error('Falló con Bearer abc.def.ghi y AIzaSy12345678901234567890'), {
      module: 'test-suite',
    });
    assert.equal(ev.message.includes('abc.def.ghi'), false);
    assert.equal(ev.message.includes('AIzaSy1234567890'), false);
    assert.equal(observability.getRecentAppErrors().length, 1);

    assert.deepEqual(offlineQueue.getOfflineQueue(), []);
  });
});
