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
});

