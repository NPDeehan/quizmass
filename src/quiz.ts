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
 * Each question has a "type". New types (e.g. "closest") get their own
 * parser here, their own screens, and their own scoring.
 */

export interface BuzzerQuestion {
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

export type Question = BuzzerQuestion;

export interface Quiz {
  title: string;
  questions: Question[];
}

export const TEXT_MAX = 1000;
export const ANSWER_MAX = 500;
const PLANNED_TYPES = ["closest"];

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

function parseQuestion(raw: unknown, n: number, errors: string[]): Question | null {
  const where = `Question ${n}`;
  if (!isObject(raw)) {
    errors.push(`${where} must be an object like { "text": ..., "answer": ... }.`);
    return null;
  }
  const type = raw.type ?? "buzzer";
  if (type !== "buzzer") {
    errors.push(
      PLANNED_TYPES.includes(String(type))
        ? `${where}: type "${type}" isn't supported yet.`
        : `${where}: unknown type "${String(type)}". Supported: "buzzer".`,
    );
    return null;
  }

  const text = typeof raw.text === "string" ? raw.text.trim() : "";
  if (!text) errors.push(`${where} needs a "text".`);
  else if (text.length > TEXT_MAX) errors.push(`${where}: "text" is longer than ${TEXT_MAX} characters.`);

  const answerRaw = raw.answer;
  const answer =
    typeof answerRaw === "string" || typeof answerRaw === "number" ? String(answerRaw).trim() : "";
  if (!answer) errors.push(`${where} needs an "answer".`);
  else if (answer.length > ANSWER_MAX) errors.push(`${where}: "answer" is longer than ${ANSWER_MAX} characters.`);

  const scoring = isObject(raw.scoring) ? raw.scoring : {};
  if (raw.scoring !== undefined && !isObject(raw.scoring)) {
    errors.push(`${where}: "scoring" must be an object like { "correct": 1, "wrong": 0 }.`);
  }

  return {
    type: "buzzer",
    text,
    answer,
    scoring: {
      correct: numberOr(scoring.correct, 1, `${where} scoring.correct`, errors),
      wrong: numberOr(scoring.wrong, 0, `${where} scoring.wrong`, errors),
    },
  };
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

  return errors.length ? { ok: false, errors } : { ok: true, quiz: { title, questions } };
}

const storageKey = (code: string) => `quizmass:quiz:${code}`;

export function loadQuiz(code: string): Quiz | null {
  const raw = localStorage.getItem(storageKey(code));
  if (!raw) return null;
  const result = parseQuiz(raw);
  return result.ok ? result.quiz : null;
}

export function saveQuiz(code: string, quiz: Quiz) {
  localStorage.setItem(storageKey(code), JSON.stringify(quiz));
}
