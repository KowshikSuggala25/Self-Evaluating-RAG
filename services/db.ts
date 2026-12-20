import type { DocumentChunk, User } from "../types";
import { database, requireAuth } from "./firebase";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  query,
  where,
  onSnapshot,
  runTransaction,
  writeBatch,
  serverTimestamp,
  deleteField,
} from "firebase/firestore";

function owned(uid: string) {
  if (requireAuth().currentUser?.uid !== uid)
    throw new Error("Session changed. Sign in again.");
  return database();
}

export async function saveUserProfile(user: User) {
  const { id, name, username, email, mobile, location } = user;
  await setDoc(
    doc(owned(id), "users", id),
    {
      id,
      name,
      username,
      ...(email && { email }),
      ...(mobile && { mobile }),
      ...(location && { location }),
      password: deleteField(),
    },
    { merge: true },
  );
}

export async function ensureProfile(fallback: User) {
  const snap = await getDoc(doc(owned(fallback.id), "users", fallback.id));
  const profile = snap.data();
  if (!profile || "password" in profile) {
    await saveUserProfile({
      ...fallback,
      name: profile?.name || fallback.name,
      username: profile?.username || fallback.username,
    });
  }
}

export function watchDocs(
  uid: string,
  receive: (chunks: DocumentChunk[], cached: boolean) => void,
  fail: (e: Error) => void,
) {
  const q = query(
    collection(owned(uid), "documents"),
    where("userId", "==", uid),
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      const rows = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
      rows.sort(
        (a, b) =>
          (b.data.createdAt?.toMillis?.() || 0) -
            (a.data.createdAt?.toMillis?.() || 0) ||
          (a.data.position || 0) - (b.data.position || 0) ||
          a.id.localeCompare(b.id),
      );
      receive(
        rows
          .filter(
            ({ data }) =>
              typeof data.content === "string" &&
              typeof data.source === "string",
          )
          .map(({ id, data }) => ({
            id,
            source: data.source,
            content: data.content,
          })),
        snap.metadata.fromCache,
      );
    },
    fail,
  );
}

function validate(content: string) {
  if (!content.trim() || content.length > 100000)
    throw new Error("Enter between 1 and 100,000 characters per entry.");
}
export async function saveUserDocs(uid: string, docs: DocumentChunk[]) {
  const seen = new Set<string>();
  for (const item of docs) {
    validate(item.content);
    if (!item.source.trim() || seen.has(item.id))
      throw new Error("Missing source or duplicate entry.");
    seen.add(item.id);
  }
  let saved = 0;
  while (saved < docs.length) {
    const db = owned(uid);
    const batch = writeBatch(db);
    let bytes = 0;
    let end = saved;
    while (end < docs.length && end - saved < 400 && bytes < 4_000_000) {
      const { id, source, content } = docs[end];
      bytes += new TextEncoder().encode(source + content).length;
      batch.set(doc(db, "documents", id), {
        id,
        userId: uid,
        source: source.trim(),
        content,
        position: end,
        createdAt: serverTimestamp(),
      });
      end++;
    }
    try {
      await batch.commit();
    } catch {
      throw new Error(
        `Saved ${saved} of ${docs.length} entries. Check your connection and storage permissions before retrying.`,
      );
    }
    saved = end;
  }
}

export async function changeDoc(
  uid: string,
  id: string,
  original: string,
  next: string | null,
) {
  if (next !== null) validate(next);
  const db = owned(uid);
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "documents", id);
    const snap = await tx.get(ref);
    if (
      !snap.exists() ||
      snap.data().userId !== uid ||
      snap.data().content !== original
    )
      throw new Error(
        "This entry has changed. Reopen it before saving or deleting.",
      );
    if (next === null) tx.delete(ref);
    else tx.update(ref, { content: next, updatedAt: serverTimestamp() });
  });
}
