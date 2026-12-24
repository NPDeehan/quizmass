import { increment, ref, runTransaction, serverTimestamp, set, update } from "firebase/database";
import { imageKey, type ImageField, type QuizImages } from "./images";
import { BUZZ_COUNT, hashedBuzzIndex } from "./sounds";
import { db } from "./firebase";
import { delayFor, pointsFor, type BuzzerQuestion, type ChoiceQuestion, type ClosestQuestion, type DoubleQuestion, type Question, type Quiz } from "./quiz";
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

// ---------- Choice questions ----------

/** Players (still in the session) who have voted. */
export function voterUids(session: Session | null): string[] {
  const players = session?.players ?? {};
  return Object.keys(session?.current?.votes ?? {}).filter((uid) => players[uid]);
}

/** Players expected to vote: everyone connected, plus anyone who already voted. */
export function expectedVoterUids(session: Session | null): string[] {
  const voted = new Set(voterUids(session));
  return playerList(session)
    .filter((p) => p.online || voted.has(p.uid))
    .map((p) => p.uid);
}

/** Number of votes per option. */
export function voteCounts(session: Session | null): number[] {
  const cur = session?.current;
  const counts = (cur?.options ?? []).map(() => 0);
  for (const uid of voterUids(session)) {
    const i = cur!.votes![uid];
    if (i >= 0 && i < counts.length) counts[i]++;
  }
  return counts;
}

/** After the reveal: who picked the right option. */
export function correctVoterUids(session: Session | null): string[] {
  const cur = session?.current;
  if (cur?.answerIndex === undefined) return [];
  return voterUids(session).filter((uid) => cur.votes![uid] === cur.answerIndex);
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

/**
 * Which buzz sound a player gets: by join order, so the first ten people in
 * a room each get a different one. (Past ten they start repeating, and a
 * player who has left falls back to one picked from their id.)
 */
export function buzzSoundIndex(session: Session | null, uid: string): number {
  const at = playerList(session).findIndex((p) => p.uid === uid);
  return at >= 0 ? at % BUZZ_COUNT : hashedBuzzIndex(uid);
}

export function nameOf(session: Session | null, uid: string | null | undefined): string {
  return (uid && session?.players?.[uid]?.name) || "Someone";
}

// ---------- Host actions ----------

/** Round cards don't count: a quiz of 30 entries with 5 cards has 25 questions. */
const realQuestions = (quiz: Quiz) => quiz.questions.filter((x) => x.type !== "info").length;
const numberOf = (quiz: Quiz, index: number) =>
  quiz.questions.slice(0, index + 1).filter((x) => x.type !== "info").length;

function questionPayload(q: Question, index: number, images: QuizImages, quiz: Quiz) {
  // Buzz-in types get a moment on screen before anyone can buzz, so the room
  // reads the question first. Enforced by the rules, not just the phones.
  const delayMs = Math.round(delayFor(q, quiz.buzzDelay) * 1000);
  return {
    index,
    type: q.type,
    text: q.text,
    points: pointsFor(q),
    state: (q.type === "info" ? "closed" : "open") as "open" | "closed",
    ...(q.type === "info" ? {} : { qNum: numberOf(quiz, index) }),
    ...("wrong" in q.scoring && q.scoring.wrong !== 0 ? { penalty: q.scoring.wrong } : {}),
    ...(delayMs > 0 ? { shownAt: serverTimestamp(), openDelay: delayMs } : {}),
    ...(images[imageKey(index, "image")] ? { hasImage: true } : {}),
    ...(q.type === "choice" ? { options: q.options } : {}),
    ...(q.type === "double" ? { partsRight: 0 } : {}),
  };
}

/** The picture slot everyone shows: one picture at a time, sent only when needed. */
function mediaAt(images: QuizImages, index: number, field: ImageField) {
  const img = images[imageKey(index, field)];
  return img ? { index, src: img.src } : null;
}

/** Extra changes for a reveal: swap in the reveal picture, if the question has one. */
function revealMedia(images: QuizImages, index: number): Record<string, unknown> {
  const media = mediaAt(images, index, "revealImage");
  return media ? { media } : {};
}

/**
 * Puts a question on screen. `penalty` is newer than the first security
 * rules, so if the database rejects it we show the question without it
 * rather than leaving the room staring at the last one.
 */
/**
 * Fields added after the security rules were first written, newest first.
 * If the database refuses a question we drop one group and try again, so an
 * app ahead of the published rules loses a flourish rather than the question.
 */
const NEWER_FIELDS = [["qNum"], ["penalty", "shownAt", "openDelay"]];

async function putQuestion(code: string, payload: ReturnType<typeof questionPayload>, rest: Record<string, unknown>) {
  let attempt: Record<string, unknown> = { ...payload };
  for (let step = 0; ; step++) {
    try {
      await update(ref(db, path(code)), { ...rest, current: attempt });
      return;
    } catch (e) {
      const group = NEWER_FIELDS[step];
      if (!group || !group.some((k) => k in attempt)) throw e;
      attempt = Object.fromEntries(Object.entries(attempt).filter(([k]) => !group.includes(k)));
    }
  }
}

export function startQuiz(code: string, quiz: Quiz, images: QuizImages) {
  return putQuestion(code, questionPayload(quiz.questions[0], 0, images, quiz), {
    status: "playing",
    quizTitle: quiz.title,
    // A live quiz has no known length, so screens just say "Question 3".
    questionCount: quiz.live ? null : realQuestions(quiz),
    scores: null,
    media: mediaAt(images, 0, "image"),
  });
}

/** Replaces the current question (clearing queue, lockouts and votes) and its picture. */
export function showQuestion(code: string, quiz: Quiz, index: number, images: QuizImages) {
  return putQuestion(code, questionPayload(quiz.questions[index], index, images, quiz), {
    media: mediaAt(images, index, "image"),
  });
}

export function markCorrect(code: string, uid: string, q: BuzzerQuestion, index: number, images: QuizImages) {
  return update(ref(db, path(code)), {
    [`scores/${uid}`]: increment(q.scoring.correct),
    "current/state": "closed",
    "current/correctUid": uid,
    "current/answer": q.answer,
    ...revealMedia(images, index),
  });
}

/** Locks the player out; the next in the queue becomes the one answering. */
export function markWrong(code: string, uid: string, q: BuzzerQuestion) {
  const changes: Record<string, unknown> = { [`current/lockedOut/${uid}`]: true };
  if (q.scoring.wrong !== 0) changes[`scores/${uid}`] = increment(q.scoring.wrong);
  return update(ref(db, path(code)), changes);
}

/** Closes a buzzer question with nobody getting it, and shows the answer. */
export function revealAnswer(code: string, q: BuzzerQuestion, index: number, images: QuizImages) {
  return update(ref(db, path(code)), {
    "current/state": "closed",
    "current/answer": q.answer,
    ...revealMedia(images, index),
  });
}

/**
 * Closes voting, shows the right option and scores every vote.
 * Closing goes through a transaction first, so if the reveal fires twice
 * (auto-reveal plus a click, or two host tabs) the votes are only scored once.
 */
export async function revealChoice(code: string, q: ChoiceQuestion, session: Session, images: QuizImages) {
  const index = session.current?.index;
  if (index === undefined) return;
  const closed = await runTransaction(ref(db, path(code, "current")), (cur) => {
    if (!cur || cur.index !== index || cur.state !== "open") return; // someone else got there
    return { ...cur, state: "closed", answer: q.answer, answerIndex: q.answerIndex };
  });
  if (!closed.committed) return;

  // Score from the votes as they were at the moment voting closed.
  const final = closed.snapshot.val() as Session["current"];
  const players = session.players ?? {};
  const changes: Record<string, unknown> = { ...revealMedia(images, index) };
  for (const [uid, choice] of Object.entries(final?.votes ?? {})) {
    if (!players[uid]) continue;
    const points = choice === q.answerIndex ? q.scoring.correct : q.scoring.wrong;
    if (points !== 0) changes[`scores/${uid}`] = increment(points);
  }
  if (Object.keys(changes).length) await update(ref(db, path(code)), changes);
}

// ---------- Closest-guess questions ----------

/** Players (still in the session) who have put a number in. */
export function guesserUids(session: Session | null): string[] {
  const players = session?.players ?? {};
  return Object.keys(session?.current?.guesses ?? {}).filter((uid) => players[uid]);
}

/** Everyone expected to guess: connected players, plus anyone who already has. */
export function expectedGuesserUids(session: Session | null): string[] {
  const guessed = new Set(guesserUids(session));
  return playerList(session)
    .filter((p) => p.online || guessed.has(p.uid))
    .map((p) => p.uid);
}

export interface GuessRow {
  uid: string;
  guess: number;
  away: number;
  /** 1 for the nearest. Equally close guesses share a place. */
  place: number;
  points: number;
}

/**
 * Guesses ordered by how near they are. Two guesses the same distance away
 * share a place and both get that place's points, so nobody loses out to a
 * coin toss.
 */
export function closestRanking(session: Session | null, answerValue: number, places: number[]): GuessRow[] {
  const guesses = session?.current?.guesses ?? {};
  const rows = guesserUids(session)
    .map((uid) => ({ uid, guess: guesses[uid], away: Math.abs(guesses[uid] - answerValue) }))
    .sort((a, b) => a.away - b.away);

  return rows.map((r) => {
    const place = rows.findIndex((o) => o.away === r.away) + 1;
    return { ...r, place, points: places[place - 1] ?? 0 };
  });
}

/**
 * Closes guessing, shows the real figure and pays out the nearest.
 * Like the choice reveal, the close goes through a transaction so the points
 * are only ever handed out once.
 */
export async function revealClosest(
  code: string,
  q: ClosestQuestion,
  session: Session,
  images: QuizImages,
) {
  const index = session.current?.index;
  if (index === undefined) return;
  const closed = await runTransaction(ref(db, path(code, "current")), (cur) => {
    if (!cur || cur.index !== index || cur.state !== "open") return;
    return { ...cur, state: "closed", answer: q.answer, answerValue: q.answerValue };
  });
  if (!closed.committed) return;

  const settled = { ...session, current: closed.snapshot.val() as Session["current"] };
  const changes: Record<string, unknown> = { ...revealMedia(images, index) };
  for (const row of closestRanking(settled, q.answerValue, q.scoring.places)) {
    if (row.points !== 0) changes[`scores/${row.uid}`] = increment(row.points);
  }
  if (Object.keys(changes).length) await update(ref(db, path(code)), changes);
}

// ---------- Double questions (buzz in, answer every part, no queue) ----------

/** Players still able to buzz for a double question. */
export function contendersFor(session: Session | null): string[] {
  const cur = session?.current;
  return playerList(session)
    .filter((p) => !cur?.lockedOut?.[p.uid])
    .map((p) => p.uid);
}

/**
 * Publishes the part texts once somebody has claimed it. They stay hidden
 * until then, so nobody can see what they are buzzing for.
 */
export function publishParts(code: string, q: DoubleQuestion) {
  return set(
    ref(db, path(code, "current/parts")),
    q.parts.map((p) => p.text),
  );
}

/** Marks the claimer right on `partsRight` parts so far. */
export function setPartsRight(code: string, count: number) {
  return set(ref(db, path(code, "current/partsRight")), count);
}

/** Every part right: they take the points and the question closes. */
export function markDoubleCorrect(
  code: string,
  uid: string,
  q: DoubleQuestion,
  index: number,
  images: QuizImages,
) {
  return update(ref(db, path(code)), {
    [`scores/${uid}`]: increment(q.scoring.correct),
    "current/state": "closed",
    "current/correctUid": uid,
    "current/partsRight": q.parts.length,
    "current/answers": q.parts.map((p) => p.answer),
    ...revealMedia(images, index),
  });
}

/**
 * A part wrong: that attempt is over. They are locked out, the question goes
 * back to everyone else, and the next buzz starts from part one again.
 */
export function markDoubleWrong(code: string, uid: string, q: DoubleQuestion) {
  const changes: Record<string, unknown> = {
    [`current/lockedOut/${uid}`]: true,
    "current/claimedBy": null,
    "current/partsRight": 0,
  };
  if (q.scoring.wrong !== 0) changes[`scores/${uid}`] = increment(q.scoring.wrong);
  return update(ref(db, path(code)), changes);
}

/** Closes a double question with nobody getting it, showing every answer. */
export function revealDouble(code: string, q: DoubleQuestion, index: number, images: QuizImages) {
  return update(ref(db, path(code)), {
    "current/state": "closed",
    "current/claimedBy": null,
    "current/parts": q.parts.map((p) => p.text),
    "current/answers": q.parts.map((p) => p.answer),
    ...revealMedia(images, index),
  });
}

export function finishQuiz(code: string) {
  return update(ref(db, path(code)), { status: "finished", current: null, media: null });
}

/**
 * Back to the lobby: scores to 0, no question on screen, and the join code
 * and QR code back on the big screen so new people can join. Players already
 * in stay in; use removeAllPlayers for a completely fresh room.
 */
export function backToLobby(code: string) {
  return update(ref(db, path(code)), { status: "lobby", current: null, scores: null, media: null });
}

/** Empties the room. Everyone's phone returns to the "enter your name" screen. */
export function removeAllPlayers(code: string) {
  return set(ref(db, path(code, "players")), null);
}

/** Sets everyone's score to 0 without interrupting the quiz. */
export function resetScores(code: string) {
  return set(ref(db, path(code, "scores")), null);
}

export function adjustScore(code: string, uid: string, delta: number) {
  return update(ref(db, path(code, "scores")), { [uid]: increment(delta) });
}

// ---------- Player actions ----------

export function buzz(code: string, uid: string) {
  return set(ref(db, path(code, `current/queue/${uid}`)), serverTimestamp());
}

export function vote(code: string, uid: string, optionIndex: number) {
  return set(ref(db, path(code, `current/votes/${uid}`)), optionIndex);
}

/**
 * Claim a double question. The rules only accept this when nobody holds it,
 * so the first buzz to reach the server wins and the rest are refused.
 */
export function claimDouble(code: string, uid: string) {
  return set(ref(db, path(code, "current/claimedBy")), uid);
}

export function guess(code: string, uid: string, value: number) {
  return set(ref(db, path(code, `current/guesses/${uid}`)), value);
}
