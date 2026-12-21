import { useState } from "react";
import QuizLoader from "../components/QuizLoader";
import Scoreboard from "../components/Scoreboard";
import {
  answeringUid,
  backToLobby,
  buzzOrder,
  finishQuiz,
  markCorrect,
  markWrong,
  nameOf,
  revealAnswer,
  showQuestion,
  startQuiz,
} from "../game";
import { loadQuiz, type Quiz } from "../quiz";
import { absoluteUrl, navigate } from "../router";
import { kickPlayer, playerList, useSession, type Session } from "../session";

/** Host control panel. Shows answers, so keep it off the projector. */
export default function HostPage({ code, uid }: { code: string; uid: string }) {
  const { loading, session, error } = useSession(code);
  const [quiz, setQuiz] = useState<Quiz | null>(() => loadQuiz(code));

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
        <button onClick={openScreen}>Open big screen ↗</button>
      </header>
      <p className="warning">
        This page shows the answers. Put the <strong>big screen</strong> window on the projector, not
        this one.
      </p>

      <div className="control-body">
        <section className="control-main">
          {session.status === "lobby" && (
            <LobbyPanel code={code} session={session} quiz={quiz} setQuiz={setQuiz} />
          )}
          {session.status === "playing" &&
            (quiz && session.current && quiz.questions[session.current.index] ? (
              <PlayingPanel code={code} session={session} quiz={quiz} />
            ) : (
              <div className="panel">
                <h2>Quiz file missing</h2>
                <p className="muted">
                  The quiz is running but this browser doesn't have the quiz file. Load it again to
                  carry on.
                </p>
                <QuizLoader code={code} quiz={quiz} onLoaded={setQuiz} />
                <button className="secondary" onClick={() => finishQuiz(code)}>
                  End quiz
                </button>
              </div>
            ))}
          {session.status === "finished" && (
            <div className="panel">
              <h2>Quiz finished</h2>
              <p className="muted">The final scores are on the big screen.</p>
              <button onClick={() => confirm("Reset scores and go back to the lobby?") && backToLobby(code)}>
                Back to lobby
              </button>
            </div>
          )}
        </section>

        <aside className="panel control-side">
          <h2>Scores</h2>
          <Scoreboard session={session} code={code} editable highlightUid={answeringUid(session)} />
        </aside>
      </div>
    </main>
  );
}

function LobbyPanel({
  code,
  session,
  quiz,
  setQuiz,
}: {
  code: string;
  session: Session;
  quiz: Quiz | null;
  setQuiz: (q: Quiz) => void;
}) {
  const players = playerList(session);
  return (
    <>
      <div className="panel">
        <h2>1. Quiz</h2>
        <QuizLoader code={code} quiz={quiz} onLoaded={setQuiz} />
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
        )}
      </div>

      <div className="panel">
        <h2>3. Go</h2>
        <button className="big" disabled={!quiz || players.length === 0} onClick={() => quiz && startQuiz(code, quiz)}>
          Start quiz
        </button>
        {!quiz && <p className="muted small">Load a quiz file first.</p>}
        {quiz && players.length === 0 && <p className="muted small">Waiting for at least one player.</p>}
      </div>
    </>
  );
}

function PlayingPanel({ code, session, quiz }: { code: string; session: Session; quiz: Quiz }) {
  const cur = session.current!;
  const q = quiz.questions[cur.index];
  const isLast = cur.index >= quiz.questions.length - 1;
  const answering = answeringUid(session);
  const order = buzzOrder(session);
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
    if (cur.state === "open" && !confirm("Nobody has got this one yet. Skip to the next question?")) return;
    act(() => (isLast ? finishQuiz(code) : showQuestion(code, quiz, cur.index + 1)))();
  }

  return (
    <div className="panel">
      <p className="muted">
        Question {cur.index + 1} of {quiz.questions.length} · +{q.scoring.correct} point
        {q.scoring.correct === 1 ? "" : "s"}
        {q.scoring.wrong !== 0 && ` · ${q.scoring.wrong} if wrong`}
      </p>
      <h2 className="control-question">{q.text}</h2>
      <div className="answer-box">
        <span className="muted small">Answer</span>
        <strong>{q.answer}</strong>
      </div>

      {cur.state === "open" && answering && (
        <div className="judge">
          <div className="judge-name">{nameOf(session, answering)} is answering</div>
          <div className="judge-buttons">
            <button className="ok" disabled={busy} onClick={act(() => markCorrect(code, answering, q))}>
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

      <div className="control-actions">
        {cur.state === "open" && (
          <button className="secondary" disabled={busy} onClick={act(() => revealAnswer(code, q))}>
            Reveal answer
          </button>
        )}
        <button disabled={busy} onClick={next}>
          {isLast ? "Finish quiz" : "Next question →"}
        </button>
      </div>
    </div>
  );
}
