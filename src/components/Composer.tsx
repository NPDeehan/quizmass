import { useState } from "react";
import { shrink } from "../images";
import {
  DEFAULT_BUZZ_DELAY,
  MAX_BUZZ_DELAY,
  OPTIONS_MAX,
  OPTIONS_MIN,
  OPTION_LETTERS,
  PARTS_MAX,
  PARTS_MIN,
  TYPE_LABELS,
  type Question,
} from "../quiz";

export type QuestionType = Question["type"];

export const TYPE_ORDER: QuestionType[] = ["buzzer", "choice", "closest", "double", "info"];

const PLACE_PRESETS = [
  { label: "Nearest one gets 1", places: [1] },
  { label: "Nearest three get 1 each", places: [1, 1, 1] },
  { label: "3 / 2 / 1 for the nearest three", places: [3, 2, 1] },
];

interface Props {
  initialType: QuestionType;
  sendLabel: string;
  disabled?: boolean;
  /** Returns once the question is on screen. */
  onSend: (question: Question, picture: string | null) => Promise<unknown>;
}

/** The host types a question here and sends it straight to the players. */
export default function Composer({ initialType, sendLabel, disabled, onSend }: Props) {
  const [type, setType] = useState<QuestionType>(initialType);
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correct, setCorrect] = useState(-1);
  const [parts, setParts] = useState([
    { text: "", answer: "" },
    { text: "", answer: "" },
  ]);
  const [points, setPoints] = useState("1");
  const [penalty, setPenalty] = useState("0");
  const [places, setPlaces] = useState(1);
  const [delay, setDelay] = useState(String(DEFAULT_BUZZ_DELAY));
  const [picture, setPicture] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function addPicture(file: File | null | undefined) {
    if (!file) return;
    setError(null);
    try {
      setPicture(await shrink(file));
    } catch {
      setError("Couldn't read that picture.");
    }
  }

  function onPaste(e: React.ClipboardEvent) {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (file) {
      e.preventDefault();
      addPicture(file);
    }
  }

  /** The finished question, or a string saying what is still missing. */
  function build(): Question | string {
    const body = text.trim();
    const correctPoints = Number(points) || 0;
    const wrongPoints = -Math.abs(Number(penalty) || 0);
    const scoring = { correct: correctPoints, wrong: wrongPoints };
    const buzzDelay = Math.min(MAX_BUZZ_DELAY, Math.max(0, Number(delay) || 0));

    if (type === "buzzer") {
      return { type, text: body || "Buzz in!", answer: answer.trim(), scoring, buzzDelay };
    }
    if (!body) return type === "info" ? "Type what the card should say." : "Type the question.";
    if (type === "info") return { type, text: body, answer: "", scoring: { correct: 0, wrong: 0 } };

    if (type === "choice") {
      // Blank boxes are dropped, so the ticked option has to be found again.
      const filled = options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
      if (filled.length < OPTIONS_MIN) return `Give at least ${OPTIONS_MIN} options.`;
      const list = filled.map((x) => x.o);
      if (new Set(list.map((o) => o.toLowerCase())).size !== list.length) return "Two options are the same.";
      const answerIndex = filled.findIndex((x) => x.i === correct);
      return {
        type,
        text: body,
        options: list,
        answerIndex,
        answer: list[answerIndex] ?? "",
        scoring: answerIndex < 0 ? { correct: 0, wrong: 0 } : scoring,
      };
    }

    if (type === "closest") {
      const value = Number(answer.replace(/[,\s]/g, ""));
      if (!answer.trim() || !Number.isFinite(value)) return "Give the real figure, as a number.";
      return {
        type,
        text: body,
        answerValue: value,
        answer: String(value),
        scoring: { places: PLACE_PRESETS[places].places },
      };
    }

    const list = parts.map((p) => ({ text: p.text.trim(), answer: p.answer.trim() }));
    if (list.some((p) => !p.text)) return "Fill in every part.";
    return {
      type: "double",
      text: body,
      parts: list,
      answer: list.map((p) => p.answer).join(" + "),
      scoring,
      buzzDelay,
    };
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const built = build();
    if (typeof built === "string") {
      setError(built);
      return;
    }
    setError(null);
    setSending(true);
    try {
      await onSend(built, picture);
    } catch (err) {
      setError(`That didn't send: ${err instanceof Error ? err.message : String(err)}`);
      setSending(false);
    }
  }

  const buzzes = type === "buzzer" || type === "double";
  const scored = buzzes || (type === "choice" && correct >= 0);

  return (
    <form className="composer" onSubmit={send} onPaste={onPaste}>
      <div className="type-chips" role="radiogroup" aria-label="Question type">
        {TYPE_ORDER.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={t === type}
            className={t === type ? "type-chip selected" : "type-chip"}
            onClick={() => {
              setType(t);
              setError(null);
            }}
          >
            {TYPE_LABELS[t]}
          </button>
        ))}
      </div>

      <label className="field">
        {type === "info" ? "What the card says" : type === "double" ? "Lead-in (shown before anyone buzzes)" : "Question"}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={type === "info" ? 3 : 2}
          maxLength={1000}
          placeholder={type === "buzzer" ? "Leave blank if you're reading it out" : ""}
          autoFocus
        />
      </label>

      {type === "buzzer" && (
        <label className="field">
          Answer (only you see it until the reveal)
          <input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={500} placeholder="Optional" />
        </label>
      )}

      {type === "closest" && (
        <>
          <label className="field">
            The real figure
            <input value={answer} onChange={(e) => setAnswer(e.target.value)} inputMode="decimal" />
          </label>
          <label className="field">
            Who scores
            <select value={places} onChange={(e) => setPlaces(Number(e.target.value))}>
              {PLACE_PRESETS.map((p, i) => (
                <option key={p.label} value={i}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {type === "choice" && (
        <fieldset className="field">
          <legend>Options. Tick the right one, or none to run a poll.</legend>
          {options.map((o, i) => (
            <div className="option-row" key={i}>
              <input
                type="checkbox"
                checked={correct === i}
                onChange={() => setCorrect(correct === i ? -1 : i)}
                aria-label={`Option ${OPTION_LETTERS[i]} is correct`}
              />
              <span className={`letter opt-${i}`}>{OPTION_LETTERS[i]}</span>
              <input
                value={o}
                maxLength={200}
                onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
                aria-label={`Option ${OPTION_LETTERS[i]}`}
              />
              {options.length > OPTIONS_MIN && (
                <button
                  type="button"
                  className="chip-x"
                  title="Remove this option"
                  onClick={() => {
                    setOptions(options.filter((_, j) => j !== i));
                    setCorrect(correct === i ? -1 : correct > i ? correct - 1 : correct);
                  }}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          {options.length < OPTIONS_MAX && (
            <button type="button" className="link" onClick={() => setOptions([...options, ""])}>
              + Add an option
            </button>
          )}
        </fieldset>
      )}

      {type === "double" && (
        <fieldset className="field">
          <legend>Parts. They must get all of them.</legend>
          {parts.map((p, i) => (
            <div className="part-row" key={i}>
              <input
                value={p.text}
                maxLength={1000}
                placeholder={`Part ${i + 1} question`}
                onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
              />
              <input
                value={p.answer}
                maxLength={500}
                placeholder="Answer (optional)"
                onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))}
              />
              {parts.length > PARTS_MIN && (
                <button
                  type="button"
                  className="chip-x"
                  title="Remove this part"
                  onClick={() => setParts(parts.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          {parts.length < PARTS_MAX && (
            <button type="button" className="link" onClick={() => setParts([...parts, { text: "", answer: "" }])}>
              + Add a part
            </button>
          )}
        </fieldset>
      )}

      {(scored || buzzes) && (
        <div className="number-row">
          {scored && (
            <>
              <label className="field">
                Points
                <input type="number" min="0" value={points} onChange={(e) => setPoints(e.target.value)} />
              </label>
              <label className="field">
                Lose if wrong
                <input type="number" min="0" value={penalty} onChange={(e) => setPenalty(e.target.value)} />
              </label>
            </>
          )}
          {buzzes && (
            <label className="field">
              Buzzers open after (s)
              <input type="number" min="0" max={MAX_BUZZ_DELAY} value={delay} onChange={(e) => setDelay(e.target.value)} />
            </label>
          )}
        </div>
      )}

      <div className="picture-row">
        {picture ? (
          <>
            <img src={picture} alt="Question picture" />
            <button type="button" className="link" onClick={() => setPicture(null)}>
              Remove picture
            </button>
          </>
        ) : (
          <label className="link-like">
            Add a picture…
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                addPicture(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {!picture && <span className="muted small">or paste one</span>}
      </div>

      {error && <p className="error">{error}</p>}
      <button type="submit" className="big" disabled={disabled || sending}>
        {sending ? "Sending…" : sendLabel}
      </button>
    </form>
  );
}
