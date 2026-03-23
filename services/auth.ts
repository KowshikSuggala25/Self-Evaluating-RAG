import { User } from '../types';
import * as db from './db';
import { auth } from './firebase';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut,
  GoogleAuthProvider,
  GithubAuthProvider,
  OAuthProvider,
  signInWithPopup
} from "firebase/auth";

const SESSION_KEY = 'rag_active_session';

/**
 * Verifies credentials against Firebase Auth and retrieves profile from Firestore.
 */
export const loginWithCredentials = async (identifier: string, password: string): Promise<User> => {
  let email = identifier;
  let userRecord: User | undefined;

  if (identifier.includes('@')) {
    // 1. Direct Email Login (Bypasses Firestore query before Auth)
    const userCredential = await signInWithEmailAndPassword(auth, identifier, password);
    userRecord = await db.getUserProfile(userCredential.user.uid);
    
    if (!userRecord) {
      throw new Error("Profile not found for this account.");
    }
  } else {
    // 2. Username Login (Requires 'allow list' permission in Firestore)
    userRecord = await db.findUserByUsername(identifier);
    if (!userRecord || !userRecord.email) {
      throw new Error("Researcher identity not found.");
    }
    email = userRecord.email;
    await signInWithEmailAndPassword(auth, email, password);
  }
  
  // Return the verified Firestore profile
  const sessionUser = { ...userRecord };
  delete sessionUser.password;
  
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
  return sessionUser;
};

/**
 * Creates a new Firebase Auth user and a Firestore profile record.
 */
export const signupUser = async (userData: Omit<User, 'id'>): Promise<User> => {
  if (!userData.email) throw new Error("Email is required for registration.");
  
  // 1. Create entry in Firebase Auth
  const userCredential = await createUserWithEmailAndPassword(auth, userData.email, userData.password || "");
  const uid = userCredential.user.uid;

  // 2. Create profile in Firestore
  const newUser: User = { ...userData, id: uid };
  const registration = await db.registerUserRecord(newUser);
  
  if (!registration.success) {
    // Cleanup auth if DB fails (simple version)
    throw new Error(registration.message);
  }

  const sessionUser = { ...newUser };
  delete sessionUser.password;
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
  return sessionUser;
};

/**
 * Social Login using Firebase Popup providers.
 */
export const socialLogin = async (providerName: 'google' | 'github' | 'apple'): Promise<User> => {
  let provider;
  if (providerName === 'google') provider = new GoogleAuthProvider();
  else if (providerName === 'github') provider = new GithubAuthProvider();
  else provider = new OAuthProvider('apple.com');

  const result = await signInWithPopup(auth, provider);
  const firebaseUser = result.user;

  // Use UID lookup first for social auth to avoid extra query constraints.
  const username = `${providerName}_${firebaseUser.uid.substring(0, 5)}`;
  let userProfile = await db.getUserProfile(firebaseUser.uid);

  if (!userProfile) {
    userProfile = {
      id: firebaseUser.uid,
      name: firebaseUser.displayName || `Researcher ${providerName}`,
      username: username,
      email: firebaseUser.email || undefined,
      location: 'Verified Cloud Identity'
    };
    await db.saveUserProfile(userProfile);
  }

  localStorage.setItem(SESSION_KEY, JSON.stringify(userProfile));
  return userProfile;
};

export const logout = async (): Promise<void> => {
  await signOut(auth);
  localStorage.removeItem(SESSION_KEY);
};

export const getStoredSession = (): User | null => {
  const stored = localStorage.getItem(SESSION_KEY);
  return stored ? JSON.parse(stored) : null;
};
