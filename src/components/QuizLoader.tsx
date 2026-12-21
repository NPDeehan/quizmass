import { useState } from "react";
import {
  filesFromDrop,
  imageKey,
  indexFiles,
  isImageFile,
  prepareImages,
  saveImages,
  type ImageIssue,
  type QuizImages,
} from "../images";
import { parseQuiz, saveQuiz, type Quiz } from "../quiz";

interface Props {
  code: string;
  quiz: Quiz | null;
  images: QuizImages;
  onLoaded: (quiz: Quiz, images: QuizImages) => void;
}

type Picked = Array<{ file: File; path: string }>;

/**
 * Load a quiz: a .json file on its own, or together with its pictures
 * (pick several files, pick the folder, or drop either). Validates the quiz,
 * prepares the pictures, and keeps everything in this browser.
 */
export default function QuizLoader({ code, quiz, images, onLoaded }: Props) {
  const [errors, setErrors] = useState<string[]>([]);
  const [issues, setIssues] = useState<ImageIssue[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function load(picked: Picked) {
    if (picked.length === 0) return;
    const jsons = picked.filter((p) => p.file.name.toLowerCase().endsWith(".json"));
    if (jsons.length !== 1) {
      setIssues([]);
      setErrors([
        jsons.length === 0
          ? "No quiz file found. Include the .json quiz file."
          : `Found ${jsons.length} .json files (${jsons.map((j) => j.file.name).join(", ")}). Load one quiz at a time.`,
      ]);
      return;
    }

    const result = parseQuiz(await jsons[0].file.text());
    if (!result.ok) {
      setIssues([]);
      setErrors(result.errors);
      return;
    }
    setErrors([]);

    const files = indexFiles(picked.filter((p) => isImageFile(p.file.name)));
    setProgress("Preparing pictures…");
    try {
      const prepared = await prepareImages(result.quiz, files, (done, total) =>
        setProgress(total ? `Preparing pictures ${done} of ${total}…` : null),
      );
      saveQuiz(code, result.quiz);
      await saveImages(code, prepared.images);
      setIssues(prepared.issues);
      onLoaded(result.quiz, prepared.images);
    } catch (e) {
      setErrors([`Couldn't prepare the pictures: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setProgress(null);
    }
  }

  const fromInput = (list: FileList | null) =>
    load(Array.from(list ?? []).map((file) => ({ file, path: file.webkitRelativePath || file.name })));

  return (
    <div className="quiz-loader">
      <label
        className={dragging ? "dropzone dragging" : "dropzone"}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragging(false);
          load(await filesFromDrop(e.dataTransfer));
        }}
      >
        <input
          type="file"
          multiple
          accept=".json,application/json,image/*"
          hidden
          onChange={(e) => {
            fromInput(e.target.files);
            e.target.value = "";
          }}
        />
        {progress ? (
          <strong>{progress}</strong>
        ) : quiz ? (
          <>
            <strong>{quiz.title}</strong>
            <span className="muted">
              {quiz.questions.length} question{quiz.questions.length === 1 ? "" : "s"} loaded. Click or
              drop another quiz to replace it.
            </span>
          </>
        ) : (
          <>
            <strong>Load your quiz</strong>
            <span className="muted">
              Click to choose the .json file (and its pictures), or drop the quiz folder here.
            </span>
          </>
        )}
      </label>

      <div className="loader-links small">
        <label className="link-like">
          Choose a quiz folder…
          <input
            type="file"
            hidden
            // Folder picking: supported by all current desktop browsers.
            {...{ webkitdirectory: "", directory: "" }}
            onChange={(e) => {
              fromInput(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <a href="./sample-quiz.json" download="sample-quiz.json">
          Download a sample quiz file
        </a>
      </div>

      {errors.length > 0 && (
        <div className="error-box">
          <strong>That can't be used:</strong>
          <ul>
            {errors.slice(0, 10).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
            {errors.length > 10 && <li>…and {errors.length - 10} more.</li>}
          </ul>
        </div>
      )}

      {issues.length > 0 && (
        <div className={issues.some((i) => i.level === "error") ? "error-box" : "warn-box"}>
          <strong>Picture problems:</strong>
          <ul>
            {issues.map((i, n) => (
              <li key={n}>
                Question {i.question} {i.field === "revealImage" ? "reveal picture" : "picture"} (
                <code>{i.ref.length > 60 ? `${i.ref.slice(0, 57)}…` : i.ref}</code>): {i.message}
              </li>
            ))}
          </ul>
          {issues.some((i) => i.level === "error") && (
            <p className="small">Those questions will be shown without the missing picture.</p>
          )}
        </div>
      )}

      {quiz && (
        <details className="quiz-preview">
          <summary>Preview questions (with answers)</summary>
          <ol>
            {quiz.questions.map((q, i) => {
              const pic = images[imageKey(i, "image")];
              const reveal = images[imageKey(i, "revealImage")];
              return (
                <li key={i}>
                  {(pic || reveal) && (
                    <span className="thumbs">
                      {pic && <img src={pic.src} alt="" />}
                      {reveal && <img src={reveal.src} alt="" title="Shown after the reveal" />}
                    </span>
                  )}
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
              );
            })}
          </ol>
        </details>
      )}
    </div>
  );
}
