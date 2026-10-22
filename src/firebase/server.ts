import { initializeApp, getApps, getApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { credential } from 'firebase-admin';

// IMPORTANT: Never share this file with the client.
// It contains sensitive credentials.

const firebaseConfig = {
  credential: credential.applicationDefault(),
  projectId: 'clarity-d5e76',
};

let app: App;
if (!getApps().length) {
  app = initializeApp(firebaseConfig);
} else {
  app = getApp();
}

const db: Firestore = getFirestore(app);
const adminAuth: Auth = getAuth(app);

export { db, adminAuth };
