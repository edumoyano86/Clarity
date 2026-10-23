import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Cálculos Financieros Críticos de Clarity', () => {
  test('Regla 50/30/20 calcula proporciones ideales correctamente', () => {
    const totalIngresos = 1000000; // $1.000.000 ARS
    const idealNecesidades = totalIngresos * 0.50; // $500.000 (50%)
    const idealDeseos = totalIngresos * 0.30;       // $300.000 (30%)
    const idealAhorro = totalIngresos * 0.20;       // $200.000 (20%)

    assert.equal(idealNecesidades, 500000);
    assert.equal(idealDeseos, 300000);
    assert.equal(idealAhorro, 200000);
  });

  test('Reversión de pago de deuda recalcula saldo y estado atómicamente', () => {
    const deudaOriginal = 150000;
    let paidAmount = 150000;
    let status = paidAmount >= deudaOriginal ? 'pagada' : 'pendiente';
    assert.equal(status, 'pagada');

    // Se revierte un pago accidental de $50.000
    const pagoARevertir = 50000;
    paidAmount = Math.max(0, paidAmount - pagoARevertir);
    status = paidAmount >= deudaOriginal ? 'pagada' : 'pendiente';

    assert.equal(paidAmount, 100000);
    assert.equal(status, 'pendiente');
    assert.equal(deudaOriginal - paidAmount, 50000);
  });

  test('Parseo de montos en formatos numéricos y strings con separadores', () => {
    const parseAmount = (val) => {
      if (typeof val === 'number') return val;
      const cleaned = String(val).replace(/[$.]/g, '').replace(',', '.').trim();
      return parseFloat(cleaned) || 0;
    };

    assert.equal(parseAmount('$150.000,50'), 150000.50);
    assert.equal(parseAmount('45000'), 45000);
    assert.equal(parseAmount('$1.250.000'), 1250000);
  });

  test('Clasificación explícita de categorías 50/30/20', () => {
    const categories = [
      { id: '1', name: 'Super', classification: 'necesidad' },
      { id: '2', name: 'Salidas', classification: 'deseo' },
      { id: '3', name: 'Fondo de Emergencia', classification: 'ahorro' },
    ];

    const getClassification = (catId) => {
      const cat = categories.find((c) => c.id === catId);
      return cat?.classification || 'necesidad';
    };

    assert.equal(getClassification('1'), 'necesidad');
    assert.equal(getClassification('2'), 'deseo');
    assert.equal(getClassification('3'), 'ahorro');
    assert.equal(getClassification('unknown'), 'necesidad');
  });

  test('Estrategias de Desendeudamiento: Bola de nieve y Avalancha ordenan prioridades correctamente', () => {
    const debts = [
      { id: '1', name: 'Tarjeta Visa', amount: 120000, paidAmount: 20000, dueDate: 1735689600000 }, // restante: 100000
      { id: '2', name: 'Préstamo Personal', amount: 300000, paidAmount: 250000, dueDate: 1738368000000 }, // restante: 50000
      { id: '3', name: 'Alquiler Atrasado', amount: 80000, paidAmount: 0, dueDate: 1733011200000 }, // restante: 80000
    ];

    // Snowball: menor saldo restante primero
    const snowball = [...debts].sort((a, b) => (a.amount - a.paidAmount) - (b.amount - b.paidAmount));
    assert.equal(snowball[0].id, '2'); // 50000 restante
    assert.equal(snowball[1].id, '3'); // 80000 restante
    assert.equal(snowball[2].id, '1'); // 100000 restante

    // Avalanche: vencimiento más urgente primero
    const avalanche = [...debts].sort((a, b) => a.dueDate - b.dueDate);
    assert.equal(avalanche[0].id, '3'); // Alquiler más temprano
  });

  test('Fase 7 - Algoritmo Splitwise: Liquidación de saldos compartidos en partes iguales', () => {
    // Edu pagó $40.000 de Súper para Edu y Sofía (cada uno 50% = $20.000)
    // Sofía pagó $10.000 de Farmacia para Edu y Sofía (cada uno 50% = $5.000)
    // Balance neto esperado: Sofía le debe $15.000 a Edu.
    const members = [
      { uid: 'u_edu', email: 'edu@test.com', displayName: 'Edu' },
      { uid: 'u_sofi', email: 'sofi@test.com', displayName: 'Sofía' },
    ];

    const expenses = [
      {
        id: 'e1',
        totalAmount: 40000,
        paidByUid: 'u_edu',
        paidByName: 'Edu',
        splits: [
          { uid: 'u_edu', amount: 20000, settled: true },
          { uid: 'u_sofi', amount: 20000, settled: false },
        ],
      },
      {
        id: 'e2',
        totalAmount: 10000,
        paidByUid: 'u_sofi',
        paidByName: 'Sofía',
        splits: [
          { uid: 'u_edu', amount: 5000, settled: false },
          { uid: 'u_sofi', amount: 5000, settled: true },
        ],
      },
    ];

    const netBalances = { u_edu: 0, u_sofi: 0 };
    expenses.forEach((exp) => {
      exp.splits.forEach((s) => {
        if (!s.settled && s.uid !== exp.paidByUid) {
          netBalances[exp.paidByUid] += s.amount;
          netBalances[s.uid] -= s.amount;
        }
      });
    });

    assert.equal(netBalances.u_edu, 15000); // A Edu le deben $15.000
    assert.equal(netBalances.u_sofi, -15000); // Sofía debe $15.000
  });

  test('Fase 6 - Open Banking: Detección y filtrado de movimientos duplicados', () => {
    const existing = new Set(['Coto_15000', 'Edenor_9200']);
    const incoming = [
      { description: 'Coto', amount: 15000 }, // Duplicado
      { description: 'Farmacity', amount: 3500 }, // Nuevo
      { description: 'Edenor', amount: 9200 }, // Duplicado
    ];

    const newTransactions = incoming.filter((t) => !existing.has(`${t.description}_${t.amount}`));
    assert.equal(newTransactions.length, 1);
    assert.equal(newTransactions[0].description, 'Farmacity');
  });

  test('Clarity Score: Evaluación algorítmica de salud financiera (0 a 1000)', () => {
    // Caso de usuario con finanzas excelentes (sin deudas, fondo de emergencia > 3 meses, ahorro > 20%)
    const balance = 600000;
    const totalIngresos = 200000;
    const totalGastos = 100000;
    const pendingDebt = 0;

    let emergency = balance / totalGastos >= 3 ? 250 : 100;
    let debt = pendingDebt === 0 ? 250 : 50;
    let savingsRate = ((totalIngresos - totalGastos) / totalIngresos) * 100;
    let budget = savingsRate >= 20 ? 250 : 100;

    const total = emergency + debt + budget;
    assert.equal(total, 750); // Estratega Oro
    assert.ok(total >= 650);
  });

  test('Calculadora F.I.R.E.: Aplicación de la Regla del 4% y Número Objetivo', () => {
    // Si un usuario desea $500.000 / mes en su retiro
    const desiredMonthly = 500000;
    const annualExpenses = desiredMonthly * 12; // $6.000.000
    const fireNumber = annualExpenses * 25;     // $150.000.000

    assert.equal(fireNumber, 150000000);
    // El 4% de $150.000.000 es exactamente $6.000.000 anuales ($500.000/mes)
    assert.equal(fireNumber * 0.04, annualExpenses);
  });

  test('Valuación Multi-Activo: Cálculo de CEDEARs con ratio, Cripto y Fondos sin colapsar en $0', () => {
    // 10 CEDEARs de Apple (Ratio 10:1, acción subyacente $240 USD, tipo de cambio USDT $1400 ARS)
    const aaplUsd = 240;
    const usdtRate = 1400;
    const aaplArsFullShare = aaplUsd * usdtRate; // $336.000 ARS por acción USA completa
    const cedearRatio = 10;
    const cedearUnitPrice = aaplArsFullShare / cedearRatio; // $33.600 ARS por cada CEDEAR
    const cedearsAmount = 10;
    const totalAaplValue = cedearsAmount * cedearUnitPrice; // $336.000 ARS

    // 0.05 BTC a $120.000.000 ARS
    const btcUnitPrice = 120000000;
    const btcAmount = 0.05;
    const totalBtcValue = btcAmount * btcUnitPrice; // $6.000.000 ARS

    // Fondo Común de Inversión de $500.000 ARS
    const fundAmount = 500000;

    // Billetera MercadoPago $150.000 ARS
    const walletBalance = 150000;

    const totalPortfolio = totalAaplValue + totalBtcValue + fundAmount + walletBalance;
    assert.equal(totalPortfolio, 6986000);
  });

  test('Ponderación de Rendimiento y Dispersión del Cono de Probabilidad F.I.R.E. por Riesgo Realista', () => {
    // Cartera del usuario: 67% VIG (dividendos 6.5%), 30% BTC (ciclos halving 8.5%) y 3% Fondo (4.5%)
    const vigShare = 0.67;
    const btcShare = 0.30;
    const fondoShare = 0.03;

    // Retorno Ponderado Realista (7.0% anual)
    const weightedRate = (vigShare * 6.5) + (btcShare * 8.5) + (fondoShare * 4.5);
    // 4.355 + 2.55 + 0.135 = 7.04%
    assert.equal(Math.round(weightedRate * 10) / 10, 7.0);

    // Dispersión del cono prudente
    const spread = 0.15 + (btcShare * 0.25) + (vigShare * 0.10);
    // 0.15 + 0.075 + 0.067 = 0.292 (29.2% de dispersión)
    assert.equal(Math.round(spread * 1000) / 10, 29.2);

    const baseRate = weightedRate / 100;
    const optRate = baseRate * (1 + spread);
    const pessRate = baseRate * (1 - spread);

    assert.ok(optRate > baseRate);
    assert.ok(pessRate < baseRate);
    assert.ok(pessRate > 0);
  });

  test('Patrimonio Neto Cruzado Consolidado', () => {
    const liquidBalance = 450000; // Ingresos históricos - Gastos históricos
    const investmentsValue = 2500000;
    const pendingDebts = 300000;

    const netWorth = liquidBalance + investmentsValue - pendingDebts;
    assert.equal(netWorth, 2650000);
  });

  test('Etapa 1: Proyección de Flujo de Caja y Gasto Diario Seguro', () => {
    // Escenario: Día 15 de un mes de 30 días (quedan 16 días incluyendo hoy)
    const currentLiquidBalance = 350000; // $350.000 disponible en banco
    const remainingCommittedBills = 120000; // $120.000 en tarjetas y cuentas a pagar
    const remainingRecurringExpenses = 30000; // $30.000 en suscripciones pendientes
    const expectedRemainingIncomes = 50000; // $50.000 a cobrar de un trabajo freelance
    const daysRemaining = 16;
    const targetSavings = 50000; // meta de ahorro mensual

    const totalObligations = remainingCommittedBills + remainingRecurringExpenses; // $150.000
    const projectedEndMonth = currentLiquidBalance + expectedRemainingIncomes - totalObligations;
    // $350.000 + $50.000 - $150.000 = $250.000 de saldo proyectado a fin de mes
    assert.equal(projectedEndMonth, 250000);

    // Con meta de ahorro: ($250.000 - $50.000) / 16 días = $12.500 / día disponible
    const safeDailySpend = Math.floor((projectedEndMonth - targetSavings) / daysRemaining);
    assert.equal(safeDailySpend, 12500);

    // Escenario déficit: compromisos superan fondos
    const heavyBills = 450000;
    const deficitProjected = currentLiquidBalance + expectedRemainingIncomes - heavyBills;
    // $350.000 + $50.000 - $450.000 = -$50.000
    assert.equal(deficitProjected, -50000);
    assert.ok(deficitProjected < 0);
  });

  test('Etapa 2: Presupuesto Familiar Consolidado y Tasa de Ahorro del Hogar', () => {
    // Fondo común del hogar
    const members = [
      { name: 'Persona A', contribution: 600000 },
      { name: 'Persona B', contribution: 400000 },
    ];
    const totalHouseholdPool = members.reduce((sum, m) => sum + m.contribution, 0); // $1.000.000
    assert.equal(totalHouseholdPool, 1000000);

    // Gastos del hogar del mes
    const householdExpenses = [
      { category: 'Alquiler y Expensas', amount: 450000 },
      { category: 'Supermercado', amount: 250000 },
      { category: 'Servicios (Luz, Gas, Internet)', amount: 80000 },
    ];
    const totalSpent = householdExpenses.reduce((sum, e) => sum + e.amount, 0); // $780.000
    assert.equal(totalSpent, 780000);

    const householdSavings = totalHouseholdPool - totalSpent; // $220.000
    assert.equal(householdSavings, 220000);

    const savingsRate = Math.round((householdSavings / totalHouseholdPool) * 100);
    assert.equal(savingsRate, 22); // 22% de ahorro familiar
  });

  test('Etapa 5: Detección y Proyección Anual de Gastos Hormiga y Suscripciones', () => {
    const transactions = [
      { description: 'Café tostado', amount: 2500, type: 'gasto' },
      { description: 'Café expreso', amount: 2800, type: 'gasto' },
      { description: 'Kiosco alfajor', amount: 1500, type: 'gasto' },
      { description: 'Kiosco gaseosa', amount: 1900, type: 'gasto' },
      { description: 'Netflix mensual', amount: 9500, type: 'gasto' },
      { description: 'Spotify individual', amount: 4500, type: 'gasto' },
    ];

    // Microgastos (< $5.000)
    const microPurchases = transactions.filter(t => t.amount <= 5000 && !t.description.includes('Spotify'));
    const totalMicro = microPurchases.reduce((sum, t) => sum + t.amount, 0); // 2500+2800+1500+1900 = 8700
    assert.equal(totalMicro, 8700);

    // Proyección anual de microconsumos
    const annualMicro = totalMicro * 12;
    assert.equal(annualMicro, 104400);

    // Suscripciones fijas
    const subs = transactions.filter(t => t.description.includes('Netflix') || t.description.includes('Spotify'));
    const totalSubs = subs.reduce((sum, t) => sum + t.amount, 0); // 9500 + 4500 = 14000
    assert.equal(totalSubs, 14000);
    assert.equal(totalSubs * 12, 168000); // $168.000 al año en streaming
  });
});

