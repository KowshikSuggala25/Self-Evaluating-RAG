import type { User } from "../types";
import { ensureProfile, saveUserProfile } from "./db";
import { auth, requireAuth } from "./firebase";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  GoogleAuthProvider,
  GithubAuthProvider,
  OAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  updateProfile,
  type User as Identity,
} from "firebase/auth";

function describe(u: Identity): User {
  const name = u.displayName || u.email?.split("@")[0] || "Researcher";
  return { id: u.uid, name, email: u.email ?? undefined, username: name };
}
export function observeSession(receive: (user: User | null) => void) {
  try {
    localStorage.removeItem("rag_active_session");
  } catch {
    /* Storage may be disabled. */
  }
  if (!auth) {
    receive(null);
    return;
  }
  return onAuthStateChanged(auth, (u) => receive(u ? describe(u) : null));
}
export async function loginWithCredentials(email: string, password: string) {
  const { user } = await signInWithEmailAndPassword(
    requireAuth(),
    email.trim(),
    password,
  );
  await ensureProfile(describe(user));
}
export async function signupUser(
  data: Omit<User, "id"> & { password: string },
) {
  const { email, password, name, username, mobile, location } = data;
  if (!email?.trim() || !name.trim() || !username.trim())
    throw new Error("Enter your name, email and username.");
  const { user } = await createUserWithEmailAndPassword(
    requireAuth(),
    email.trim(),
    password,
  );
  await saveUserProfile({
    id: user.uid,
    email: email.trim(),
    name: name.trim(),
    username: username.trim(),
    mobile,
    location,
  });
  await updateProfile(user, { displayName: name.trim() });
}
export async function socialLogin(provider: "google" | "github" | "apple") {
  const { user } = await signInWithPopup(
    requireAuth(),
    provider === "google"
      ? new GoogleAuthProvider()
      : provider === "github"
        ? new GithubAuthProvider()
        : new OAuthProvider("apple.com"),
  );
  await ensureProfile(describe(user));
}
export const logout = () => signOut(requireAuth());
