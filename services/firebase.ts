import { initializeApp, getApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore, initializeFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.FIREBASE_API_KEY,
  authDomain: process.env.FIREBASE_AUTH_DOMAIN,
  projectId: process.env.FIREBASE_PROJECT_ID,
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.FIREBASE_APP_ID
};

// Validate config
const missingKeys = Object.entries(firebaseConfig)
  .filter(([_, value]) => !value)
  .map(([key]) => key);

if (missingKeys.length > 0) {
  console.error("Firebase Configuration Error: Missing keys:", missingKeys.join(", "));
  console.warn("Ensure .env contains valid Firebase credentials.");
} else {
  console.log("Firebase Configuration: All keys present.");
}

// Singleton pattern for Firebase initialization
// This ensures that the Firebase App is initialized exactly once 
// and that subsequent calls to getAuth/getFirestore use the correctly initialized instance.
const isFirstAppInit = !getApps().length;
const app = isFirstAppInit ? initializeApp(firebaseConfig) : getApp();

// Access the services using the initialized app instance.
// Importing from 'firebase/auth' and 'firebase/firestore' registers these components
// with the core app internally.
export const auth = getAuth(app);

// Prefer long-polling auto-detection in browser/dev environments where
// default WebChannel streams can fail behind proxies/extensions.
export const firestore = isFirstAppInit
  ? initializeFirestore(app, { experimentalAutoDetectLongPolling: true })
  : getFirestore(app);