import { SharedSpace, SharedExpense, CrossBalance, SharedSpaceMember } from './definitions';
import {
  Firestore,
  arrayUnion,
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

/**
 * Genera un código de invitación legible (ej: HOGAR-7491)
 */
export function generateInviteCode(prefix: string = 'HOGAR'): string {
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${randomDigits}`;
}

/**
 * Crea un nuevo espacio compartido
 */
export async function createSharedSpace(
  firestore: Firestore,
  user: { uid: string; email?: string | null; displayName?: string | null; photoURL?: string | null },
  name: string
): Promise<SharedSpace> {
  const spacesCol = collection(firestore, 'sharedSpaces');
  const spaceDocRef = doc(spacesCol);
  const inviteCode = generateInviteCode();

  const newMember: SharedSpaceMember = {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email?.split('@')[0] || 'Usuario',
    role: 'admin',
    ...(user.photoURL ? { avatarUrl: user.photoURL } : {}),
  };

  const newSpace: SharedSpace = {
    id: spaceDocRef.id,
    name: name.trim() || 'Hogar / Pareja',
    inviteCode,
    createdBy: user.uid,
    members: [newMember],
    memberUids: [user.uid],
    createdAt: Date.now(),
  };

  await setDoc(spaceDocRef, newSpace);

  // Registro de invitación por código exacto para permitir unirse sin listar todos los espacios
  await setDoc(doc(firestore, 'sharedSpaceInvites', inviteCode), {
    spaceId: spaceDocRef.id,
    inviteCode,
    name: newSpace.name,
    createdBy: user.uid,
    createdAt: newSpace.createdAt,
  });

  // Vincular referencia en el perfil del usuario
  await setDoc(
    doc(firestore, 'users', user.uid, 'userSpaces', spaceDocRef.id),
    { spaceId: spaceDocRef.id, name: newSpace.name, joinedAt: Date.now() }
  );

  return newSpace;
}

/**
 * Unirse a un espacio compartido existente mediante código de invitación
 */
export async function joinSharedSpaceWithCode(
  firestore: Firestore,
  user: { uid: string; email?: string | null; displayName?: string | null; photoURL?: string | null },
  inviteCode: string
): Promise<SharedSpace> {
  const cleanCode = inviteCode.trim().toUpperCase();
  if (!cleanCode) {
    throw new Error('Ingresa un código de invitación válido.');
  }

  const inviteSnap = await getDoc(doc(firestore, 'sharedSpaceInvites', cleanCode));
  if (!inviteSnap.exists()) {
    throw new Error('Código de invitación inválido o no encontrado.');
  }

  const inviteData = inviteSnap.data() as { spaceId?: string; name?: string };
  if (!inviteData?.spaceId) {
    throw new Error('La invitación está incompleta o expirada.');
  }

  const spaceDocRef = doc(firestore, 'sharedSpaces', inviteData.spaceId);
  const newMember: SharedSpaceMember = {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email?.split('@')[0] || 'Usuario',
    role: 'member',
    ...(user.photoURL ? { avatarUrl: user.photoURL } : {}),
  };

  await updateDoc(spaceDocRef, {
    members: arrayUnion(newMember),
    memberUids: arrayUnion(user.uid),
    lastJoinInviteCode: cleanCode,
  });

  const joinedSnap = await getDoc(spaceDocRef);
  const spaceData = joinedSnap.exists()
    ? (joinedSnap.data() as SharedSpace)
    : ({
        id: inviteData.spaceId,
        name: inviteData.name || 'Espacio Compartido',
        inviteCode: cleanCode,
        createdBy: '',
        members: [newMember],
        memberUids: [user.uid],
        createdAt: Date.now(),
      } satisfies SharedSpace);

  // Guardar en el usuario
  await setDoc(
    doc(firestore, 'users', user.uid, 'userSpaces', inviteData.spaceId),
    { spaceId: inviteData.spaceId, name: spaceData.name, joinedAt: Date.now() }
  );

  return spaceData;
}

/**
 * Registra un gasto compartido y calcula la división
 */
export async function addSharedExpense(
  firestore: Firestore,
  space: SharedSpace,
  params: {
    description: string;
    totalAmount: number;
    paidByUid: string;
    paidByName: string;
    date?: number;
    categoryId?: string;
  }
): Promise<SharedExpense> {
  const expensesCol = collection(firestore, 'sharedSpaces', space.id, 'expenses');
  const expenseDocRef = doc(expensesCol);

  // División equitativa (50/50 o en partes iguales entre los miembros)
  const memberCount = Math.max(space.members.length, 1);
  const splitAmount = Math.round((params.totalAmount / memberCount) * 100) / 100;

  const splits = space.members.map((m) => ({
    uid: m.uid,
    amount: splitAmount,
    settled: m.uid === params.paidByUid, // Quien pagó no se debe a sí mismo
  }));

  const newExpense: SharedExpense = {
    id: expenseDocRef.id,
    spaceId: space.id,
    description: params.description.trim(),
    totalAmount: params.totalAmount,
    paidByUid: params.paidByUid,
    paidByName: params.paidByName,
    splitType: 'equal',
    splits,
    date: params.date || Date.now(),
    categoryId: params.categoryId,
  };

  await setDoc(expenseDocRef, newExpense);
  return newExpense;
}

/**
 * Algoritmo Splitwise: Calcula los saldos netos consolidados entre todos los miembros
 */
export function calculateCrossBalances(
  expenses: SharedExpense[],
  members: SharedSpaceMember[]
): CrossBalance[] {
  // Balance neto por usuario: positivo = le deben dinero, negativo = debe dinero
  const netBalances: Record<string, number> = {};
  const namesMap: Record<string, string> = {};

  members.forEach((m) => {
    netBalances[m.uid] = 0;
    namesMap[m.uid] = m.displayName || m.email;
  });

  expenses.forEach((exp) => {
    // La persona que pagó el total
    if (netBalances[exp.paidByUid] === undefined) {
      netBalances[exp.paidByUid] = 0;
      namesMap[exp.paidByUid] = exp.paidByName;
    }

    // Sumar a quien pagó el total que aún no le han saldado
    exp.splits.forEach((split) => {
      if (!split.settled && split.uid !== exp.paidByUid) {
        netBalances[exp.paidByUid] = (netBalances[exp.paidByUid] || 0) + split.amount;
        netBalances[split.uid] = (netBalances[split.uid] || 0) - split.amount;
      }
    });
  });

  const creditors: { uid: string; amount: number }[] = [];
  const debtors: { uid: string; amount: number }[] = [];

  Object.entries(netBalances).forEach(([uid, balance]) => {
    const rounded = Math.round(balance * 100) / 100;
    if (rounded > 0.01) {
      creditors.push({ uid, amount: rounded });
    } else if (rounded < -0.01) {
      debtors.push({ uid, amount: Math.abs(rounded) });
    }
  });

  const results: CrossBalance[] = [];
  let cIdx = 0;
  let dIdx = 0;

  while (cIdx < creditors.length && dIdx < debtors.length) {
    const creditor = creditors[cIdx];
    const debtor = debtors[dIdx];

    const settledAmount = Math.min(creditor.amount, debtor.amount);
    if (settledAmount > 0.01) {
      results.push({
        fromUid: debtor.uid,
        fromName: namesMap[debtor.uid] || 'Miembro',
        toUid: creditor.uid,
        toName: namesMap[creditor.uid] || 'Miembro',
        amount: settledAmount,
      });
    }

    creditor.amount -= settledAmount;
    debtor.amount -= settledAmount;

    if (creditor.amount <= 0.01) cIdx++;
    if (debtor.amount <= 0.01) dIdx++;
  }

  return results;
}

/**
 * Salda y compensa deudas pendientes entre dos personas
 */
export async function settleCrossDebt(
  firestore: Firestore,
  spaceId: string,
  fromUid: string,
  toUid: string
): Promise<void> {
  const expensesCol = collection(firestore, 'sharedSpaces', spaceId, 'expenses');
  const snap = await getDocs(expensesCol);

  for (const docSnap of snap.docs) {
    const exp = docSnap.data() as SharedExpense;
    if (exp.paidByUid === toUid) {
      let modified = false;
      const updatedSplits = exp.splits.map((s) => {
        if (s.uid === fromUid && !s.settled) {
          modified = true;
          return { ...s, settled: true };
        }
        return s;
      });

      if (modified) {
        await updateDoc(docSnap.ref, { splits: updatedSplits });
      }
    }
  }
}
