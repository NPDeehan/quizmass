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

/** Every picture the quiz asks for, as question number + field. */
function wantedPictures(quiz: Quiz) {
  const out: Array<{ index: number; field: "image" | "revealImage" }> = [];
  quiz.questions.forEach((q, index) => {
    for (const field of ["image", "revealImage"] as const) if (q[field]) out.push({ index, field });
  });
  return out;
}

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

  async function prepare(forQuiz: Quiz, picked: Picked, existing: QuizImages) {
    const files = indexFiles(picked.filter((p) => isImageFile(p.file.name)));
    setProgress("Preparing pictures…");
    try {
      const prepared = await prepareImages(forQuiz, files, existing, (done, total) =>
        setProgress(total ? `Preparing pictures ${done} of ${total}…` : null),
      );
      saveQuiz(code, forQuiz);
      await saveImages(code, prepared.images);
      setIssues(prepared.issues);
      onLoaded(forQuiz, prepared.images);
    } catch (e) {
      setErrors([`Couldn't prepare the pictures: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setProgress(null);
    }
  }

  /** Dropping or picking a quiz: needs exactly one .json, plus any pictures. */
  async function loadQuizFiles(picked: Picked) {
    if (picked.length === 0) return;
    const jsons = picked.filter((p) => p.file.name.toLowerCase().endsWith(".json"));

    // Only pictures, and a quiz is already loaded: treat it as adding pictures.
    if (jsons.length === 0 && quiz && picked.some((p) => isImageFile(p.file.name))) {
      setErrors([]);
      return prepare(quiz, picked, images);
    }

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
    await prepare(result.quiz, picked, images);
  }

  const asPicked = (list: FileList | null): Picked =>
    Array.from(list ?? []).map((file) => ({ file, path: file.webkitRelativePath || file.name }));

  const ready = quiz ? wantedPictures(quiz).filter((w) => images[imageKey(w.index, w.field)]).length : 0;
  const wanted = quiz ? wantedPictures(quiz).length : 0;
  const missing = wanted - ready;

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
          loadQuizFiles(await filesFromDrop(e.dataTransfer));
        }}
      >
        <input
          type="file"
          multiple
          accept=".json,application/json,image/*"
          hidden
          onChange={(e) => {
            loadQuizFiles(asPicked(e.target.files));
            e.target.value = "";
          }}
        />
        {progress ? (
          <strong>{progress}</strong>
        ) : quiz ? (
          <>
            <strong>{quiz.title}</strong>
            <span className="muted">
              {quiz.questions.length} question{quiz.questions.length === 1 ? "" : "s"}
              {wanted > 0 &&
                (missing > 0 ? ` · ⚠ ${missing} of ${wanted} pictures missing` : ` · ${ready} pictures ready`)}
            </span>
            <span className="muted small">Click or drop another quiz to replace it.</span>
          </>
        ) : (
          <>
            <strong>Load your quiz</strong>
            <span className="muted">
              Drop the whole quiz folder here, or click to choose the .json file{" "}
              <strong>and its pictures together</strong>.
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
              loadQuizFiles(asPicked(e.target.files));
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

      {quiz && missing > 0 && !progress && (
        <div className="error-box">
          <strong>
            {missing} picture{missing === 1 ? "" : "s"} missing — {missing === 1 ? "that question" : "those questions"}{" "}
            will have no picture.
          </strong>
          <p className="small">
            Pictures stay on this computer, so they have to be loaded with the quiz. Add them now:
          </p>
          <div className="loader-links">
            <label className="button-like">
              Choose the picture files…
              <input
                type="file"
                hidden
                multiple
                accept="image/*"
                onChange={(e) => {
                  const picked = asPicked(e.target.files);
                  e.target.value = "";
                  if (quiz) prepare(quiz, picked, images);
                }}
              />
            </label>
            <label className="button-like secondary-like">
              Choose their folder…
              <input
                type="file"
                hidden
                {...{ webkitdirectory: "", directory: "" }}
                onChange={(e) => {
                  const picked = asPicked(e.target.files);
                  e.target.value = "";
                  if (quiz) prepare(quiz, picked, images);
                }}
              />
            </label>
          </div>
          <ul className="small">
            {issues
              .filter((i) => i.level === "error")
              .map((i, n) => (
                <li key={n}>
                  Question {i.question} {i.field === "revealImage" ? "reveal picture" : "picture"}:{" "}
                  <code>{i.ref.length > 60 ? `${i.ref.slice(0, 57)}…` : i.ref}</code>
                </li>
              ))}
          </ul>
        </div>
      )}

      {issues.some((i) => i.level === "warning") && (
        <div className="warn-box">
          <strong>Worth knowing:</strong>
          <ul>
            {issues
              .filter((i) => i.level === "warning")
              .map((i, n) => (
                <li key={n}>
                  Question {i.question} {i.field === "revealImage" ? "reveal picture" : "picture"} (
                  <code>{i.ref.length > 60 ? `${i.ref.slice(0, 57)}…` : i.ref}</code>): {i.message}
                </li>
              ))}
          </ul>
        </div>
      )}

      {quiz && (
        <details className="quiz-preview">
          <summary>Preview questions (with answers)</summary>
          <ol>
            {quiz.questions.map((q, i) => {
              const pic = images[imageKey(i, "image")];
              const reveal = images[imageKey(i, "revealImage")];
              const lacking = (q.image && !pic) || (q.revealImage && !reveal);
              return (
                <li key={i}>
                  {(pic || reveal) && (
                    <span className="thumbs">
                      {pic && <img src={pic.src} alt="" />}
                      {reveal && <img src={reveal.src} alt="" title="Shown after the reveal" />}
                    </span>
                  )}
                  {lacking && <span className="no-pic" title="Picture missing">🚫</span>}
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
