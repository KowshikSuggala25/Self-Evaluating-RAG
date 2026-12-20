// This runner never uses a configured project or a production API key.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { build } from "esbuild";
import { pathToFileURL } from "node:url";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  getDoc,
  doc,
  terminate,
} from "firebase/firestore";
const app = initializeApp({ apiKey: "fake-key", projectId: "demo-rag" });
const auth = getAuth(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
const db = getFirestore(app);
connectFirestoreEmulator(db, "127.0.0.1", 8089);
const file = "node_modules/.tmp/account-test.mjs";
await build({
  entryPoints: ["services/auth.ts"],
  format: "esm",
  bundle: true,
  platform: "node",
  outfile: file,
  packages: "external",
  define: Object.fromEntries(
    [
      "API_KEY",
      "AUTH_DOMAIN",
      "PROJECT_ID",
      "APP_ID",
      "STORAGE_BUCKET",
      "MESSAGING_SENDER_ID",
    ].map((k) => ["process.env.FIREBASE_" + k, '"test"']),
  ),
});
const { signupUser, loginWithCredentials, logout, observeSession } =
  await import(pathToFileURL(file));
const session = [];
const stop = observeSession((u) => session.push(u?.id ?? null));
try {
  const email = randomUUID() + "@example.com",
    password = randomUUID();
  await signupUser({ email, username: "test", name: "Test User", password });
  const uid = auth.currentUser.uid;
  const snapshot = await getDoc(doc(db, "users", uid));
  assert.deepEqual(snapshot.data(), {
    name: "Test User",
    username: "test",
    id: uid,
    email,
  });
  await logout();
  assert.equal(auth.currentUser, null);
  await assert.rejects(loginWithCredentials(email, "incorrect"));
  await loginWithCredentials(" " + email + " ", password);
  assert.equal(auth.currentUser.uid, uid);
  await logout();
  assert.deepEqual(session.slice(-4), [uid, null, uid, null]);
  console.log(
    "Account checks passed: signup, stored fields, logout, wrong password, login and session transitions.",
  );
} finally {
  stop();
  await terminate(db);
  await deleteApp(app);
}
