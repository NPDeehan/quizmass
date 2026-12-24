import { useEffect, useRef, useState } from "react";
import Composer, { type QuestionType } from "../components/Composer";
import QuizLoader from "../components/QuizLoader";
import Scoreboard from "../components/Scoreboard";
import {
  answeringUid,
  backToLobby,
  buzzOrder,
  correctVoterUids,
  expectedVoterUids,
  finishQuiz,
  markCorrect,
  markWrong,
  closestRanking,
  contendersFor,
  expectedGuesserUids,
  guesserUids,
  markDoubleCorrect,
  markDoubleWrong,
  nameOf,
  publishParts,
  removeAllPlayers,
  resetScores,
  revealAnswer,
  revealChoice,
  revealClosest,
  revealDouble,
  setPartsRight,
  showQuestion,
  startQuiz,
  voteCounts,
  voterUids,
} from "../game";
import { imageKey, loadImages, type QuizImages } from "../images";
import { sendLiveQuestion } from "../live";
import {
  loadQuiz,
  OPTION_LETTERS,
  scoringLabel,
  TYPE_LABELS,
  type BuzzerQuestion,
  type ChoiceQuestion,
  type ClosestQuestion,
  type DoubleQuestion,
  type Question,
  type Quiz,
} from "../quiz";
import { absoluteUrl, navigate } from "../router";
import { kickPlayer, playerList, useSession, type Session } from "../session";

/** Host control panel. Shows answers, so keep it off the projector. */
export default function HostPage({ code, uid }: { code: string; uid: string }) {
  const { loading, session, error } = useSession(code);
  const [quiz, setQuiz] = useState<Quiz | null>(() => loadQuiz(code));
  const [images, setImages] = useState<QuizImages>({});
  useEffect(() => {
    loadImages(code)
      .then(setImages)
      .catch(() => setImages({}));
  }, [code]);
  const onLoaded = (q: Quiz, imgs: QuizImages) => {
    setQuiz(q);
    setImages(imgs);
  };

  if (loading) return <main className="center muted">Loading session…</main>;
  if (error || !session) {
    return (
      <main className="center">
        <h1>Session {code} not found</h1>
        <button onClick={() => navigate("/")}>Back</button>
      </main>
    );
  }
  if (session.hostUid !== uid) {
    return (
      <main className="center">
        <h1>This is someone else's session</h1>
        <p className="muted">Only the browser that created it can host it.</p>
        <button onClick={() => navigate(`/join/${code}`)}>Join as a player instead</button>
      </main>
    );
  }

  const openScreen = () => window.open(absoluteUrl(`/screen/${code}`), `quizmass-screen-${code}`);

  return (
    <main className="control">
      <header className="control-header">
        <div>
          <span className="logo-small">QuizMass</span> <span className="muted">host controls ·</span>{" "}
          <strong className="code-chip">{code}</strong>
        </div>
        <div className="header-buttons">
          {session.status !== "lobby" && (
            <button
              className="secondary"
              title="Scores back to 0 and the join code back on screen"
              onClick={() =>
                confirm(
                  "Start over?\n\nAll scores go back to 0 and the join code returns to the big screen so new people can join. Players already in stay in.",
                ) && backToLobby(code)
              }
            >
              ↻ Start over
            </button>
          )}
          <button onClick={openScreen}>Open big screen ↗</button>
        </div>
      </header>
      <p className="warning">
        This page shows the answers. Put the <strong>big screen</strong> window on the projector, not
        this one.
      </p>

      <div className="control-body">
        <section className="control-main">
          {session.status === "lobby" && (
            <LobbyPanel code={code} session={session} quiz={quiz} images={images} onLoaded={onLoaded} />
          )}
          {session.status === "playing" &&
            (quiz && session.current && quiz.questions[session.current.index] ? (
              <>
                <PlayingPanel code={code} session={session} quiz={quiz} images={images} />
                {quiz.live && (
                  <NextUp
                    key={session.current.index}
                    code={code}
                    session={session}
                    quiz={quiz}
                    images={images}
                    onLoaded={onLoaded}
                  />
                )}
              </>
            ) : (
              <div className="panel">
                <h2>Quiz file missing</h2>
                <p className="muted">
                  The quiz is running but this browser doesn't have the quiz file. Load it again to
                  carry on.
                </p>
                <QuizLoader code={code} quiz={quiz} images={images} onLoaded={onLoaded} />
                <button className="secondary" onClick={() => finishQuiz(code)}>
                  End quiz
                </button>
              </div>
            ))}
          {session.status === "finished" && (
            <div className="panel">
              <h2>Quiz finished</h2>
              <p className="muted">The final scores are on the big screen.</p>
              <div className="control-actions">
                <button
                  onClick={() =>
                    confirm(
                      "Start over?\n\nAll scores go back to 0 and the join code returns to the big screen so new people can join. Players already in stay in.",
                    ) && backToLobby(code)
                  }
                >
                  ↻ Start over
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    if (!confirm("Start over AND remove everyone, so a new group can join from scratch?")) return;
                    backToLobby(code);
                    removeAllPlayers(code);
                  }}
                >
                  Start over with a new group
                </button>
              </div>
            </div>
          )}
        </section>

        <aside className="panel control-side">
          <h2>Scores</h2>
          <Scoreboard session={session} code={code} editable highlightUid={answeringUid(session)} />
          {Object.keys(session.scores ?? {}).length > 0 && (
            <button
              className="link"
              onClick={() => confirm("Set every score back to 0? The quiz carries on.") && resetScores(code)}
            >
              Set all scores to 0
            </button>
          )}
        </aside>
      </div>
    </main>
  );
}

function LobbyPanel({
  code,
  session,
  quiz,
  images,
  onLoaded,
}: {
  code: string;
  session: Session;
  quiz: Quiz | null;
  images: QuizImages;
  onLoaded: (q: Quiz, images: QuizImages) => void;
}) {
  const players = playerList(session);
  const [live, setLive] = useState(() => !!quiz?.live);
  const fileQuiz = quiz && !quiz.live ? quiz : null;
  return (
    <>
      <div className="panel">
        <h2>1. Questions</h2>
        <div className="type-chips" role="radiogroup" aria-label="Where the questions come from">
          {[
            { value: false, label: "Load a quiz file" },
            { value: true, label: "Make them up as I go" },
          ].map((m) => (
            <button
              key={m.label}
              type="button"
              role="radio"
              aria-checked={live === m.value}
              className={live === m.value ? "type-chip selected" : "type-chip"}
              onClick={() => setLive(m.value)}
            >
              {m.label}
            </button>
          ))}
        </div>
        {!live && <QuizLoader code={code} quiz={fileQuiz} images={images} onLoaded={onLoaded} />}
      </div>

      <div className="panel">
        <h2>
          2. Players <span className="count">{players.length}</span>
        </h2>
        <p className="muted small">
          Players join at <span className="join-url">{absoluteUrl(`/join/${code}`)}</span>
        </p>
        {players.length === 0 ? (
          <p className="muted">Nobody has joined yet.</p>
        ) : (
          <>
          <ul className="chip-list">
            {players.map((p) => (
              <li key={p.uid} className={p.online ? "chip" : "chip offline"}>
                <span className="dot" />
                {p.name}
                <button
                  className="chip-x"
                  title={`Remove ${p.name}`}
                  onClick={() => confirm(`Remove ${p.name} from the session?`) && kickPlayer(code, p.uid)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          <button
            className="link"
            onClick={() =>
              confirm(`Remove all ${players.length} players? They'll have to join again.`) &&
              removeAllPlayers(code)
            }
          >
            Remove everyone
          </button>
          </>
        )}
      </div>

      {live ? (
        <div className="panel">
          <h2>3. First question</h2>
          <Composer
            initialType="buzzer"
            sendLabel="Send to players"
            disabled={players.length === 0}
            onSend={async (question, picture) => {
              const next = await sendLiveQuestion({ code, quiz: null, images, question, picture });
              onLoaded(next.quiz, next.images);
            }}
          />
          {players.length === 0 && <p className="muted small">Waiting for at least one player.</p>}
        </div>
      ) : (
        <div className="panel">
          <h2>3. Go</h2>
          <button
            className="big"
            disabled={!fileQuiz || players.length === 0}
            onClick={() => fileQuiz && startQuiz(code, fileQuiz, images)}
          >
            Start quiz
          </button>
          {!fileQuiz && <p className="muted small">Load a quiz file first.</p>}
          {fileQuiz && players.length === 0 && <p className="muted small">Waiting for at least one player.</p>}
        </div>
      )}
    </>
  );
}

/**
 * Live mode, under the current question: ask the same type again, switch type,
 * or wrap up. While a question is still open it stays out of the way.
 */
function NextUp({
  code,
  session,
  quiz,
  images,
  onLoaded,
}: {
  code: string;
  session: Session;
  quiz: Quiz;
  images: QuizImages;
  onLoaded: (q: Quiz, images: QuizImages) => void;
}) {
  const cur = session.current!;
  const last: Question = quiz.questions[cur.index];
  const [composing, setComposing] = useState<QuestionType | null>(null);
  const open = cur.state === "open";
  const another = last.type === "info" ? "round card" : `${TYPE_LABELS[last.type].toLowerCase()} question`;

  function start(type: QuestionType) {
    if (open && !confirm("This question is still open. Leave it and write a new one?")) return;
    setComposing(type);
  }

  if (composing) {
    return (
      <div className="panel">
        <h2>Next question</h2>
        <Composer
          initialType={composing}
          sendLabel="Send to players"
          onSend={async (question, picture) => {
            const next = await sendLiveQuestion({ code, quiz, images, question, picture });
            onLoaded(next.quiz, next.images);
          }}
        />
        <button className="link" onClick={() => setComposing(null)}>
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="panel">
      {!open && <h2>What next?</h2>}
      <div className="control-actions">
        {!open && <button onClick={() => start(last.type)}>Another {another}</button>}
        <button className="secondary" onClick={() => start(last.type)} hidden={!open}>
          Skip to a new question
        </button>
        {!open && (
          <button className="secondary" onClick={() => start(last.type === "choice" ? "buzzer" : "choice")}>
            A different type
          </button>
        )}
        <button
          className="secondary"
          onClick={() => confirm("End the quiz and show the final scores?") && finishQuiz(code)}
        >
          End quiz
        </button>
      </div>
    </div>
  );
}

function PlayingPanel({
  code,
  session,
  quiz,
  images,
}: {
  code: string;
  session: Session;
  quiz: Quiz;
  images: QuizImages;
}) {
  const cur = session.current!;
  const q = quiz.questions[cur.index];
  const isLast = cur.index >= quiz.questions.length - 1;
  const [busy, setBusy] = useState(false);

  const act = (fn: () => Promise<unknown>) => async () => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  function next() {
    if (cur.state === "open" && !confirm("This question is still open. Skip to the next one?")) return;
    act(() => (isLast ? finishQuiz(code) : showQuestion(code, quiz, cur.index + 1, images)))();
  }

  const reveal =
    q.type === "choice"
      ? () => revealChoice(code, q, session, images)
      : q.type === "double"
        ? () => revealDouble(code, q, cur.index, images)
        : q.type === "closest"
          ? () => revealClosest(code, q, session, images)
          : q.type === "info"
            ? async () => {}
            : () => revealAnswer(code, q, cur.index, images);
  const pic = images[imageKey(cur.index, "image")];
  const revealPic = images[imageKey(cur.index, "revealImage")];

  return (
    <div className="panel">
      <p className="muted">
        {quiz.live
          ? q.type === "info"
            ? "Round card"
            : `Question ${cur.qNum ?? cur.index + 1} · ${TYPE_LABELS[q.type]} · ${scoringLabel(q)}`
          : q.type === "info"
          ? `Round card · ${cur.index + 1} of ${quiz.questions.length} on the running order`
          : `Question ${cur.qNum ?? cur.index + 1} of ${quiz.questions.filter((x) => x.type !== "info").length} · ${
              q.type === "double" ? `Buzz-in, ${q.parts.length} parts` : TYPE_LABELS[q.type]
            } · ${scoringLabel(q)}`}
      </p>
      <h2 className="control-question">{q.text}</h2>
      {(pic || revealPic) && (
        <div className="control-pics">
          {pic && <img src={pic.src} alt="Question picture" />}
          {revealPic && (
            <figure>
              <img src={revealPic.src} alt="Reveal picture" />
              <figcaption className="muted small">after the reveal</figcaption>
            </figure>
          )}
        </div>
      )}

      {q.type !== cur.type ? (
        <p className="error">This question doesn't match the quiz file loaded here. Skip it or reload the file.</p>
      ) : q.type === "choice" ? (
        <ChoiceControls code={code} session={session} q={q} images={images} />
      ) : q.type === "double" ? (
        <DoubleControls code={code} session={session} q={q} images={images} busy={busy} act={act} />
      ) : q.type === "closest" ? (
        <ClosestControls code={code} session={session} q={q} images={images} />
      ) : q.type === "info" ? (
        <p className="muted">Nothing to answer — this one just goes up on the big screen.</p>
      ) : (
        <BuzzerControls code={code} session={session} q={q} images={images} busy={busy} act={act} />
      )}

      <div className="control-actions">
        {cur.state === "open" && q.type !== "info" && (
          <button className="secondary" disabled={busy} onClick={act(reveal)}>
            {q.type === "choice"
              ? "Close voting & reveal"
              : q.type === "closest"
                ? "Close guesses & reveal"
                : q.type === "double"
                  ? "Reveal both answers"
                  : "Reveal answer"}
          </button>
        )}
        {!quiz.live && (
          <button disabled={busy} onClick={next}>
            {isLast ? "Finish quiz" : "Next question →"}
          </button>
        )}
      </div>
    </div>
  );
}

function BuzzerControls({
  code,
  session,
  q,
  images,
  busy,
  act,
}: {
  code: string;
  session: Session;
  q: BuzzerQuestion;
  images: QuizImages;
  busy: boolean;
  act: (fn: () => Promise<unknown>) => () => void;
}) {
  const cur = session.current!;
  const answering = answeringUid(session);
  const order = buzzOrder(session);

  return (
    <>
      {q.answer && (
        <div className="answer-box">
          <span className="muted small">Answer</span>
          <strong>{q.answer}</strong>
        </div>
      )}

      {cur.state === "open" && answering && (
        <div className="judge">
          <div className="judge-name">{nameOf(session, answering)} is answering</div>
          <div className="judge-buttons">
            <button className="ok" disabled={busy} onClick={act(() => markCorrect(code, answering, q, cur.index, images))}>
              ✓ Correct
            </button>
            <button className="bad" disabled={busy} onClick={act(() => markWrong(code, answering, q))}>
              ✗ Wrong
            </button>
          </div>
        </div>
      )}
      {cur.state === "open" && !answering && (
        <div className="judge waiting">
          {order.length === 0 ? "Buzzers open. Waiting for someone to buzz…" : "Nobody left in the queue. Buzzers are still open."}
        </div>
      )}
      {cur.state === "closed" && (
        <div className="judge done">
          {cur.correctUid ? `${nameOf(session, cur.correctUid)} got it!` : "Answer revealed."}
        </div>
      )}

      {order.length > 0 && (
        <ol className="queue">
          {order.map((u) => (
            <li
              key={u}
              className={cur.lockedOut?.[u] ? "locked" : u === answering ? "answering" : u === cur.correctUid ? "correct" : ""}
            >
              {nameOf(session, u)}
              {cur.lockedOut?.[u] && <span className="muted small"> (wrong)</span>}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/**
 * Buzz-in question with several parts. Whoever buzzes first has it alone —
 * no queue — and must get every part right. The host ticks off each part;
 * any ✗ ends that attempt and throws it open to everyone else.
 */
function DoubleControls({
  code,
  session,
  q,
  images,
  busy,
  act,
}: {
  code: string;
  session: Session;
  q: DoubleQuestion;
  images: QuizImages;
  busy: boolean;
  act: (fn: () => Promise<unknown>) => () => void;
}) {
  const cur = session.current!;
  const claimer = cur.claimedBy && session.players?.[cur.claimedBy] ? cur.claimedBy : null;
  const right = cur.partsRight ?? 0;
  const lockedOut = Object.keys(cur.lockedOut ?? {}).filter((u) => session.players?.[u]);
  const left = contendersFor(session);

  // Publish the part texts as soon as somebody buzzes; they stay hidden
  // until then so nobody knows what they are buzzing for.
  const published = (cur.parts?.length ?? 0) > 0;
  useEffect(() => {
    if (claimer && !published) publishParts(code, q);
  }, [claimer, published, code, q]);

  function judge(partIndex: number, correct: boolean) {
    if (!claimer) return;
    if (!correct) return markDoubleWrong(code, claimer, q);
    const next = partIndex + 1;
    return next >= q.parts.length
      ? markDoubleCorrect(code, claimer, q, cur.index, images)
      : setPartsRight(code, next);
  }

  return (
    <>
      <ol className="parts-host">
        {q.parts.map((part, i) => {
          const done = i < right;
          const active = claimer && cur.state === "open" && i === right;
          return (
            <li key={i} className={done ? "done" : active ? "active" : undefined}>
              <div className="part-text">
                {done && <span className="tick">✓</span>}
                {part.text}
              </div>
              <div className="answer-box">
                <span className="muted small">Answer</span>
                <strong>{part.answer || "—"}</strong>
              </div>
              {active && (
                <div className="judge-buttons">
                  <button className="ok" disabled={busy} onClick={act(() => judge(i, true) ?? Promise.resolve())}>
                    ✓ Right
                  </button>
                  <button className="bad" disabled={busy} onClick={act(() => judge(i, false) ?? Promise.resolve())}>
                    ✗ Wrong — hand it over
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {cur.state === "closed" ? (
        <div className="judge done">
          {cur.correctUid ? `${nameOf(session, cur.correctUid)} got them all!` : "Answers revealed."}
        </div>
      ) : claimer ? (
        <div className="judge">
          <div className="judge-name">
            {nameOf(session, claimer)} is answering · part {Math.min(right + 1, q.parts.length)} of {q.parts.length}
          </div>
          <p className="muted small">They have to get every part right. One wrong and it goes back to the room.</p>
        </div>
      ) : (
        <div className="judge waiting">
          {left.length === 0
            ? "Everyone has had a go. Reveal the answers."
            : `Buzzers open to ${left.length} player${left.length === 1 ? "" : "s"}. First to buzz takes it — no queue.`}
        </div>
      )}

      {lockedOut.length > 0 && (
        <p className="small muted">
          Out of this one: {lockedOut.map((u) => nameOf(session, u)).join(", ")}
        </p>
      )}
    </>
  );
}

/**
 * Closest guess: everyone types a number, and the nearest take the points.
 * Nobody races anyone, so it reveals once everybody connected has guessed.
 */
function ClosestControls({
  code,
  session,
  q,
  images,
}: {
  code: string;
  session: Session;
  q: ClosestQuestion;
  images: QuizImages;
}) {
  const cur = session.current!;
  const guessed = guesserUids(session);
  const expected = expectedGuesserUids(session);
  const missing = expected.filter((u) => cur.guesses?.[u] === undefined);
  const allIn = cur.state === "open" && guessed.length > 0 && missing.length === 0;
  const ranking = closestRanking(session, q.answerValue, q.scoring.places);

  const latest = useRef(session);
  latest.current = session;
  useEffect(() => {
    if (!allIn) return;
    const t = setTimeout(() => revealClosest(code, q, latest.current, images), AUTO_REVEAL_DELAY_MS);
    return () => clearTimeout(t);
  }, [allIn, code, q, images]);

  return (
    <>
      <div className="answer-box">
        <span className="muted small">The real figure</span>
        <strong>{q.answer}</strong>
      </div>

      {ranking.length > 0 && (
        <ol className="guess-list">
          {ranking.map((r) => (
            <li key={r.uid} className={cur.state === "closed" && r.points > 0 ? "scored" : undefined}>
              <span className="rank">{cur.state === "closed" ? r.place : "·"}</span>
              <span className="name">{nameOf(session, r.uid)}</span>
              <span className="guess-value">{r.guess.toLocaleString()}</span>
              {cur.state === "closed" && (
                <span className="muted small">
                  {r.away.toLocaleString()} out{r.points !== 0 && ` · +${r.points}`}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}

      {cur.state === "open" ? (
        <div className="judge waiting">
          {guessed.length} of {expected.length} guessed
          {allIn
            ? ". Everyone's in, revealing…"
            : missing.length > 0 && ` · waiting for ${missing.map((u) => nameOf(session, u)).join(", ")}`}
        </div>
      ) : (
        <div className="judge done">
          {ranking.filter((r) => r.points > 0).length} scored.
        </div>
      )}
    </>
  );
}

/** Seconds to wait after the last vote before revealing, so it doesn't feel abrupt. */
const AUTO_REVEAL_DELAY_MS = 1500;

function ChoiceControls({
  code,
  session,
  q,
  images,
}: {
  code: string;
  session: Session;
  q: ChoiceQuestion;
  images: QuizImages;
}) {
  const cur = session.current!;
  const counts = voteCounts(session);
  const voted = voterUids(session);
  const expected = expectedVoterUids(session);
  const missing = expected.filter((u) => cur.votes?.[u] === undefined);
  const allIn = cur.state === "open" && voted.length > 0 && missing.length === 0;

  // Reveal automatically once everyone connected has voted.
  const latest = useRef(session);
  latest.current = session;
  useEffect(() => {
    if (!allIn) return;
    const t = setTimeout(() => revealChoice(code, q, latest.current, images), AUTO_REVEAL_DELAY_MS);
    return () => clearTimeout(t);
  }, [allIn, code, q, images]);

  return (
    <>
      <ul className="choice-host">
        {q.options.map((opt, i) => (
          <li key={i} className={i === q.answerIndex ? "right" : undefined}>
            <span className={`letter opt-${i}`}>{OPTION_LETTERS[i]}</span>
            <span className="opt-text">{opt}</span>
            {i === q.answerIndex && <span className="small">✓ answer</span>}
            <span className="opt-count">{counts[i]}</span>
          </li>
        ))}
      </ul>

      {cur.state === "open" ? (
        <div className="judge waiting">
          {voted.length} of {expected.length} answered
          {allIn
            ? ". Everyone's in, revealing…"
            : missing.length > 0 && ` · waiting for ${missing.map((u) => nameOf(session, u)).join(", ")}`}
        </div>
      ) : (
        <div className="judge done">
          {q.answerIndex < 0
            ? `Poll closed, ${voted.length} voted.`
            : `${correctVoterUids(session).length} of ${voted.length} got it right.`}
        </div>
      )}
    </>
  );
}
