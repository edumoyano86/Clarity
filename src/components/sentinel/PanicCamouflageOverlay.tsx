'use client';

import React from 'react';

export interface PanicCamouflageOverlayProps {
  onDismiss: () => void;
}

export function PanicCamouflageOverlay({ onDismiss }: PanicCamouflageOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-[9999] bg-white text-zinc-900 flex flex-col font-sans select-none animate-fadeIn cursor-default"
      onClick={onDismiss}
    >
      <div className="h-14 border-b border-zinc-200 px-6 flex items-center justify-between bg-zinc-50 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-emerald-600 flex items-center justify-center text-white font-bold text-sm shadow-sm">
            📊
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-800 flex items-center gap-2">
              Planilla Presupuestaria Consolidada Q4 2026.xlsx
              <span className="text-[10px] font-normal px-2 py-0.5 rounded bg-zinc-200 text-zinc-700">
                Solo lectura
              </span>
            </h2>
            <p className="text-[11px] text-zinc-500">
              Guardado automáticamente en Google Drive &bull; Última edición hace 2 minutos
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-medium">
            ✓ Sincronizado
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            className="px-3.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-all cursor-pointer shadow-md"
            title="Presiona Esc o haz clic para volver"
          >
            Volver a Sentinel (Esc)
          </button>
        </div>
      </div>

      <div className="flex-1 p-6 overflow-auto bg-zinc-100 font-mono text-xs space-y-4">
        <div className="bg-white rounded-xl border border-zinc-200 p-6 shadow-sm space-y-4 max-w-5xl mx-auto">
          <div className="flex justify-between items-center border-b pb-4">
            <div>
              <h3 className="font-bold text-base text-zinc-800 font-sans tracking-tight">
                AUDITORÍA FINANCIERA &bull; BALANCE GENERAL 2026
              </h3>
              <p className="text-zinc-500 font-sans text-xs">
                Sistema Clarity v2.4 &bull; Reporte oficial de flujo de caja
              </p>
            </div>
            <div className="text-right font-sans text-xs text-zinc-500">
              <span>Período: Noviembre 2026</span>
              <div className="text-emerald-600 font-semibold text-sm font-mono">+12.4% vs Mes Anterior</div>
            </div>
          </div>

          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b text-zinc-500 text-[11px] uppercase tracking-wider">
                <th className="py-2.5">Ref.</th>
                <th className="py-2.5">Centro de Costo / Concepto</th>
                <th className="py-2.5">Regla 50/30/20</th>
                <th className="py-2.5 text-right">Presupuesto</th>
                <th className="py-2.5 text-right">Ejecutado</th>
                <th className="py-2.5 text-right">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-700">
              <tr>
                <td className="py-2.5 text-zinc-400">#081</td>
                <td className="py-2.5 font-medium">Honorarios Profesionales / Salario</td>
                <td className="py-2.5 text-blue-600 font-sans font-medium">Ingresos</td>
                <td className="py-2.5 text-right">$1.800.000</td>
                <td className="py-2.5 text-right font-semibold text-emerald-600">+$1.850.000</td>
                <td className="py-2.5 text-right text-emerald-600 font-sans text-[11px]">Auditado</td>
              </tr>
              <tr>
                <td className="py-2.5 text-zinc-400">#082</td>
                <td className="py-2.5 font-medium">Vivienda, Servicios Básicos e Internet</td>
                <td className="py-2.5 text-amber-600 font-sans font-medium">50% Necesidades</td>
                <td className="py-2.5 text-right">$450.000</td>
                <td className="py-2.5 text-right font-semibold text-rose-600">-$420.000</td>
                <td className="py-2.5 text-right text-zinc-500 font-sans text-[11px]">Pagado</td>
              </tr>
              <tr>
                <td className="py-2.5 text-zinc-400">#083</td>
                <td className="py-2.5 font-medium">Alimentos, Salud y Seguros Médicos</td>
                <td className="py-2.5 text-amber-600 font-sans font-medium">50% Necesidades</td>
                <td className="py-2.5 text-right">$300.000</td>
                <td className="py-2.5 text-right font-semibold text-rose-600">-$285.000</td>
                <td className="py-2.5 text-right text-zinc-500 font-sans text-[11px]">En orden</td>
              </tr>
              <tr>
                <td className="py-2.5 text-zinc-400">#084</td>
                <td className="py-2.5 font-medium">Aporte Cartera Indexada S&P 500</td>
                <td className="py-2.5 text-purple-600 font-sans font-medium">20% Inversión F.I.R.E.</td>
                <td className="py-2.5 text-right">$350.000</td>
                <td className="py-2.5 text-right font-semibold text-blue-600">+$370.000</td>
                <td className="py-2.5 text-right text-blue-600 font-sans text-[11px]">Liquidado</td>
              </tr>
            </tbody>
          </table>

          <div className="pt-4 border-t border-zinc-200 text-[11px] text-zinc-400 flex justify-between items-center font-sans">
            <span>Certificado de auditoría financiera generado por Clarity Platform.</span>
            <span className="text-zinc-600 font-medium">
              Haz clic en cualquier punto o presiona [Esc] para regresar.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
