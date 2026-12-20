// Run with a disposable local Firestore emulator loaded with firestore.rules.
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  getDoc,
  collection,
  getDocs,
  terminate,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";
import { build } from "esbuild";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
const projectId = "demo-rag";
const apps = [];
const alice = randomUUID(),
  bob = randomUUID();
function client(uid) {
  const app = initializeApp({ projectId, apiKey: "local-test" }, randomUUID());
  const db = getFirestore(app);
  connectFirestoreEmulator(
    db,
    "127.0.0.1",
    8089,
    uid ? { mockUserToken: { sub: uid } } : {},
  );
  apps.push([app, db]);
  return db;
}
const a = client(alice),
  b = client(bob),
  guest = client(null);
globalThis.testDb = a;
globalThis.testUid = alice;
const file = "node_modules/.tmp/db-test.mjs";
await build({
  entryPoints: ["services/db.ts"],
  format: "esm",
  bundle: true,
  platform: "node",
  outfile: file,
  packages: "external",
  plugins: [
    {
      name: "emulator",
      setup(build) {
        build.onResolve({ filter: /^\.\/firebase$/ }, () => ({
          path: "test",
          namespace: "stub",
        }));
        build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents:
            "export const database=()=>globalThis.testDb; export const requireAuth=()=>({currentUser:{uid:globalThis.testUid}});",
        }));
      },
    },
  ],
});
const { saveUserProfile, saveUserDocs, changeDoc, watchDocs } = await import(
  pathToFileURL(file)
);
const denied = (promise) =>
  assert.rejects(promise, (e) => e.code === "permission-denied");
const id = randomUUID(),
  entry = { source: "Manual", content: "Original", id };
const profile = { id: alice, name: "Test", username: "Tester" };
const ref = (db) => doc(db, "documents", id);
async function readSnapshot(count) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new Error("Snapshot timeout"));
    }, 15000);
    const stop = watchDocs(
      alice,
      (rows, cached) => {
        if (!cached && rows.length === count) {
          clearTimeout(timer);
          stop();
          resolve(rows);
        }
      },
      reject,
    );
  });
}
try {
  await saveUserProfile({ ...profile, password: "synthetic" });
  assert.deepEqual((await getDoc(doc(a, "users", alice))).data(), profile);
  await denied(
    setDoc(doc(a, "users", alice), { ...profile, password: "synthetic" }),
  );
  await denied(getDoc(doc(b, "users", alice)));
  await denied(getDocs(collection(guest, "users")));
  await denied(getDocs(collection(a, "users")));
  await saveUserDocs(alice, [entry]);
  assert.deepEqual(await readSnapshot(1), [entry]);
  await denied(getDoc(ref(guest)));
  await denied(getDoc(ref(b)));
  await denied(deleteDoc(ref(b)));
  await denied(updateDoc(ref(a), { userId: bob }));
  await denied(setDoc(ref(b), { ...entry, userId: bob }));
  await assert.rejects(saveUserDocs(bob, [entry]), /Session changed/);
  await assert.rejects(saveUserDocs(alice, [entry, entry]), /duplicate/);
  await changeDoc(alice, id, "Original", "Edited");
  await assert.rejects(
    changeDoc(alice, id, "Original", "Lost edit"),
    /changed/,
  );
  await assert.rejects(changeDoc(alice, id, "Original", null), /changed/);
  globalThis.testDb = client(alice);
  assert.equal((await readSnapshot(1))[0].content, "Edited");
  await changeDoc(alice, id, "Edited", null);
  assert.equal((await readSnapshot(0)).length, 0);
  await saveUserDocs(
    alice,
    Array.from({ length: 505 }, (_, i) => ({
      ...entry,
      id: randomUUID(),
      content: String(i),
    })),
  );
  assert.equal(
    new Set((await readSnapshot(505)).map((r) => r.content)).size,
    505,
  );
  console.log(
    "Storage checks passed: profiles, isolation, edits, stale writes, reload, delete, 505 entries.",
  );
} finally {
  for (const [app, db] of apps) {
    await terminate(db);
    await deleteApp(app);
  }
}
