/**
 * Quiz file format. The whole file, answers included, only ever lives in the
 * host's browser (localStorage). Firebase only receives the current
 * question's text, and the answer once it has been revealed.
 *
 * {
 *   "title": "Team Quiz",
 *   "questions": [
 *     { "type": "buzzer", "text": "Capital of France?", "answer": "Paris",
 *       "scoring": { "correct": 1, "wrong": 0 } }
 *   ]
 * }
 *
 * Each question has a "type":
 *   buzzer  players buzz in; the host judges the answer out loud.
 *   choice  multiple choice; everyone votes, results show once all votes are in.
 *   closest everyone types a number; whoever is nearest takes the points.
 *   info    no question at all: a round title or rules, shown until you move on.
 *   double  buzz in to take on two (or more) questions at once. The parts stay
 *           hidden until somebody buzzes, there is no queue, and getting any
 *           part wrong hands it back to everyone else, who race to buzz again.
 *     { "type": "choice", "text": "Red planet?", "options": ["Venus", "Mars"],
 *       "answer": "Mars" }
 * Any question can also have "image" (and "revealImage", shown once the
 * answer is revealed): a path to a file in the folder loaded with the quiz,
 * or an https:// link.
 * New types (e.g. "closest") get their own parser here, their own screens,
 * and their own scoring.
 */

/** Optional pictures, shared by every question type. */
export interface QuestionTiming {
  /** Seconds before buzzers open. Falls back to the quiz's own setting. */
  buzzDelay?: number;
}

export interface QuestionImages {
  /** File path (inside the folder loaded with the quiz) or https:// link. */
  image?: string;
  /** Replaces the image once the answer is revealed. */
  revealImage?: string;
}

export interface BuzzerQuestion extends QuestionImages, QuestionTiming {
  type: "buzzer";
  text: string;
  answer: string;
  scoring: {
    /** Points added for a correct answer. */
    correct: number;
    /** Points added for a wrong answer; use a negative number for a penalty. */
    wrong: number;
  };
}

export interface ChoiceQuestion extends QuestionImages {
  type: "choice";
  text: string;
  options: string[];
  /** Index into options of the correct one; -1 for a poll with no right answer. */
  answerIndex: number;
  /** The correct option's text (same as options[answerIndex]). */
  answer: string;
  scoring: {
    /** Points for everyone who picks the right option. */
    correct: number;
    /** Points for everyone who picks a wrong option; negative for a penalty. */
    wrong: number;
  };
}

export interface QuestionPart {
  text: string;
  answer: string;
}

export interface DoubleQuestion extends QuestionImages, QuestionTiming {
  type: "double";
  /** The lead-in shown before anyone buzzes, e.g. "Two about Ireland". */
  text: string;
  parts: QuestionPart[];
  /** Every part's answer, for the host's preview only. */
  answer: string;
  scoring: {
    /** Points for getting every part right. */
    correct: number;
    /** Points for a failed attempt; negative for a penalty. */
    wrong: number;
  };
}

export interface ClosestQuestion extends QuestionImages {
  type: "closest";
  text: string;
  /** The real figure, which decides who is nearest. */
  answerValue: number;
  answer: string;
  scoring: {
    /** Points for 1st, 2nd, 3rd… nearest. [1,1,1] = a point each to the nearest three. */
    places: number[];
  };
}

export interface InfoQuestion extends QuestionImages {
  type: "info";
  text: string;
  answer: string;
  scoring: { correct: 0; wrong: 0 };
}

export type Question =
  | BuzzerQuestion
  | ChoiceQuestion
  | DoubleQuestion
  | ClosestQuestion
  | InfoQuestion;

/** Points for the nearest guesses when a closest question doesn't say. */
export const DEFAULT_PLACES = [1, 1, 1];
export const PLACES_MAX = 8;

export const PARTS_MIN = 2;
export const PARTS_MAX = 4;

export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 8;
export const OPTION_MAX = 200;
export const OPTION_LETTERS = "ABCDEFGH";

export interface Quiz {
  title: string;
  questions: Question[];
  /** Seconds between a question appearing and buzzers opening. */
  buzzDelay: number;
  /** Made up by the host as they go, rather than loaded from a file. */
  live?: boolean;
}

/** Long enough to read the question before anyone can buzz. */
export const DEFAULT_BUZZ_DELAY = 4;
export const MAX_BUZZ_DELAY = 30;

export const TEXT_MAX = 1000;
export const ANSWER_MAX = 500;
const SUPPORTED_TYPES = ["buzzer", "choice", "double", "closest", "info"];

type ParseResult = { ok: true; quiz: Quiz } | { ok: false; errors: string[] };

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function numberOr(v: unknown, fallback: number, where: string, errors: string[]): number {
  if (v === undefined) return fallback;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  errors.push(`${where} must be a number.`);
  return fallback;
}

function parseScoring(raw: Record<string, unknown>, where: string, errors: string[]) {
  if (raw.scoring !== undefined && !isObject(raw.scoring)) {
    errors.push(`${where}: "scoring" must be an object like { "correct": 1, "wrong": 0 }.`);
  }
  const scoring = isObject(raw.scoring) ? raw.scoring : {};
  return {
    correct: numberOr(scoring.correct, 1, `${where} scoring.correct`, errors),
    wrong: numberOr(scoring.wrong, 0, `${where} scoring.wrong`, errors),
  };
}

function parseText(raw: Record<string, unknown>, where: string, errors: string[]): string {
  const text = typeof raw.text === "string" ? raw.text.trim() : "";
  if (!text) errors.push(`${where} needs a "text".`);
  else if (text.length > TEXT_MAX) errors.push(`${where}: "text" is longer than ${TEXT_MAX} characters.`);
  return text;
}

export const IMAGE_REF_MAX = 2000;

function parseDelay(v: unknown, where: string, errors: string[]): number | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > MAX_BUZZ_DELAY) {
    errors.push(`${where}: "buzzDelay" must be a number of seconds between 0 and ${MAX_BUZZ_DELAY}.`);
    return undefined;
  }
  return v;
}

function parseImages(raw: Record<string, unknown>, where: string, errors: string[]): QuestionImages {
  const out: QuestionImages = {};
  for (const field of ["image", "revealImage"] as const) {
    const v = raw[field];
    if (v === undefined || v === "") continue;
    if (typeof v !== "string" || v.trim().length > IMAGE_REF_MAX) {
      errors.push(`${where}: "${field}" must be a file path or a link.`);
      continue;
    }
    out[field] = v.trim();
  }
  return out;
}

function asAnswerString(v: unknown): string {
  return typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
}

function parseBuzzer(raw: Record<string, unknown>, where: string, errors: string[]): BuzzerQuestion {
  const text = parseText(raw, where, errors);
  const answer = asAnswerString(raw.answer);
  if (!answer) errors.push(`${where} needs an "answer".`);
  else if (answer.length > ANSWER_MAX) errors.push(`${where}: "answer" is longer than ${ANSWER_MAX} characters.`);
  return {
    type: "buzzer",
    text,
    answer,
    scoring: parseScoring(raw, where, errors),
    buzzDelay: parseDelay(raw.buzzDelay, where, errors),
    ...parseImages(raw, where, errors),
  };
}

function parseChoice(raw: Record<string, unknown>, where: string, errors: string[]): ChoiceQuestion {
  const text = parseText(raw, where, errors);
  const scoring = parseScoring(raw, where, errors);

  const options = Array.isArray(raw.options) ? raw.options.map(asAnswerString) : [];
  if (!Array.isArray(raw.options)) {
    errors.push(`${where} needs an "options" list, e.g. ["Paris", "London", "Rome"].`);
  } else if (options.length < OPTIONS_MIN || options.length > OPTIONS_MAX) {
    errors.push(`${where} needs between ${OPTIONS_MIN} and ${OPTIONS_MAX} options (it has ${options.length}).`);
  } else if (options.some((o) => !o)) {
    errors.push(`${where}: every option needs some text.`);
  } else if (options.some((o) => o.length > OPTION_MAX)) {
    errors.push(`${where}: an option is longer than ${OPTION_MAX} characters.`);
  } else if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
    errors.push(`${where}: two options are the same.`);
  }

  // The answer is the text of the right option, or its letter (A, B, C...).
  const answerRaw = asAnswerString(raw.answer);
  let answerIndex = options.findIndex((o) => o.toLowerCase() === answerRaw.toLowerCase());
  if (answerIndex < 0 && /^[A-F]$/i.test(answerRaw)) {
    const byLetter = OPTION_LETTERS.indexOf(answerRaw.toUpperCase());
    if (byLetter < options.length) answerIndex = byLetter;
  }
  if (!answerRaw) errors.push(`${where} needs an "answer" (the text of the right option).`);
  else if (answerIndex < 0 && options.length) {
    errors.push(`${where}: answer "${answerRaw}" doesn't match any of the options.`);
  }

  return {
    type: "choice",
    text,
    options,
    answerIndex: Math.max(answerIndex, 0),
    answer: options[answerIndex] ?? answerRaw,
    scoring,
    ...parseImages(raw, where, errors),
  };
}

function parseDouble(raw: Record<string, unknown>, where: string, errors: string[]): DoubleQuestion {
  const text = parseText(raw, where, errors);
  const scoring = parseScoring(raw, where, errors);

  const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
  if (!Array.isArray(raw.parts)) {
    errors.push(`${where} needs a "parts" list, each with its own "text" and "answer".`);
  } else if (rawParts.length < PARTS_MIN || rawParts.length > PARTS_MAX) {
    errors.push(`${where} needs between ${PARTS_MIN} and ${PARTS_MAX} parts (it has ${rawParts.length}).`);
  }

  const parts: QuestionPart[] = rawParts.map((p, i) => {
    const partWhere = `${where} part ${i + 1}`;
    if (!isObject(p)) {
      errors.push(`${partWhere} must be an object like { "text": ..., "answer": ... }.`);
      return { text: "", answer: "" };
    }
    const pText = typeof p.text === "string" ? p.text.trim() : "";
    if (!pText) errors.push(`${partWhere} needs a "text".`);
    else if (pText.length > TEXT_MAX) errors.push(`${partWhere}: "text" is longer than ${TEXT_MAX} characters.`);

    const pAnswer = asAnswerString(p.answer);
    if (!pAnswer) errors.push(`${partWhere} needs an "answer".`);
    else if (pAnswer.length > ANSWER_MAX)
      errors.push(`${partWhere}: "answer" is longer than ${ANSWER_MAX} characters.`);

    return { text: pText, answer: pAnswer };
  });

  return {
    type: "double",
    text,
    parts,
    answer: parts.map((p) => p.answer).join(" + "),
    scoring,
    buzzDelay: parseDelay(raw.buzzDelay, where, errors),
    ...parseImages(raw, where, errors),
  };
}

function parseClosest(raw: Record<string, unknown>, where: string, errors: string[]): ClosestQuestion {
  const text = parseText(raw, where, errors);

  const rawAnswer = typeof raw.answer === "string" ? raw.answer.replace(/[,\s]/g, "") : raw.answer;
  const value = typeof rawAnswer === "number" ? rawAnswer : Number(rawAnswer);
  if (raw.answer === undefined) errors.push(`${where} needs an "answer" (the real figure).`);
  else if (!Number.isFinite(value)) errors.push(`${where}: "answer" must be a number for a closest question.`);

  const scoring = isObject(raw.scoring) ? raw.scoring : {};
  if (raw.scoring !== undefined && !isObject(raw.scoring)) {
    errors.push(`${where}: "scoring" must be an object like { "places": [1, 1, 1] }.`);
  }
  let places = DEFAULT_PLACES;
  if (scoring.places !== undefined) {
    const list = Array.isArray(scoring.places) ? scoring.places : [];
    if (!Array.isArray(scoring.places) || list.length === 0 || list.length > PLACES_MAX) {
      errors.push(`${where}: "places" must be a list of 1 to ${PLACES_MAX} point values, e.g. [1, 1, 1].`);
    } else if (list.some((v) => typeof v !== "number" || !Number.isFinite(v))) {
      errors.push(`${where}: every entry in "places" must be a number.`);
    } else {
      places = list as number[];
    }
  }

  return {
    type: "closest",
    text,
    answerValue: Number.isFinite(value) ? value : 0,
    answer: Number.isFinite(value) ? String(value) : "",
    scoring: { places },
    ...parseImages(raw, where, errors),
  };
}

function parseInfo(raw: Record<string, unknown>, where: string, errors: string[]): InfoQuestion {
  return {
    type: "info",
    text: parseText(raw, where, errors),
    answer: "",
    scoring: { correct: 0, wrong: 0 },
    ...parseImages(raw, where, errors),
  };
}

function parseQuestion(raw: unknown, n: number, errors: string[]): Question | null {
  const where = `Question ${n}`;
  if (!isObject(raw)) {
    errors.push(`${where} must be an object like { "text": ..., "answer": ... }.`);
    return null;
  }
  const type = String(raw.type ?? "buzzer");
  if (type === "buzzer") return parseBuzzer(raw, where, errors);
  if (type === "choice") return parseChoice(raw, where, errors);
  if (type === "double") return parseDouble(raw, where, errors);
  if (type === "closest") return parseClosest(raw, where, errors);
  if (type === "info") return parseInfo(raw, where, errors);
  errors.push(`${where}: unknown type "${type}". Supported: ${SUPPORTED_TYPES.map((t) => `"${t}"`).join(", ")}.`);
  return null;
}

export function parseQuiz(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON: ${e instanceof Error ? e.message : String(e)}`] };
  }
  if (!isObject(data)) return { ok: false, errors: ["The file must contain a JSON object."] };

  const errors: string[] = [];
  const title = typeof data.title === "string" && data.title.trim() ? data.title.trim() : "Quiz";
  if (!Array.isArray(data.questions) || data.questions.length === 0) {
    errors.push(`The file needs a "questions" list with at least one question.`);
    return { ok: false, errors };
  }

  const questions = data.questions
    .map((q, i) => parseQuestion(q, i + 1, errors))
    .filter((q): q is Question => q !== null);

  const buzzDelay = parseDelay(data.buzzDelay, "The quiz", errors) ?? DEFAULT_BUZZ_DELAY;
  return errors.length ? { ok: false, errors } : { ok: true, quiz: { title, questions, buzzDelay } };
}

const storageKey = (code: string) => `quizmass:quiz:${code}`;

export function loadQuiz(code: string): Quiz | null {
  const raw = localStorage.getItem(storageKey(code));
  if (!raw) return null;
  // A live quiz is built by the app and may leave answers blank or run a poll,
  // which the file checker would reject, so it is read back as it was saved.
  try {
    const data = JSON.parse(raw) as Quiz;
    if (data.live) return data;
  } catch {
    return null;
  }
  const result = parseQuiz(raw);
  return result.ok ? result.quiz : null;
}

export function saveQuiz(code: string, quiz: Quiz) {
  localStorage.setItem(storageKey(code), JSON.stringify(quiz));
}

// ---------- Describing a question, whatever its type ----------

/** The headline points a question is worth, for "+3 points" on screen. */
export function pointsFor(q: Question): number {
  if (q.type === "info") return 0;
  if (q.type === "closest") return q.scoring.places[0] ?? 0;
  return q.scoring.correct;
}

/** How a question scores, in words, for the host's preview. */
export function scoringLabel(q: Question): string {
  if (q.type === "info") return "no points";
  if (q.type === "choice" && q.answerIndex < 0) return "poll, no points";
  if (q.type === "closest") {
    const n = q.scoring.places.length;
    return `nearest ${n === 1 ? "guess" : `${n} guesses`}: ${q.scoring.places.join(" / ")}`;
  }
  return `+${q.scoring.correct}${q.scoring.wrong !== 0 ? ` / ${q.scoring.wrong} if wrong` : ""}`;
}

/** Seconds buzzers stay shut, for the types that have a buzz at all. */
export function delayFor(q: Question, quizDefault: number): number {
  if (q.type !== "buzzer" && q.type !== "double") return 0;
  return q.buzzDelay ?? quizDefault;
}

export const TYPE_LABELS: Record<Question["type"], string> = {
  buzzer: "Buzzer",
  choice: "Multiple choice",
  double: "Buzz-in",
  closest: "Closest guess",
  info: "Round card",
};
