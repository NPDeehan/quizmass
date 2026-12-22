import { onValue, ref } from "firebase/database";
import { useEffect, useState } from "react";
import { db } from "./firebase";
import type { Session } from "./session";

/**
 * Phone clocks drift by whole seconds, so a countdown run off Date.now()
 * would open at a different moment on every phone. Firebase tells us how far
 * this device is from the server, and everything here works in server time.
 */
let offset = 0;

export function useServerOffset(): number {
  const [value, setValue] = useState(offset);
  useEffect(
    () =>
      onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
        offset = typeof snap.val() === "number" ? snap.val() : 0;
        setValue(offset);
      }),
    [],
  );
  return value;
}

export const serverNow = () => Date.now() + offset;

/** Server time buzzers open for this question, or null if they are open already. */
export function opensAt(session: Session | null): number | null {
  const cur = session?.current;
  if (!cur?.shownAt || !cur.openDelay) return null;
  return cur.shownAt + cur.openDelay;
}

/**
 * Whole seconds left before buzzers open (4, 3, 2, 1), and 0 once they are.
 * Ticks often enough to look like a real countdown.
 */
export function useBuzzCountdown(session: Session | null): number {
  const serverOffset = useServerOffset();
  const at = opensAt(session);
  const [left, setLeft] = useState(() => remaining(at));

  useEffect(() => {
    setLeft(remaining(at));
    if (at === null) return;
    const id = setInterval(() => {
      const next = remaining(at);
      setLeft(next);
      if (next === 0) clearInterval(id);
    }, 100);
    return () => clearInterval(id);
  }, [at, serverOffset]);

  return left;
}

function remaining(at: number | null): number {
  if (at === null) return 0;
  return Math.max(0, Math.ceil((at - serverNow()) / 1000));
}
