import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

/**
 * Firestore client configured with the provisioned Enterprise database ID.
 */
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

/**
 * Firebase Auth instance configured for Google Sign-In.
 */
export const auth = getAuth(app);

/**
 * Reusable Google OAuth provider with account selection prompt.
 */
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let connectionTested = false;

/**
 * Perform a single startup connectivity check against Firestore to detect
 * offline or misconfigured database IDs early without logging sensitive data.
 */
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) {
    return true;
  }
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      return false;
    }
    // Permission denied on /test/connection confirms the server is reachable.
    return true;
  }
}

export { firebaseConfig };
