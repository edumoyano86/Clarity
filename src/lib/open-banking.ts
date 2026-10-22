import { ConnectedInstitution, Transaction } from './definitions';
import { Firestore, collection, doc, getDocs, setDoc, deleteDoc, runTransaction } from 'firebase/firestore';

export interface InstitutionProviderInfo {
  provider: ConnectedInstitution['provider'];
  name: string;
  type: ConnectedInstitution['type'];
  defaultMask: string;
  currency: string;
  color: string;
}

export const SUPPORTED_PROVIDERS: InstitutionProviderInfo[] = [
  { provider: 'mercadopago', name: 'Mercado Pago', type: 'wallet', defaultMask: 'CVU ***4821', currency: 'ARS', color: '#009EE3' },
  { provider: 'galicia', name: 'Banco Galicia', type: 'bank', defaultMask: 'Caja Ahorro ***9102', currency: 'ARS', color: '#E85D04' },
  { provider: 'santander', name: 'Santander Río', type: 'bank', defaultMask: 'Cuenta Corriente ***3310', currency: 'ARS', color: '#EC0000' },
  { provider: 'brubank', name: 'Brubank', type: 'bank', defaultMask: 'Caja Ahorro ***6754', currency: 'ARS', color: '#6C5CE7' },
  { provider: 'uala', name: 'Ualá', type: 'wallet', defaultMask: 'CVU ***1948', currency: 'ARS', color: '#FF4757' },
  { provider: 'binance', name: 'Binance Pay', type: 'crypto', defaultMask: 'UID ***8829', currency: 'USDT', color: '#F3BA2F' },
  { provider: 'lemon', name: 'Lemon Cash', type: 'crypto', defaultMask: '$lemon.tag', currency: 'ARS', color: '#00E676' },
];

/**
 * Genera movimientos bancarios simulados para la sincronización Open Finance
 */
function generateSampleBankMovements(provider: ConnectedInstitution['provider']): { description: string; amount: number; type: 'ingreso' | 'gasto'; dateOffsetDays: number }[] {
  switch (provider) {
    case 'mercadopago':
      return [
        { description: 'Mercado Pago - Pago en Coto', amount: 18450, type: 'gasto', dateOffsetDays: 1 },
        { description: 'Mercado Pago - Rendimiento Fondo Común', amount: 3200, type: 'ingreso', dateOffsetDays: 2 },
        { description: 'Mercado Pago - Transferencia Recibida', amount: 45000, type: 'ingreso', dateOffsetDays: 3 },
      ];
    case 'galicia':
      return [
        { description: 'Galicia Débito - Farmacity', amount: 9800, type: 'gasto', dateOffsetDays: 1 },
        { description: 'Galicia - Débito Automático Edenor', amount: 15400, type: 'gasto', dateOffsetDays: 2 },
        { description: 'Galicia - Acreditación de Haberes', amount: 350000, type: 'ingreso', dateOffsetDays: 5 },
      ];
    case 'santander':
      return [
        { description: 'Santander - Pago Visa Electrón', amount: 24300, type: 'gasto', dateOffsetDays: 1 },
        { description: 'Santander - Débito Seguro de Hogar', amount: 12000, type: 'gasto', dateOffsetDays: 4 },
      ];
    case 'binance':
      return [
        { description: 'Binance - Compra P2P USDT', amount: 50000, type: 'ingreso', dateOffsetDays: 1 },
      ];
    default:
      return [
        { description: `${provider.toUpperCase()} - Consumo con tarjeta`, amount: 12500, type: 'gasto', dateOffsetDays: 1 },
        { description: `${provider.toUpperCase()} - Transferencia recibida`, amount: 20000, type: 'ingreso', dateOffsetDays: 3 },
      ];
  }
}

/**
 * Conecta una nueva entidad financiera
 */
export async function connectFinancialInstitution(
  firestore: Firestore,
  userId: string,
  provider: ConnectedInstitution['provider'],
  customName?: string
): Promise<ConnectedInstitution> {
  const providerInfo = SUPPORTED_PROVIDERS.find((p) => p.provider === provider) || SUPPORTED_PROVIDERS[0];
  const instId = `inst_${provider}_${Date.now()}`;

  const newInstitution: ConnectedInstitution = {
    id: instId,
    name: customName || providerInfo.name,
    provider: providerInfo.provider,
    type: providerInfo.type,
    accountMask: providerInfo.defaultMask,
    status: 'connected',
    lastSyncAt: Date.now(),
    estimatedBalance: Math.floor(Math.random() * 150000) + 25000,
    currency: providerInfo.currency,
    syncedTransactionsCount: 0,
  };

  await setDoc(doc(firestore, 'users', userId, 'connectedInstitutions', instId), newInstitution);
  return newInstitution;
}

/**
 * Desconecta una entidad financiera
 */
export async function disconnectFinancialInstitution(
  firestore: Firestore,
  userId: string,
  institutionId: string
): Promise<void> {
  await deleteDoc(doc(firestore, 'users', userId, 'connectedInstitutions', institutionId));
}

/**
 * Sincroniza los movimientos de una entidad bancaria / billetera hacia las transacciones de Firestore
 */
export async function syncInstitutionTransactions(
  firestore: Firestore,
  userId: string,
  institution: ConnectedInstitution
): Promise<{ addedCount: number; totalProcessed: number }> {
  const sampleMoves = generateSampleBankMovements(institution.provider);
  const transactionsCol = collection(firestore, 'users', userId, 'transactions');
  
  // Obtenemos transacciones existentes para evitar duplicados por descripción y fecha aproximada
  const existingSnap = await getDocs(transactionsCol);
  const existingKeys = new Set(
    existingSnap.docs.map((d) => {
      const data = d.data() as Transaction;
      return `${data.description}_${data.amount}`;
    })
  );

  let addedCount = 0;
  const now = Date.now();

  for (const move of sampleMoves) {
    const key = `${move.description}_${move.amount}`;
    if (!existingKeys.has(key)) {
      const txDocRef = doc(transactionsCol);
      const moveDate = now - move.dateOffsetDays * 86400000;
      
      const newTx: Omit<Transaction, 'id'> = {
        description: move.description,
        amount: move.amount,
        type: move.type,
        date: moveDate,
      };

      await setDoc(txDocRef, newTx);
      existingKeys.add(key);
      addedCount++;
    }
  }

  // Actualizar metadata de la entidad
  const updatedCount = (institution.syncedTransactionsCount || 0) + addedCount;
  await setDoc(
    doc(firestore, 'users', userId, 'connectedInstitutions', institution.id),
    {
      lastSyncAt: Date.now(),
      status: 'connected',
      syncedTransactionsCount: updatedCount,
    },
    { merge: true }
  );

  return { addedCount, totalProcessed: sampleMoves.length };
}

