import { initializeApp, getApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.FIREBASE_API_KEY,
  authDomain: process.env.FIREBASE_AUTH_DOMAIN,
  projectId: process.env.FIREBASE_PROJECT_ID,
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.FIREBASE_APP_ID,
};

export const configured = Object.values(firebaseConfig).every(
  (value) => value?.trim() && !/^(YOUR_|replace_|your-)/i.test(value),
);
const app = configured
  ? getApps().length
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;
export const auth = app ? getAuth(app) : null;
export function database() {
  if (!app) throw new Error("Firebase configuration is missing.");
  return getFirestore(app);
}
export function requireAuth() {
  if (!auth) throw new Error("Cloud sign-in is unavailable in this build.");
  return auth;
}
