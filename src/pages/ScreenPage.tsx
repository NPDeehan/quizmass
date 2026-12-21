import { QRCodeSVG } from "qrcode.react";
import QuestionImage, { questionPicture } from "../components/QuestionImage";
import Scoreboard from "../components/Scoreboard";
import {
  answeringUid,
  correctVoterUids,
  expectedVoterUids,
  leaderboard,
  nameOf,
  voteCounts,
  voterUids,
  waitingUids,
} from "../game";
import { OPTION_LETTERS } from "../quiz";
import { absoluteUrl } from "../router";
import { playerList, useSession, type Session } from "../session";

/** The big screen for the projector. Read-only, and never shows unrevealed answers. */
export default function ScreenPage({ code }: { code: string }) {
  const { loading, session, error } = useSession(code);

  if (loading) return <main className="center muted">Loading…</main>;
  if (error || !session) {
    return (
      <main className="center">
        <h1>Session {code} not found</h1>
      </main>
    );
  }

  if (session.status === "playing" && session.current) return <QuestionScreen code={code} session={session} />;
  if (session.status === "finished") return <FinalScreen session={session} />;
  return <LobbyScreen code={code} session={session} />;
}

function LobbyScreen({ code, session }: { code: string; session: Session }) {
  const joinUrl = absoluteUrl(`/join/${code}`);
  const players = playerList(session);
  return (
    <main className="screen-lobby">
      <section className="host-join">
        <p className="muted">Scan to join, or enter the code</p>
        <div className="qr">
          <QRCodeSVG value={joinUrl} size={260} marginSize={2} />
        </div>
        <div className="big-code">{code}</div>
        <p className="muted small join-url">{joinUrl}</p>
      </section>

      <section className="host-players">
        <h2>
          Players <span className="count">{players.length}</span>
        </h2>
        {players.length === 0 ? (
          <p className="muted">Waiting for people to join…</p>
        ) : (
          <ul className="player-grid">
            {players.map((p) => (
              <li key={p.uid} className={p.online ? "player" : "player offline"}>
                <span className="dot" />
                <span className="name">{p.name}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function QuestionScreen({ code, session }: { code: string; session: Session }) {
  const cur = session.current!;
  const answering = answeringUid(session);
  const waiting = waitingUids(session);
  const locked = Object.keys(cur.lockedOut ?? {}).filter((u) => session.players?.[u]);

  return (
    <main className="screen-play">
      <header className="screen-top">
        <span>
          Question {cur.index + 1}
          {session.questionCount ? ` of ${session.questionCount}` : ""}
        </span>
        <span className="muted">
          Join with code <strong className="code-chip">{code}</strong>
        </span>
      </header>

      <section className={questionPicture(session) ? "screen-question has-image" : "screen-question"}>
        <h1>{cur.text}</h1>
        <QuestionImage session={session} />

        {cur.type === "choice" ? (
          <ChoiceBoard session={session} />
        ) : cur.state === "closed" ? (
          <div className="reveal">
            {cur.correctUid && <div className="reveal-who">{nameOf(session, cur.correctUid)} got it!</div>}
            <div className="reveal-answer">{cur.answer}</div>
          </div>
        ) : answering ? (
          <div className="buzzed" key={answering}>
            <div className="buzzed-name">{nameOf(session, answering)}</div>
            {waiting.length > 0 && (
              <div className="buzzed-next">Next: {waiting.map((u) => nameOf(session, u)).join(", ")}</div>
            )}
          </div>
        ) : (
          <div className="buzz-prompt">Buzz in if you know it!</div>
        )}

        {cur.type === "buzzer" && locked.length > 0 && cur.state === "open" && (
          <div className="locked-list">
            {locked.map((u) => (
              <span key={u} className="locked-name">
                {nameOf(session, u)}
              </span>
            ))}
          </div>
        )}
      </section>

      <aside className="screen-scores">
        <h2>Scores</h2>
        <Scoreboard session={session} code={code} highlightUid={answering ?? cur.correctUid} limit={12} />
      </aside>
    </main>
  );
}

/** Multiple choice on the big screen: options, then the vote split once revealed. */
function ChoiceBoard({ session }: { session: Session }) {
  const cur = session.current!;
  const options = cur.options ?? [];
  const revealed = cur.state === "closed" && cur.answerIndex !== undefined;
  const counts = voteCounts(session);
  const total = Math.max(1, counts.reduce((a, b) => a + b, 0));
  const voted = voterUids(session);
  const expected = expectedVoterUids(session);
  const winners = correctVoterUids(session);

  return (
    <div className="choice-board">
      <ul className={`choice-grid n${options.length}${revealed ? " revealed" : ""}`}>
        {options.map((opt, i) => {
          const right = revealed && i === cur.answerIndex;
          return (
            <li key={i} className={`opt-${i}${right ? " right" : revealed ? " wrong" : ""}`}>
              {revealed && <span className="bar" style={{ width: `${(counts[i] / total) * 100}%` }} />}
              <span className="letter">{OPTION_LETTERS[i]}</span>
              <span className="opt-text">{opt}</span>
              {revealed && <span className="opt-count">{counts[i]}</span>}
            </li>
          );
        })}
      </ul>

      {revealed ? (
        <div className="choice-result">
          {winners.length === 0
            ? "Nobody got it!"
            : winners.length === playerList(session).length && winners.length > 1
              ? "Everyone got it!"
              : `Got it: ${winners.map((u) => nameOf(session, u)).join(", ")}`}
        </div>
      ) : (
        <div className="choice-progress">
          <div className="choice-progress-count">
            {voted.length} / {expected.length} answered
          </div>
          <div className="voted-names">
            {voted.map((u) => (
              <span key={u} className="voted-name">
                {nameOf(session, u)}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function FinalScreen({ session }: { session: Session }) {
  const rows = leaderboard(session);
  const winners = rows.filter((r) => r.rank === 1);
  return (
    <main className="center final">
      <p className="muted">{session.quizTitle ?? "Quiz"} · final scores</p>
      {winners.length > 0 && (
        <h1 className="winner">
          🏆 {winners.map((w) => w.name).join(" & ")}
        </h1>
      )}
      <ol className="scoreboard final-board">
        {rows.map((r) => (
          <li key={r.uid} className={r.rank === 1 ? "highlight" : undefined}>
            <span className="rank">{r.rank}</span>
            <span className="name">{r.name}</span>
            <span className="score">{r.score}</span>
          </li>
        ))}
      </ol>
    </main>
  );
}
