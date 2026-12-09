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
let creditCards;
let cashFlow;
let recurringEngine;
let textUtils;
let wishlistBudget;
let vaultSecurity;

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
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clarity-ola2-test-'));
  fs.writeFileSync(path.join(tempDir, 'package.json'), JSON.stringify({ type: 'commonjs' }));
  fs.mkdirSync(path.join(tempDir, 'node_modules'), { recursive: true });
  fs.writeFileSync(
    path.join(tempDir, 'node_modules', 'date-fns.js'),
    `module.exports = require(${JSON.stringify(path.join(ROOT, 'node_modules', 'date-fns'))});`
  );

  // Stub firebase/firestore for recurring-engine pure date tests
  fs.writeFileSync(
    path.join(tempDir, '_firestoreStub.js'),
    `
      exports.collection = () => ({});
      exports.doc = () => ({ id: 'tx-stub' });
      exports.runTransaction = async () => null;
    `
  );

  const defsSrc = fs.readFileSync(path.join(SRC_LIB, 'definitions.ts'), 'utf8');
  transpileToTemp(defsSrc, path.join(SRC_LIB, 'definitions.ts'), path.join(tempDir, 'definitions.js'));

  const ccPath = path.join(SRC_LIB, 'credit-cards.ts');
  transpileToTemp(fs.readFileSync(ccPath, 'utf8'), ccPath, path.join(tempDir, 'credit-cards.js'));

  const cfPath = path.join(SRC_LIB, 'cash-flow.ts');
  transpileToTemp(fs.readFileSync(cfPath, 'utf8'), cfPath, path.join(tempDir, 'cash-flow.js'));

  const recPath = path.join(SRC_LIB, 'recurring-engine.ts');
  const recSrc = fs
    .readFileSync(recPath, 'utf8')
    .replace("from 'firebase/firestore'", "from './_firestoreStub'");
  transpileToTemp(recSrc, recPath, path.join(tempDir, 'recurring-engine.js'));

  const textPath = path.join(SRC_LIB, 'sentinel', 'textUtils.ts');
  transpileToTemp(fs.readFileSync(textPath, 'utf8'), textPath, path.join(tempDir, 'textUtils.js'));

  const wishPath = path.join(SRC_LIB, 'wishlist-budget.ts');
  transpileToTemp(fs.readFileSync(wishPath, 'utf8'), wishPath, path.join(tempDir, 'wishlist-budget.js'));

  const secPath = path.join(SRC_LIB, 'sentinel', 'vaultSecurity.ts');
  transpileToTemp(fs.readFileSync(secPath, 'utf8'), secPath, path.join(tempDir, 'vaultSecurity.js'));

  creditCards = require(path.join(tempDir, 'credit-cards.js'));
  cashFlow = require(path.join(tempDir, 'cash-flow.js'));
  recurringEngine = require(path.join(tempDir, 'recurring-engine.js'));
  textUtils = require(path.join(tempDir, 'textUtils.js'));
  wishlistBudget = require(path.join(tempDir, 'wishlist-budget.js'));
  vaultSecurity = require(path.join(tempDir, 'vaultSecurity.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Clarity Ola 2 — Tarjetas de Crédito y Flujo de Caja (2.1)', () => {
  it('calcula montos de cuota con/sin interés y primer vencimiento según cierre', () => {
    assert.deepEqual(creditCards.computeInstallmentAmount(300000, 6, 0), {
      totalWithInterest: 300000,
      installmentAmount: 50000,
    });
    assert.deepEqual(creditCards.computeInstallmentAmount(100000, 4, 20), {
      totalWithInterest: 120000,
      installmentAmount: 30000,
    });

    // Purchase Dec 20 (before closing 25), dueDay 5 -> Jan 5 next year
    const beforeClose = new Date(2026, 11, 20, 12, 0, 0);
    const dueBefore = new Date(creditCards.computeFirstCardDueDate(beforeClose, 25, 5));
    assert.equal(dueBefore.getFullYear(), 2027);
    assert.equal(dueBefore.getMonth(), 0);
    assert.equal(dueBefore.getDate(), 5);

    // Purchase Dec 27 (after closing 25), dueDay 5 -> Feb 5 next year
    const afterClose = new Date(2026, 11, 27, 12, 0, 0);
    const dueAfter = new Date(creditCards.computeFirstCardDueDate(afterClose, 25, 5));
    assert.equal(dueAfter.getFullYear(), 2027);
    assert.equal(dueAfter.getMonth(), 1);
    assert.equal(dueAfter.getDate(), 5);
  });

  it('proyecta cuotas del mes en calculateCashFlowForecast y utilización de tarjeta', () => {
    const card = {
      id: 'cc1',
      name: 'Visa Gold',
      bank: 'Galicia',
      brand: 'visa',
      closingDay: 25,
      dueDay: 10,
      creditLimit: 500000,
      currency: 'ARS',
      createdAt: 1,
    };
    const now = new Date(2026, 11, 9, 12, 0, 0);
    const plans = [
      {
        id: 'p1',
        cardId: 'cc1',
        description: 'Monitor 4K',
        totalAmount: 300000,
        installmentsCount: 3,
        paidInstallments: 1,
        firstDueDate: new Date(2026, 10, 10, 12, 0, 0).getTime(),
        createdAt: 1,
      },
    ];

    const stats = creditCards.calculateCardUtilization(card, plans, now);
    assert.equal(stats.committedTotal, 200000);
    assert.equal(stats.availableLimit, 300000);
    assert.equal(stats.currentMonthStatementTotal, 100000);
    assert.equal(stats.pendingCurrentCyclePlans.length, 1);

    const forecast = cashFlow.calculateCashFlowForecast({
      transactions: [{ id: 't1', type: 'ingreso', amount: 400000, date: now.getTime(), description: 'Sueldo' }],
      accounts: [],
      recurring: [],
      creditCards: [card],
      installmentPlans: plans,
      now,
    });
    assert.equal(forecast.remainingCardInstallments, 100000);
    assert.equal(forecast.totalCommittedObligations, 100000);
    assert.equal(forecast.projectedMonthEndBalance, 300000);
  });
});

describe('Clarity Ola 2 — Recurrentes (2.3), Lector IA (4.2), Deseos (5.1) y Bóveda PIN (6.1)', () => {
  it('calcula próximas fechas para las 5 cadencias soportadas', () => {
    const start = new Date(2026, 0, 10, 12, 0, 0).getTime();
    assert.equal(new Date(recurringEngine.computeNextRecurringDate(start, 'semanal')).getDate(), 17);
    assert.equal(new Date(recurringEngine.computeNextRecurringDate(start, 'quincenal')).getDate(), 24);
    assert.equal(new Date(recurringEngine.computeNextRecurringDate(start, 'mensual')).getMonth(), 1);
    assert.equal(new Date(recurringEngine.computeNextRecurringDate(start, 'bimestral')).getMonth(), 2);
    assert.equal(new Date(recurringEngine.computeNextRecurringDate(start, 'anual')).getFullYear(), 2027);
  });

  it('estima tiempo de lectura y detecta idioma inglés vs español', () => {
    const words300 = Array.from({ length: 300 }, () => 'palabra').join(' ');
    assert.equal(textUtils.estimateReadingTimeMinutes([words300]), 2);
    assert.equal(textUtils.estimateReadingTimeMinutes([]), 0);

    assert.equal(
      textUtils.looksLikeEnglishText('The new release updates how developers build apps with this framework'),
      true
    );
    assert.equal(
      textUtils.looksLikeEnglishText('La nueva actualización mejora el rendimiento del sistema en español para los usuarios'),
      false
    );
  });

  it('parsea precios de ofertas y evalúa impacto en regla 50/30/20', () => {
    assert.equal(wishlistBudget.parseDealPriceToArs('$ 149.999,50'), 150000);
    assert.equal(wishlistBudget.parseDealPriceToArs('US$ 100', 1450), 145000);
    assert.equal(wishlistBudget.parseDealPriceToArs('Comparativa en tiendas'), 0);

    const fits = wishlistBudget.evaluateWishlistImpact503020({
      itemPrice: 50000,
      monthlyIncome: 1000000,
      monthlyWantsSpent: 0,
    });
    assert.equal(fits.verdict, 'fits');
    assert.equal(fits.wantsBudget, 300000);

    const tight = wishlistBudget.evaluateWishlistImpact503020({
      itemPrice: 250000,
      monthlyIncome: 1000000,
      monthlyWantsSpent: 20000,
    });
    assert.equal(tight.verdict, 'tight');

    const exceeds = wishlistBudget.evaluateWishlistImpact503020({
      itemPrice: 400000,
      monthlyIncome: 1000000,
      monthlyWantsSpent: 150000,
    });
    assert.equal(exceeds.verdict, 'exceeds');
    assert.equal(exceeds.monthsNeeded, 2);

    const noInc = wishlistBudget.evaluateWishlistImpact503020({
      itemPrice: 100000,
      monthlyIncome: 0,
      monthlyWantsSpent: 0,
    });
    assert.equal(noInc.verdict, 'no_income');
  });

  it('genera hash salted SHA-256 para PIN de Bóveda y rechaza entradas inválidas', async () => {
    await assert.rejects(() => vaultSecurity.createVaultPinCredentials('12'));
    await assert.rejects(() => vaultSecurity.createVaultPinCredentials('abcd'));

    const creds = await vaultSecurity.createVaultPinCredentials('258096');
    assert.equal(creds.pinHash.length, 64);
    assert.ok(creds.pinSalt.length >= 16);

    assert.equal(await vaultSecurity.verifyVaultPin('258096', creds), true);
    assert.equal(await vaultSecurity.verifyVaultPin('999999', creds), false);

    const sanitized = vaultSecurity.sanitizeVaultSecurityConfig({
      pinHash: 'bad-hash',
      autoLockMinutes: 999,
      lockOnTabHide: false,
    });
    assert.equal(sanitized.pinHash, undefined);
    assert.equal(sanitized.autoLockMinutes, 15);
    assert.equal(sanitized.lockOnTabHide, false);
  });
});
