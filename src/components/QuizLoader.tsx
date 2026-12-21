import { useState } from "react";
import { parseQuiz, saveQuiz, type Quiz } from "../quiz";

interface Props {
  code: string;
  quiz: Quiz | null;
  onLoaded: (quiz: Quiz) => void;
}

/** Load a quiz JSON file (pick or drag & drop), validate it and keep it locally. */
export default function QuizLoader({ code, quiz, onLoaded }: Props) {
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);

  async function load(file: File | undefined) {
    if (!file) return;
    const result = parseQuiz(await file.text());
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors([]);
    saveQuiz(code, result.quiz);
    onLoaded(result.quiz);
  }

  return (
    <div className="quiz-loader">
      <label
        className={dragging ? "dropzone dragging" : "dropzone"}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          load(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {quiz ? (
          <>
            <strong>{quiz.title}</strong>
            <span className="muted">
              {quiz.questions.length} question{quiz.questions.length === 1 ? "" : "s"} loaded. Click or
              drop another file to replace it.
            </span>
          </>
        ) : (
          <>
            <strong>Load your quiz file</strong>
            <span className="muted">Click to choose a .json file, or drop it here.</span>
          </>
        )}
      </label>

      <a className="small" href="./sample-quiz.json" download="sample-quiz.json">
        Download a sample quiz file
      </a>

      {errors.length > 0 && (
        <div className="error-box">
          <strong>That file can't be used:</strong>
          <ul>
            {errors.slice(0, 10).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
            {errors.length > 10 && <li>…and {errors.length - 10} more.</li>}
          </ul>
        </div>
      )}

      {quiz && (
        <details className="quiz-preview">
          <summary>Preview questions (with answers)</summary>
          <ol>
            {quiz.questions.map((q, i) => (
              <li key={i}>
                {q.text}
                {q.type === "choice" && (
                  <span className="muted small"> [{q.options.join(" / ")}]</span>
                )}{" "}
                <span className="answer-inline">{q.answer}</span>
                <span className="muted small">
                  {" "}
                  (+{q.scoring.correct}
                  {q.scoring.wrong !== 0 && ` / ${q.scoring.wrong} if wrong`})
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
