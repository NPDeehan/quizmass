import {
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
} from "firebase/database";
import { useEffect, useState } from "react";
import { db } from "./firebase";

export type SessionStatus = "lobby" | "playing" | "finished";

export interface Player {
  name: string;
  joinedAt: number;
  online: boolean;
}

/** The question on screen right now, as everyone sees it. */
export interface CurrentQuestion {
  index: number;
  type: "buzzer" | "choice" | "double" | "closest" | "info";
  text: string;
  /** Points for a correct answer (shown to players). */
  points: number;
  /** Points added for a wrong answer, when that isn't 0. Negative = a penalty. */
  penalty?: number;
  /** Which question this is, counting only real questions, not round cards. */
  qNum?: number;
  /** Server time this question went up. */
  shownAt?: number;
  /** Milliseconds after shownAt before buzzers open, so there's time to read. */
  openDelay?: number;
  /** open: buzzers accepted. closed: answered, revealed or skipped. */
  state: "open" | "closed";
  /** uid -> server time of their buzz. */
  queue?: Record<string, number>;
  lockedOut?: Record<string, true>;
  /** Only set once the question is closed. */
  answer?: string;
  correctUid?: string;

  /** The question has a picture (it arrives separately, in session.media). */
  hasImage?: boolean;

  // ---- choice questions ----
  options?: string[];
  /** uid -> index of the option they picked. */
  votes?: Record<string, number>;
  /** Only set once the question is closed. */
  answerIndex?: number;

  // ---- double questions ----
  /** Who buzzed first and is answering now. There is no queue behind them. */
  claimedBy?: string;
  /** The part texts, published only once somebody has claimed the question. */
  parts?: string[];
  /** How many parts the current claimer has got right so far. */
  partsRight?: number;
  /** Only set once the question is closed. */
  answers?: string[];

  // ---- closest questions ----
  /** uid -> the number they went with. */
  guesses?: Record<string, number>;
  /** The real figure. Only set once the question is closed. */
  answerValue?: number;
}

export interface Session {
  hostUid: string;
  status: SessionStatus;
  createdAt: number;
  players?: Record<string, Player>;
  quizTitle?: string;
  questionCount?: number;
  scores?: Record<string, number>;
  current?: CurrentQuestion;
  /** The picture on screen now: a data: URL (or link) for question `index`. */
  media?: { index: number; src: string };
}

export const NAME_MAX = 20;

// No 0/O or 1/I so codes are easy to read off a projector.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 4;

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function normaliseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
}

export function sessionRef(code: string) {
  return ref(db, `sessions/${code}`);
}

/** Creates a new session owned by hostUid and returns its code. */
export async function createSession(hostUid: string): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomCode();
    const existing = await get(sessionRef(code));
    if (existing.exists()) continue;
    await set(sessionRef(code), {
      hostUid,
      status: "lobby",
      createdAt: serverTimestamp(),
    });
    return code;
  }
  throw new Error("Could not find a free session code, please try again.");
}

/** Live view of a session. `session` is null when it does not exist. */
export function useSession(code: string) {
  const [state, setState] = useState<{
    loading: boolean;
    session: Session | null;
    error: string | null;
  }>({ loading: true, session: null, error: null });

  useEffect(() => {
    setState({ loading: true, session: null, error: null });
    return onValue(
      sessionRef(code),
      (snap) => setState({ loading: false, session: snap.val(), error: null }),
      (err) => setState({ loading: false, session: null, error: err.message }),
    );
  }, [code]);

  return state;
}

/** Players sorted by join time. */
export function playerList(session: Session | null): Array<Player & { uid: string }> {
  return Object.entries(session?.players ?? {})
    .map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0));
}

export async function joinSession(code: string, uid: string, rawName: string): Promise<void> {
  const name = rawName.trim().replace(/\s+/g, " ").slice(0, NAME_MAX);
  if (!name) throw new Error("Please enter your name.");

  const snap = await get(sessionRef(code));
  const session = snap.val() as Session | null;
  if (!session) throw new Error("That quiz doesn't exist (any more).");

  const taken = playerList(session).some(
    (p) => p.uid !== uid && p.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new Error(`Someone is already called "${name}". Try another name.`);

  const existing = session.players?.[uid];
  await set(ref(db, `sessions/${code}/players/${uid}`), {
    name,
    joinedAt: existing?.joinedAt ?? serverTimestamp(),
    online: true,
  });
}

export function kickPlayer(code: string, uid: string) {
  return remove(ref(db, `sessions/${code}/players/${uid}`));
}

/**
 * Keeps players/{uid}/online in sync with this browser's connection while
 * `active` is true. If the player has been kicked the node is gone and the
 * rules reject the partial write, so a kicked player never reappears.
 */
export function usePresence(code: string, uid: string | undefined, active: boolean) {
  useEffect(() => {
    if (!uid || !active) return;
    const playerRef = ref(db, `sessions/${code}/players/${uid}`);
    return onValue(ref(db, ".info/connected"), (snap) => {
      if (snap.val() !== true) return;
      onDisconnect(playerRef)
        .update({ online: false })
        .then(() => update(playerRef, { online: true }))
        .catch(() => {
          /* kicked or session gone: ignore */
        });
    });
  }, [code, uid, active]);
}
