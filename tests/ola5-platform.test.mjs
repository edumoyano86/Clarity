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
let annualReport;
let aiGovernance;
let securityCore;
let backupSovereignty;
let vaultParsers;
let recommendationEngine;

function transpileToTemp(source, fileName, outPath) {
  const rewritten = source
    .replace(/@\/lib\/sentinel\/([a-zA-Z0-9_-]+)/g, './sentinel-$1')
    .replace(/@\/lib\/([a-zA-Z0-9_-]+)/g, './$1')
    .replace(/from '\.\/([a-zA-Z0-9_-]+)'/g, (full, mod) => {
      if (fileName.includes(`${path.sep}sentinel${path.sep}`)) {
        return `from './sentinel-${mod}'`;
      }
      return full;
    });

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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clarity-ola5-test-'));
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
    ['credit-cards.ts', 'credit-cards.js'],
    ['annual-report.ts', 'annual-report.js'],
    ['ai-governance.ts', 'ai-governance.js'],
    ['backup-sovereignty.ts', 'backup-sovereignty.js'],
    [path.join('sentinel', 'types.ts'), 'sentinel-types.js'],
    [path.join('sentinel', 'textUtils.ts'), 'sentinel-textUtils.js'],
    [path.join('sentinel', 'securityCore.ts'), 'sentinel-securityCore.js'],
    [path.join('sentinel', 'vaultParsers.ts'), 'sentinel-vaultParsers.js'],
    [path.join('sentinel', 'recommendationEngine.ts'), 'sentinel-recommendationEngine.js'],
  ];

  for (const [srcRel, outName] of files) {
    const fullPath = path.join(SRC_LIB, srcRel);
    transpileToTemp(fs.readFileSync(fullPath, 'utf8'), fullPath, path.join(tempDir, outName));
  }

  annualReport = require(path.join(tempDir, 'annual-report.js'));
  aiGovernance = require(path.join(tempDir, 'ai-governance.js'));
  securityCore = require(path.join(tempDir, 'sentinel-securityCore.js'));
  backupSovereignty = require(path.join(tempDir, 'backup-sovereignty.js'));
  vaultParsers = require(path.join(tempDir, 'sentinel-vaultParsers.js'));
  recommendationEngine = require(path.join(tempDir, 'sentinel-recommendationEngine.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Clarity Ola 5 — Reporte Anual (2.5) y Gobernanza IA (3.4)', () => {
  it('calcula resumen anual 12 meses, patrimonio y exporta Excel XML multi-hoja seguro', () => {
    const txs = [
      {
        id: 't1',
        type: 'ingreso',
        amount: 1000000,
        date: new Date('2026-03-05T12:00:00Z').getTime(),
        description: 'Sueldo Marzo',
      },
      {
        id: 't2',
        type: 'gasto',
        amount: 250000,
        date: new Date('2026-03-10T12:00:00Z').getTime(),
        description: '=SUM(A1:A2) Supermercado <Coto>',
        categoryId: 'cat-super',
      },
      {
        id: 't3',
        type: 'pago',
        amount: 50000,
        date: new Date('2026-03-15T12:00:00Z').getTime(),
        description: 'Tarjeta Visa',
      },
      {
        id: 't4',
        type: 'gasto',
        amount: 999999,
        date: new Date('2025-12-01T12:00:00Z').getTime(),
        description: 'Año anterior',
        categoryId: 'cat-super',
      },
    ];

    const cats = [{ id: 'cat-super', name: 'Supermercado', icono: 'Cart', classification: 'necesidad' }];
    const wallets = [{ id: 'w1', name: 'Banco', type: 'banco', balance: 400000, currency: 'ARS' }];
    const accounts = [{ id: 'a1', name: 'Seguro', amount: 100000, paidAmount: 20000, dueDate: Date.now(), status: 'pendiente' }];

    const summary = annualReport.buildAnnualReportSummary({
      year: 2026,
      transactions: txs,
      categories: cats,
      wallets,
      accounts,
      dollarRate: 1200,
    });

    assert.equal(summary.txCount, 3);
    assert.equal(summary.totalIngresos, 1000000);
    assert.equal(summary.totalGastos, 250000);
    assert.equal(summary.totalPagos, 50000);
    assert.equal(summary.totalEgresos, 300000);
    assert.equal(summary.netSavings, 700000);
    assert.equal(summary.monthlyBreakdown.length, 12);
    assert.equal(summary.monthlyBreakdown[2].ingresos, 1000000);
    assert.equal(summary.patrimony.walletsTotalArs, 400000);
    assert.equal(summary.patrimony.pendingAccountsDebtArs, 80000);
    assert.equal(summary.patrimony.netEstimatedPatrimonyArs, 320000);

    const xml = annualReport.buildAnnualExcelSpreadsheetMl(summary, txs, cats);
    const sheetCount = (xml.match(/<Worksheet\b/g) || []).length;
    assert.equal(sheetCount, 4);
    assert.ok(xml.includes('ss:Name="Resumen Anual"'));
    assert.ok(xml.includes('ss:Name="Desglose Mensual"'));
    assert.ok(xml.includes('ss:Name="Categorias"'));
    assert.ok(xml.includes('ss:Name="Movimientos"'));
    // Neutralizes Excel formula injection and escapes XML special chars
    assert.ok(xml.includes('&apos;=SUM(A1:A2) Supermercado &lt;Coto&gt;'));
  });

  it('enruta tiers lite vs standard, genera fingerprint estable y detecta errores 402/cuota', () => {
    const liteModels = aiGovernance.getModelsForTier('lite');
    const stdModels = aiGovernance.getModelsForTier('standard');
    assert.ok(liteModels[0].includes('flash-lite'));
    assert.equal(stdModels[0], 'googleai/gemini-3.5-flash');

    const fp1 = aiGovernance.computeAiCacheFingerprint('monthly-report', {
      b: 200,
      a: 'Marzo',
      nested: { x: 1, y: 2 },
    });
    const fp2 = aiGovernance.computeAiCacheFingerprint('monthly-report', {
      nested: { y: 2, x: 1 },
      a: 'Marzo',
      b: 200,
    });
    assert.equal(fp1, fp2);

    const err402 = aiGovernance.classifyAiError(new Error('HTTP 402 Payment Required: prepayment credits depleted'));
    assert.equal(err402.code, 'quota_402');
    assert.equal(err402.isQuotaWarning, true);
    assert.equal(err402.retryable, false);

    aiGovernance.clearAiResultCache();
    aiGovernance.setCachedAiResult(fp1, { ok: true }, 60_000, 1000);
    assert.deepEqual(aiGovernance.getCachedAiResult(fp1, 5000), { ok: true });
    assert.equal(aiGovernance.getCachedAiResult(fp1, 62_000), null);
  });
});

describe('Sentinel & Soberanía Ola 5 — RSS anti-SSRF (4.4), Backup Unificado (5.4) y Bóveda Pro (6.2-6.4)', () => {
  it('valida feeds RSS personalizados bloqueando SSRF y permitiendo dominios públicos HTTPS/HTTP', () => {
    assert.equal(securityCore.validateCustomRssUrl('https://blog.ejemplo.com/rss.xml').ok, true);
    assert.equal(securityCore.validateCustomRssUrl('http://news.ycombinator.com/rss').ok, true);

    assert.equal(securityCore.validateCustomRssUrl('http://localhost/feed.xml').ok, false);
    assert.equal(securityCore.validateCustomRssUrl('http://127.0.0.1/feed').ok, false);
    assert.equal(securityCore.validateCustomRssUrl('http://169.254.169.254/latest/meta-data/').ok, false);
    assert.equal(securityCore.validateCustomRssUrl('http://10.0.0.5/rss').ok, false);
    assert.equal(securityCore.validateCustomRssUrl('https://user:pass@ejemplo.com/rss').ok, false);
    assert.equal(securityCore.validateCustomRssUrl('https://ejemplo.com:8443/rss').ok, false);
    assert.equal(securityCore.validateCustomRssUrl('file:///etc/passwd').ok, false);
  });

  it('exporta e importa backup unificado Clarity+Sentinel excluyendo Bóveda Oscura cuando se solicita', () => {
    const payload = backupSovereignty.buildUnifiedBackupPayload({
      user: { uid: 'u1', email: 'test@clarity.app' },
      clarityData: {
        transactions: [
          {
            id: 'tx1',
            type: 'gasto',
            amount: 12000,
            description: 'Café',
            date: 1700000000000,
            unexpectedField: 'should_be_stripped_on_import',
          },
        ],
        wallets: [{ id: 'w1', name: 'MP', type: 'fintech', balance: 50000 }],
      },
      sentinelSaved: [
        {
          id: 's1',
          title: 'Receta Brioche',
          url: 'https://ejemplo.com/brioche',
          image_url: '',
          category: 'Laboratorio (Pastelería)',
          tags: ['panaderia'],
          created_at: '2026-12-01T00:00:00Z',
        },
        {
          id: 'v1',
          title: 'Video Privado',
          url: 'https://www.xvideos.com/video123/test',
          image_url: '',
          category: 'Bóveda Oscura',
          tags: ['hd'],
          isSensitive: true,
          created_at: '2026-12-01T00:00:00Z',
        },
      ],
      sentinelPreferences: {
        vaultPreferences: { provider: 'xvideos', orientation: 'Todo', tags: [] },
        followedCreators: [
          { id: 'news:reuters', name: 'Reuters', category: 'Noticias', queryTerm: 'Reuters', created_at: '2026-12-01' },
          { id: 'vault:creator', name: 'Priv', category: 'Bóveda Oscura', queryTerm: 'Priv', created_at: '2026-12-01' },
        ],
      },
      sentinelSettings: {
        vaultSecurity: { pinHash: 'abc', autoLockMinutes: 5 },
        customFeeds: [{ id: 'r1', name: 'Tech', url: 'https://example.com/rss', category: 'Noticias', createdAt: '2026-12-01' }],
      },
      excludeVault: true,
    });

    assert.equal(payload.excludedVault, true);
    assert.equal(payload.sentinel.savedItems.length, 1);
    assert.equal(payload.sentinel.savedItems[0].id, 's1');
    assert.equal(payload.sentinel.preferences.vaultPreferences, undefined);
    assert.equal(payload.sentinel.preferences.followedCreators.length, 1);
    assert.equal(payload.sentinel.settings.vaultSecurity, undefined);

    const preview = backupSovereignty.parseAndSanitizeBackupImport(JSON.stringify(payload), {
      excludeVault: true,
      uid: 'u1',
    });
    assert.equal(preview.clarity.transactions.length, 1);
    assert.equal(preview.clarity.transactions[0].unexpectedField, undefined);
    assert.equal(preview.sentinelSavedCount, 1);
  });

  it('aplica lista negra y detecta modo de reproductor In-App vs Portal Oficial en Bóveda', () => {
    const items = [
      {
        id: '1',
        title: 'Clip HD en XVideos',
        url: 'https://www.xvideos.com/video.abc123/test',
        embed_url: 'https://www.xvideos.com/embedframe/abc123',
        image_url: '',
        category: 'Bóveda Oscura',
        source_name: 'XVideos',
        tags: ['amateur', '4k'],
        created_at: '2026-12-01',
      },
      {
        id: '2',
        title: 'Video en xHamster bloqueado por spam',
        url: 'https://xhamster.com/videos/demo-xyz',
        image_url: '',
        category: 'Bóveda Oscura',
        source_name: 'xHamster',
        tags: ['vintage'],
        created_at: '2026-12-01',
      },
    ];

    assert.equal(vaultParsers.getVaultPlaybackMode(items[0]), 'in_app');
    assert.equal(vaultParsers.getVaultPlaybackMode(items[1]), 'external_portal');

    const filtered = vaultParsers.filterVaultItemsByBlacklist(items, ['spam', 'xhamster']);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, '1');
  });

  it('parsea xHamster con pageURL relativo/claves alternativas y RedTube Gay sin fugas heterosexuales', () => {
    const xhHtml = `<script>window.initials={"pagesCategoryComponent":{"trendingVideoListProps":{"videoThumbProps":[{"videoType":"video","pageURL":"/videos/latino-duo-12345","title":"Latino Gay Duo","duration":1500,"thumbURL":"https://cdn.example/xh.jpg"}]}}};</script>`;
    const xhParsed = vaultParsers.parseXHamsterHtml(xhHtml, {
      isGay: true,
      duration: 'long',
    });
    assert.equal(xhParsed.length, 1);
    assert.equal(xhParsed[0].url, 'https://xhamster.com/videos/latino-duo-12345');
    assert.equal(xhParsed[0].embed_url, 'https://xhamster.com/embed/12345');

    const rtWrappers = [
      {
        video: {
          video_id: '9001',
          url: 'https://www.redtube.com/9001',
          title: 'Latino Muscle Session',
          duration: '24:10',
          tags: [{ tag_name: 'Gay' }, { tag_name: 'Latino' }],
        },
      },
      {
        video: {
          video_id: '9002',
          url: 'https://www.redtube.com/9002',
          title: 'Married wife and husband night',
          duration: '25:00',
          tags: [{ tag_name: 'Gay' }],
        },
      },
    ];
    const rtParsed = vaultParsers.parseRedTubeApiVideos(rtWrappers, {
      isGay: true,
      duration: 'long',
    });
    assert.equal(rtParsed.length, 1);
    assert.equal(rtParsed[0].id, 'rt-9001');
  });

  it('permite ver proveedor elegido explícitamente aunque estuviera en mutedSources', () => {
    const profile = recommendationEngine.buildUserTasteProfile(
      [],
      [],
      {
        feedback: [],
        mutedSources: ['xHamster'],
        mutedTopics: [],
      },
      []
    );
    const items = [
      {
        id: 'xh-1',
        title: 'Clip xHamster',
        url: 'https://xhamster.com/videos/clip-1',
        image_url: '',
        category: 'Bóveda Oscura',
        source_name: 'xHamster',
        tags: ['xHamster'],
        created_at: '2026-12-01',
      },
    ];
    assert.equal(
      recommendationEngine.scoreFeedItemsByTaste(items, profile, 'Bóveda Oscura', [], {
        ignoreMutedSources: false,
      }).length,
      0
    );
    assert.equal(
      recommendationEngine.scoreFeedItemsByTaste(items, profile, 'Bóveda Oscura', [], {
        ignoreMutedSources: true,
      }).length,
      1
    );
  });
});
