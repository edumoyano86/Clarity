

export type CategoryClassification = 'necesidad' | 'deseo' | 'ahorro';

export type Categoria = {
  id: string;
  name: string;
  icono: string; 
  budget?: number;
  classification?: CategoryClassification;
};

export type BudgetAlertSummary = {
  categoryName: string;
  spent: number;
  budget: number;
  percentage: number;
  status: 'warning' | 'danger';
  remaining: number;
};

export type WalletType = 'efectivo' | 'banco' | 'fintech' | 'cripto';

export type WalletAccount = {
  id: string;
  name: string;
  type: WalletType;
  balance: number;
  currency?: string;
};

export type NativeCurrency = 'ARS' | 'USD' | 'EUR' | 'USDT';

export type Transaction = {
  id: string;
  type: 'ingreso' | 'gasto' | 'pago';
  amount: number;
  date: number; // timestamp
  description: string;
  categoryId?: string; // Solo para gastos
  accountId?: string; // Para pagos, el ID de la cuenta que salda
  walletId?: string; // Billetera o cuenta de origen/destino
  currency?: NativeCurrency;
  notes?: string;
};

export type Gasto = Transaction & { type: 'gasto' };
export type Ingreso = Transaction & { type: 'ingreso' };

export type Account = {
    id: string;
    name: string;
    amount: number;
    dueDate: number; // timestamp
    status: 'pendiente' | 'pagada';
    paidAmount: number;
};

export type Appointment = {
  id: string;
  title: string;
  date: number; // timestamp
  notes?: string;
  userId: string;
};

export type Note = {
    id: string;
    title: string;
    content: string;
    createdAt: number; // timestamp
    updatedAt: number; // timestamp
};

export type RiskProfile = 'conservador' | 'moderado' | 'agresivo';

export type Investment = {
    id: string; // The unique ID for the investment document in Firestore.
    assetType: 'crypto' | 'stock' | 'fund' | 'plazo_fijo' | 'billetera_remunerada';
    name: string;
    symbol?: string; // e.g., 'BTC', 'AAPL'. Optional for funds.
    amount: number;
    purchaseDate: number; // timestamp
    coinGeckoId?: string; // The unique ID from CoinGecko, e.g., 'bitcoin'. Required for cryptos.
    ratio?: number; // Optional conversion ratio for CEDEARs (default to 1)
    purchasePrice?: number | null; // Optional custom purchase price in ARS
    tna?: number; // Tasa Nominal Anual (%) for fixed income / remunerated wallets / funds
    maturityDate?: number; // Optional maturity timestamp (e.g. Plazo Fijo)
    targetPrice?: number | null; // Price alert target in asset native currency
    alertDirection?: 'above' | 'below';
    realizedPnlArs?: number;
    totalDividendsArs?: number;
};

export type InvestmentTrade = {
    id: string;
    investmentId: string;
    assetName: string;
    symbol?: string;
    assetType: Investment['assetType'];
    amount: number;
    sellUnitPriceArs: number;
    costBasisUnitArs: number;
    totalProceedsArs: number;
    realizedPnlArs: number;
    date: number;
};

export type InvestmentDividend = {
    id: string;
    investmentId?: string;
    assetName: string;
    symbol?: string;
    amountArs: number;
    kind: 'dividendo' | 'renta' | 'interes';
    date: number;
    notes?: string;
};

// For Price APIs
export type PriceData = {
  [symbolOrId: string]: {
    price: number;
  };
};

export type PortfolioDataPoint = {
    date: number;
    value: number | null;
};

// Map<asset symbol or coinGeckoId, Map<date string 'yyyy-MM-dd', price>>
export type PriceHistory = Map<string, Map<string, number>>;

export type PriorityLevel = 'alta' | 'media' | 'baja';

export type WishlistItem = {
  id: string;
  title: string;
  estimatedPrice: number;
  priority: PriorityLevel;
  category?: string;
  url?: string;
  notes?: string;
  completed: boolean;
  completedAt?: number | null;
  createdAt: number;
};

export type SavingsGoal = {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  currency?: NativeCurrency;
  deadline?: string;
  createdAt?: number;
};

export type RecurringTransaction = {
  id: string;
  description: string;
  amount: number;
  type: 'ingreso' | 'gasto';
  cadence: 'semanal' | 'quincenal' | 'mensual' | 'bimestral' | 'anual';
  nextDate: number;
  categoryId?: string;
  walletId?: string;
  active?: boolean;
};

export type CreditCardBrand = 'visa' | 'mastercard' | 'amex' | 'cabal' | 'naranja' | 'otra';

export type CreditCard = {
  id: string;
  name: string;
  bank: string;
  brand: CreditCardBrand;
  closingDay: number;
  dueDay: number;
  creditLimit: number;
  currency: 'ARS' | 'USD';
  last4?: string;
  createdAt: number;
};

export type InstallmentPlan = {
  id: string;
  cardId: string;
  description: string;
  totalAmount: number;
  installmentsCount: number;
  paidInstallments: number;
  interestRatePercent?: number;
  firstDueDate: number;
  categoryId?: string;
  currency?: 'ARS' | 'USD';
  createdAt: number;
};

export type ScheduledInstallment = {
  planId: string;
  cardId: string;
  cardName: string;
  description: string;
  installmentNumber: number;
  totalInstallments: number;
  amount: number;
  dueDate: number;
  isPaid: boolean;
};

// ==========================================
// CONTROL FINANCIERO Y FLUJO DE CAJA (ETAPA 1)
// ==========================================
export type CashFlowStatus = 'surplus' | 'tight' | 'danger';

export type CashFlowForecast = {
  currentLiquidBalance: number;
  expectedRemainingIncomes: number;
  remainingCommittedBills: number;
  remainingRecurringExpenses: number;
  remainingCardInstallments?: number;
  totalCommittedObligations: number;
  projectedMonthEndBalance: number;
  daysRemainingInMonth: number;
  safeDailySpend: number;
  status: CashFlowStatus;
  statusMessage: string;
  targetSavings: number;
  isProjectedDeficit: boolean;
};

// ==========================================
// AUDITOR DE GASTOS HORMIGA Y FUGAS (ETAPA 5)
// ==========================================
export type MoneyLeakCategory = 'kiosco_snacks' | 'delivery_fastfood' | 'coffee_cafeteria' | 'rides_uber' | 'subscriptions' | 'micro_purchases';

export type MoneyLeakItem = {
  id: string;
  title: string;
  category: MoneyLeakCategory;
  categoryLabel: string;
  icon: string;
  count30d: number;
  monthlyTotal: number;
  annualProjected: number;
  isSubscription: boolean;
  frequencyDescription: string;
  savingsSuggestion: string;
  detectedTransactions: {
    description: string;
    amount: number;
    date: number;
  }[];
};

// ==========================================
// FASE 6: OPEN BANKING Y CONEXIONES EXTERNAS
// ==========================================
export type FinancialInstitutionType = 'bank' | 'wallet' | 'crypto';

export type ConnectedInstitution = {
  id: string;
  name: string;
  provider: 'mercadopago' | 'galicia' | 'santander' | 'brubank' | 'uala' | 'binance' | 'lemon';
  type: FinancialInstitutionType;
  accountMask: string;
  status: 'connected' | 'syncing' | 'error' | 'disconnected';
  lastSyncAt: number;
  estimatedBalance: number;
  currency: string;
  syncedTransactionsCount: number;
};

// ==========================================
// FASE 7: FINANZAS COMPARTIDAS (MODO HOGAR)
// ==========================================
export type SharedSpaceMember = {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin' | 'member';
  avatarUrl?: string;
};

export type SharedSpace = {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  members: SharedSpaceMember[];
  memberUids?: string[];
  createdAt: number;
};

export type SharedExpense = {
  id: string;
  spaceId: string;
  description: string;
  totalAmount: number;
  paidByUid: string;
  paidByName: string;
  splitType: 'equal' | 'custom';
  splits: {
    uid: string;
    amount: number;
    settled: boolean;
  }[];
  date: number;
  categoryId?: string;
};

export type CrossBalance = {
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  amount: number;
};

// ==========================================
// FASE 8: CENTRO PROACTIVO DE NOTIFICACIONES
// ==========================================
export type NotificationType = 'debt_due' | 'budget_warning' | 'recurring_charge' | 'bot_event';

export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  date: number;
  read: boolean;
  actionUrl?: string;
  priority?: 'high' | 'normal';
};

