import { increment, ref, serverTimestamp, set, update } from "firebase/database";
import { db } from "./firebase";
import type { Question, Quiz } from "./quiz";
import { playerList, type Session } from "./session";

const path = (code: string, sub = "") => `sessions/${code}${sub ? `/${sub}` : ""}`;

// ---------- Derived state (pure, used by every view) ----------

/** Players in buzz order (earliest first), ignoring anyone no longer in the session. */
export function buzzOrder(session: Session | null): string[] {
  const queue = session?.current?.queue ?? {};
  const players = session?.players ?? {};
  return Object.entries(queue)
    .filter(([uid]) => players[uid])
    .sort(([ua, a], [ub, b]) => a - b || ua.localeCompare(ub))
    .map(([uid]) => uid);
}

/** Whoever should be answering now: first in the queue who isn't locked out. */
export function answeringUid(session: Session | null): string | null {
  const cur = session?.current;
  if (!cur || cur.state !== "open") return null;
  return buzzOrder(session).find((uid) => !cur.lockedOut?.[uid]) ?? null;
}

/** Players still waiting behind the one answering. */
export function waitingUids(session: Session | null): string[] {
  const cur = session?.current;
  const answering = answeringUid(session);
  return buzzOrder(session).filter((uid) => uid !== answering && !cur?.lockedOut?.[uid]);
}

export function scoreOf(session: Session | null, uid: string): number {
  return session?.scores?.[uid] ?? 0;
}

/** Players with scores, best first. Equal scores share a rank. */
export function leaderboard(session: Session | null) {
  const rows = playerList(session)
    .map((p) => ({ ...p, score: scoreOf(session, p.uid) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return rows.map((row) => ({
    ...row,
    rank: rows.findIndex((r) => r.score === row.score) + 1,
  }));
}

export function nameOf(session: Session | null, uid: string | null | undefined): string {
  return (uid && session?.players?.[uid]?.name) || "Someone";
}

// ---------- Host actions ----------

function questionPayload(q: Question, index: number) {
  return {
    index,
    type: q.type,
    text: q.text,
    points: q.scoring.correct,
    state: "open" as const,
  };
}

export async function startQuiz(code: string, quiz: Quiz) {
  await update(ref(db, path(code)), {
    status: "playing",
    quizTitle: quiz.title,
    questionCount: quiz.questions.length,
    scores: null,
    current: questionPayload(quiz.questions[0], 0),
  });
}

/** Replaces the current question; this also clears the queue and lockouts. */
export function showQuestion(code: string, quiz: Quiz, index: number) {
  return set(ref(db, path(code, "current")), questionPayload(quiz.questions[index], index));
}

export function markCorrect(code: string, uid: string, q: Question) {
  return update(ref(db, path(code)), {
    [`scores/${uid}`]: increment(q.scoring.correct),
    "current/state": "closed",
    "current/correctUid": uid,
    "current/answer": q.answer,
  });
}

/** Locks the player out; the next in the queue becomes the one answering. */
export function markWrong(code: string, uid: string, q: Question) {
  const changes: Record<string, unknown> = { [`current/lockedOut/${uid}`]: true };
  if (q.scoring.wrong !== 0) changes[`scores/${uid}`] = increment(q.scoring.wrong);
  return update(ref(db, path(code)), changes);
}

/** Closes the question with nobody getting it, and shows the answer. */
export function revealAnswer(code: string, q: Question) {
  return update(ref(db, path(code, "current")), { state: "closed", answer: q.answer });
}

export function finishQuiz(code: string) {
  return update(ref(db, path(code)), { status: "finished", current: null });
}

export function backToLobby(code: string) {
  return update(ref(db, path(code)), { status: "lobby", current: null, scores: null });
}

export function adjustScore(code: string, uid: string, delta: number) {
  return update(ref(db, path(code, "scores")), { [uid]: increment(delta) });
}

// ---------- Player actions ----------

export function buzz(code: string, uid: string) {
  return set(ref(db, path(code, `current/queue/${uid}`)), serverTimestamp());
}
