import { useRef, useState } from "react";
export function useMutation() {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function attempt(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setMessage("");
    try {
      await action();
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : "Could not save changes. Please retry.",
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return { pending, message, attempt };
}
