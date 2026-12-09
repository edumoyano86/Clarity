import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, TrendingDown, Wallet, BookUser } from "lucide-react";
import { usePrivacy } from "@/context/privacy-context";
import { useUserPreferences } from "@/context/user-preferences-context";

type SummaryCardsProps = {
  totalIngresos: number;
  totalGastos: number;
  balance: number;
  cuentasPorPagar: number;
  periodoLabel: string;
  totalInversiones?: number;
};

export function SummaryCards({ totalIngresos, totalGastos, balance, cuentasPorPagar, periodoLabel, totalInversiones = 0 }: SummaryCardsProps) {
  const { mask } = usePrivacy();
  const { formatPreferred, preferredCurrency, dollarLabel, dollarRate } = useUserPreferences();
  const patrimonioNeto = balance + totalInversiones - cuentasPorPagar;
  
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Ingresos Totales</CardTitle>
          <TrendingUp className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{mask(formatPreferred(totalIngresos))}</div>
          <p className="text-xs text-muted-foreground">{periodoLabel}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Gastos Totales</CardTitle>
          <TrendingDown className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{mask(formatPreferred(totalGastos))}</div>
           <p className="text-xs text-muted-foreground">{periodoLabel}</p>
        </CardContent>
      </Card>
        <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Cuentas por Pagar</CardTitle>
          <BookUser className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{mask(formatPreferred(cuentasPorPagar))}</div>
          <p className="text-xs text-muted-foreground">Total de deudas pendientes</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Balance & Patrimonio</CardTitle>
          <Wallet className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className={`text-2xl font-bold ${balance >= 0 ? 'text-green-600' : 'text-destructive'}`}>
            {mask(formatPreferred(balance))}
          </div>
          <p className="text-xs text-muted-foreground">
            {totalInversiones > 0 ? (
              <span>Patrimonio Neto: <strong className="text-foreground">{mask(formatPreferred(patrimonioNeto))}</strong></span>
            ) : (
              'Liquidez total (histórica)'
            )}
            {preferredCurrency !== 'ARS' && (
              <span className="block text-[10px] opacity-80 mt-0.5">
                Ref. {dollarLabel}: ${dollarRate.toLocaleString('es-AR')}
              </span>
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
