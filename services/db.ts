import { DocumentChunk, User } from '../types';
import { firestore } from './firebase';
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  query, 
  where, 
  deleteDoc, 
  writeBatch 
} from "firebase/firestore";

const USERS_COLLECTION = 'users';
const DOCS_COLLECTION = 'documents';

/**
 * USER DATABASE OPERATIONS (Firestore)
 */
export const saveUserProfile = async (user: User) => {
  const userRef = doc(firestore, USERS_COLLECTION, user.id);
  // We exclude password from firestore for security if possible, 
  // but if the user wants custom manual login we'll store it.
  await setDoc(userRef, user, { merge: true });
};

export const getUserProfile = async (userId: string): Promise<User | undefined> => {
  const userRef = doc(firestore, USERS_COLLECTION, userId);
  const snap = await getDoc(userRef);
  return snap.exists() ? snap.data() as User : undefined;
};

export const findUserByUsername = async (username: string): Promise<User | undefined> => {
  console.log(`[DB] Finding user by username: ${username}`);
  const usersRef = collection(firestore, USERS_COLLECTION);
  const q = query(usersRef, where("username", "==", username));
  try {
    const querySnapshot = await getDocs(q);
    console.log(`[DB] Query complete. Found ${querySnapshot.size} matches.`);
    
    if (querySnapshot.empty) return undefined;
    return querySnapshot.docs[0].data() as User;
  } catch (error) {
    console.error(`[DB] Error finding user:`, error);
    throw error;
  }
};

export const registerUserRecord = async (user: User): Promise<{ success: boolean; message: string }> => {
  const existing = await findUserByUsername(user.username);
  if (existing) {
    return { success: false, message: "Username is already taken." };
  }
  
  await saveUserProfile(user);
  return { success: true, message: "User registered successfully." };
};

/**
 * DOCUMENT DATABASE OPERATIONS (Firestore)
 * Isolated per user ID via document field
 */
export const saveUserDocs = async (userId: string, docs: DocumentChunk[]) => {
  const batch = writeBatch(firestore);
  
  docs.forEach(chunk => {
    const chunkRef = doc(firestore, DOCS_COLLECTION, chunk.id);
    batch.set(chunkRef, { ...chunk, userId });
  });
  
  await batch.commit();
};

export const getUserDocs = async (userId: string): Promise<DocumentChunk[]> => {
  const docsRef = collection(firestore, DOCS_COLLECTION);
  const q = query(docsRef, where("userId", "==", userId));
  const querySnapshot = await getDocs(q);
  
  return querySnapshot.docs.map(d => {
    const data = d.data();
    const { userId: _, ...chunk } = data;
    return chunk as DocumentChunk;
  });
};

export const removeUserDoc = async (id: string, userId: string) => {
  const docRef = doc(firestore, DOCS_COLLECTION, id);
  const snap = await getDoc(docRef);
  if (snap.exists() && snap.data().userId === userId) {
    await deleteDoc(docRef);
  } else {
    throw new Error("Unauthorized: You do not have permission to delete this document.");
  }
};

export const updateUserDoc = async (id: string, content: string, userId: string) => {
  const docRef = doc(firestore, DOCS_COLLECTION, id);
  const snap = await getDoc(docRef);
  if (snap.exists() && snap.data().userId === userId) {
    await setDoc(docRef, { content }, { merge: true });
  } else {
    throw new Error("Unauthorized: You do not have permission to update this document.");
  }
};
