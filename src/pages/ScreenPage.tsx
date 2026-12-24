import { QRCodeSVG } from "qrcode.react";
import QuestionImage, { questionPicture } from "../components/QuestionImage";
import Scoreboard from "../components/Scoreboard";
import {
  answeringUid,
  closestRanking,
  contendersFor,
  expectedGuesserUids,
  guesserUids,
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
import SoundButton from "../components/SoundButton";
import { useBuzzSounds } from "../useBuzzSounds";
import { useBuzzCountdown } from "../time";

/** The big screen for the projector. Read-only, and never shows unrevealed answers. */
export default function ScreenPage({ code }: { code: string }) {
  const { loading, session, error } = useSession(code);
  useBuzzSounds(session);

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
        <SoundButton />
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
  const countdown = useBuzzCountdown(session);
  const answering = answeringUid(session);
  const waiting = waitingUids(session);
  const locked = Object.keys(cur.lockedOut ?? {}).filter((u) => session.players?.[u]);

  // When there are points to lose, or the question can come back round for
  // another buzz, the room needs to see who is still in it.
  const atRisk = (cur.penalty ?? 0) < 0;
  const showsPlayers = atRisk || cur.type === "double";

  return (
    <main className="screen-play">
      <header className="screen-top">
        <span>
          {cur.type === "info" ? (
            ""
          ) : (
            <>
              Question {cur.qNum ?? cur.index + 1}
              {session.questionCount ? ` of ${session.questionCount}` : ""}
            </>
          )}
          {atRisk && cur.state === "open" && (
            <span className="penalty-badge">{cur.penalty} if wrong</span>
          )}
        </span>
        <span className="muted">
          Join with code <strong className="code-chip">{code}</strong>
          <SoundButton />
        </span>
      </header>

      <section
        className={[
          "screen-question",
          questionPicture(session) ? "has-image" : "",
          // A round card's text sets its own size: a two-word title goes up
          // huge, a paragraph of rules has to come down to fit.
          cur.type === "info"
            ? `info-card ${cur.text.length > 220 ? "info-long" : cur.text.length > 90 ? "info-medium" : "info-short"}`
            : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <h1>{cur.text}</h1>
        <QuestionImage session={session} />

        {cur.type === "info" ? null : cur.type === "closest" ? (
          <ClosestBoard session={session} />
        ) : cur.type === "double" ? (
          <DoubleBoard session={session} countdown={countdown} />
        ) : cur.type === "choice" ? (
          <ChoiceBoard session={session} />
        ) : cur.state === "closed" ? (
          <div className="reveal">
            {cur.correctUid && <div className="reveal-who">{nameOf(session, cur.correctUid)} got it!</div>}
            {cur.answer ? (
              <div className="reveal-answer">{cur.answer}</div>
            ) : (
              !cur.correctUid && <div className="buzz-prompt">Nobody got it</div>
            )}
          </div>
        ) : answering ? (
          <div className="buzzed" key={answering}>
            <div className="buzzed-name">{nameOf(session, answering)}</div>
            {waiting.length > 0 && (
              <div className="buzzed-next">Next: {waiting.map((u) => nameOf(session, u)).join(", ")}</div>
            )}
          </div>
        ) : countdown > 0 ? (
          <div className="countdown big" key={countdown}>
            {countdown}
          </div>
        ) : (
          <div className="buzz-prompt">Buzz in if you know it!</div>
        )}

        {cur.type === "buzzer" && !showsPlayers && locked.length > 0 && cur.state === "open" && (
          <div className="locked-list">
            {locked.map((u) => (
              <span key={u} className="locked-name">
                {nameOf(session, u)}
              </span>
            ))}
          </div>
        )}

        {showsPlayers && <PlayerStrip session={session} />}
      </section>

      <aside className="screen-scores">
        <h2>Scores</h2>
        <Scoreboard session={session} code={code} highlightUid={answering ?? cur.correctUid} limit={12} />
      </aside>
    </main>
  );
}

/**
 * Closest guess. While it is open the room sees only who has answered, not
 * what they said; the reveal puts the real figure up and ranks every guess.
 */
function ClosestBoard({ session }: { session: Session }) {
  const cur = session.current!;
  const closed = cur.state === "closed" && cur.answerValue !== undefined;
  const guessed = guesserUids(session);
  const expected = expectedGuesserUids(session);
  const ranking = closed ? closestRanking(session, cur.answerValue!, []) : [];

  if (!closed) {
    return (
      <div className="choice-progress">
        <div className="choice-progress-count">
          {guessed.length} / {expected.length} guessed
        </div>
        <div className="voted-names">
          {guessed.map((u) => (
            <span key={u} className="voted-name">
              {nameOf(session, u)}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="closest-board">
      <div className="reveal">
        <div className="reveal-who">The answer</div>
        <div className="reveal-answer">{cur.answer}</div>
      </div>
      {ranking.length > 0 && (
        <ol className="guess-list big">
          {ranking.map((r, i) => (
            <li key={r.uid} className={i === 0 || r.away === ranking[0].away ? "scored" : undefined}>
              <span className="rank">{r.place}</span>
              <span className="name">{nameOf(session, r.uid)}</span>
              <span className="guess-value">{r.guess.toLocaleString()}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Who is still in the running. Shown when a wrong answer costs points, or
 * when the question can come back round and be buzzed for again, so the room
 * can see who can still take it and who is out.
 */
function PlayerStrip({ session }: { session: Session }) {
  const cur = session.current!;
  const answering = cur.type === "double" ? cur.claimedBy : answeringUid(session);
  const players = playerList(session);
  if (players.length === 0) return null;

  const left = players.filter((p) => !cur.lockedOut?.[p.uid]).length;

  return (
    <div className="player-strip">
      <span className="strip-label">
        {cur.state === "closed"
          ? "Players"
          : left === 0
            ? "Everyone is out"
            : `Still in: ${left} of ${players.length}`}
      </span>
      <div className="strip-players">
        {players.map((p) => {
          const out = !!cur.lockedOut?.[p.uid];
          const now = p.uid === answering;
          return (
            <span
              key={p.uid}
              className={`strip-player${out ? " out" : ""}${now ? " now" : ""}`}
              title={out ? `${p.name} is out of this question` : p.name}
            >
              {p.name}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Buzz-in with several parts. Before anyone buzzes the parts are hidden, so
 * the room is buzzing blind. The claimer's name goes up big, and each part
 * ticks off as they get it.
 */
function DoubleBoard({ session, countdown }: { session: Session; countdown: number }) {
  const cur = session.current!;
  const claimer = cur.claimedBy && session.players?.[cur.claimedBy] ? cur.claimedBy : null;
  const parts = cur.parts ?? [];
  const answers = cur.answers ?? [];
  const right = cur.partsRight ?? 0;
  const closed = cur.state === "closed";
  const left = contendersFor(session);

  return (
    <div className="double-board">
      {claimer && !closed && (
        <div className="buzzed" key={claimer}>
          <div className="buzzed-name">{nameOf(session, claimer)}</div>
          <div className="buzzed-next">
            Part {Math.min(right + 1, parts.length || 2)} of {parts.length || 2} · all of them, or it goes back
          </div>
        </div>
      )}

      {parts.length > 0 ? (
        <ol className="parts-screen">
          {parts.map((text, i) => (
            <li
              key={i}
              className={
                closed ? "revealed" : i < right ? "done" : i === right && claimer ? "active" : "later"
              }
            >
              <span className="part-no">{i + 1}</span>
              <span className="part-text">{text}</span>
              {closed && answers[i] && <span className="part-answer">{answers[i]}</span>}
              {!closed && i < right && <span className="tick">✓</span>}
            </li>
          ))}
        </ol>
      ) : countdown > 0 ? (
        <div className="countdown big" key={countdown}>
          {countdown}
        </div>
      ) : (
        <div className="buzz-prompt">
          Buzz in to take all {/* parts stay hidden until someone buzzes */}
          {cur.points > 0 ? `${cur.points} points` : "the points"} — first buzz only, no queue!
        </div>
      )}

      {closed ? (
        <div className="choice-result">
          {cur.correctUid ? `${nameOf(session, cur.correctUid)} got them all!` : "Nobody got them."}
        </div>
      ) : (
        !claimer &&
        parts.length > 0 && (
          <div className="buzz-prompt">
            {left.length === 0 ? "Everyone is out!" : "Back open — buzz again!"}
          </div>
        )
      )}

    </div>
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
  const poll = revealed && cur.answerIndex! < 0;

  return (
    <div className="choice-board">
      <ul className={`choice-grid n${options.length}${revealed ? " revealed" : ""}${poll ? " poll" : ""}`}>
        {options.map((opt, i) => {
          const right = revealed && i === cur.answerIndex;
          return (
            <li key={i} className={`opt-${i}${right ? " right" : revealed && !poll ? " wrong" : ""}`}>
              {revealed && <span className="bar" style={{ width: `${(counts[i] / total) * 100}%` }} />}
              <span className="letter">{OPTION_LETTERS[i]}</span>
              <span className="opt-text">{opt}</span>
              {revealed && <span className="opt-count">{counts[i]}</span>}
            </li>
          );
        })}
      </ul>

      {poll ? (
        <div className="choice-progress-count">The room has spoken</div>
      ) : revealed ? (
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
