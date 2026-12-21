import { useEffect, useRef, useState } from "react";
import QuestionImage from "../components/QuestionImage";
import { navigate } from "../router";
import {
  answeringUid,
  buzz,
  expectedVoterUids,
  leaderboard,
  nameOf,
  scoreOf,
  vote,
  voterUids,
  waitingUids,
} from "../game";
import { OPTION_LETTERS } from "../quiz";
import { joinSession, NAME_MAX, usePresence, useSession, type Session } from "../session";

const NAME_KEY = "quizmass:name";

export default function PlayerPage({ code, uid }: { code: string; uid: string }) {
  const { loading, session, error } = useSession(code);
  const me = session?.players?.[uid];
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Remember that we were in, so we can tell the user if they get removed.
  const wasIn = useRef(false);
  const [removed, setRemoved] = useState(false);
  useEffect(() => {
    if (me) {
      wasIn.current = true;
      setRemoved(false);
    } else if (wasIn.current && !loading) {
      wasIn.current = false;
      setRemoved(true);
    }
  }, [me, loading]);

  usePresence(code, uid, !!me);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setJoinError(null);
    try {
      await joinSession(code, uid, name);
      localStorage.setItem(NAME_KEY, name.trim());
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <main className="center muted">Finding quiz {code}…</main>;
  if (error || !session) {
    return (
      <main className="center">
        <h1>Quiz {code} not found</h1>
        <p className="muted">Check the code on the big screen.</p>
        <button onClick={() => navigate("/")}>Back</button>
      </main>
    );
  }

  if (me) {
    if (session.status === "playing" && session.current) {
      return session.current.type === "choice" ? (
        <ChoiceView code={code} uid={uid} session={session} />
      ) : (
        <BuzzerView code={code} uid={uid} session={session} />
      );
    }
    if (session.status === "finished") {
      const row = leaderboard(session).find((r) => r.uid === uid);
      return (
        <main className="center player-wait">
          <p className="muted">Quiz over</p>
          <h1 className="player-name">{row?.rank === 1 ? "🏆 You won!" : `You came #${row?.rank ?? "?"}`}</h1>
          <p className="muted">
            {me.name} · {scoreOf(session, uid)} point{Math.abs(scoreOf(session, uid)) === 1 ? "" : "s"}
          </p>
        </main>
      );
    }
    return (
      <main className="center player-wait">
        <p className="muted">You're in as</p>
        <h1 className="player-name">{me.name}</h1>
        <p className="muted">Look at the big screen. The quiz will start soon.</p>
      </main>
    );
  }

  return (
    <main className="center">
      <form className="card" onSubmit={join}>
        <p className="muted">Joining quiz</p>
        <div className="big-code small-code">{code}</div>
        {removed && <p className="error">The host removed you from the session.</p>}
        <input
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, NAME_MAX))}
          placeholder="Your name"
          autoFocus
          autoComplete="nickname"
          aria-label="Your name"
        />
        <button type="submit" disabled={busy || !name.trim()}>
          {busy ? "Joining…" : "Join"}
        </button>
        {joinError && <p className="error">{joinError}</p>}
      </form>
    </main>
  );
}

function BuzzerView({ code, uid, session }: { code: string; uid: string; session: Session }) {
  const cur = session.current!;
  const answering = answeringUid(session);
  const waiting = waitingUids(session);
  const inQueue = !!cur.queue?.[uid];
  const lockedOut = !!cur.lockedOut?.[uid];
  const myTurn = answering === uid;
  const [pressing, setPressing] = useState(false);
  const [buzzError, setBuzzError] = useState<string | null>(null);

  // Buzz the phone when it becomes this player's turn.
  useEffect(() => {
    if (myTurn) navigator.vibrate?.([100, 60, 100]);
  }, [myTurn]);

  // A new question resets the local "pressing" state.
  useEffect(() => {
    setPressing(false);
    setBuzzError(null);
  }, [cur.index]);

  async function onBuzz() {
    if (pressing || inQueue) return;
    setPressing(true);
    setBuzzError(null);
    navigator.vibrate?.(50);
    try {
      await buzz(code, uid);
    } catch {
      setBuzzError("Too late, buzzers are closed.");
      setPressing(false);
    }
  }

  let body: React.ReactNode;
  let tone = "";
  if (cur.state === "closed") {
    if (cur.correctUid === uid) {
      tone = "tone-ok";
      body = (
        <>
          <h1>Correct!</h1>
          <p>+{cur.points}</p>
        </>
      );
    } else {
      body = (
        <>
          <p className="muted">{cur.correctUid ? `${nameOf(session, cur.correctUid)} got it` : "The answer was"}</p>
          <h1 className="answer-reveal">{cur.answer}</h1>
          <p className="muted">Next question coming up…</p>
        </>
      );
    }
  } else if (lockedOut) {
    tone = "tone-bad";
    body = (
      <>
        <h1>Wrong</h1>
        <p>You're locked out of this question.</p>
      </>
    );
  } else if (myTurn) {
    tone = "tone-turn";
    body = (
      <>
        <h1>You're up!</h1>
        <p>Say your answer now.</p>
      </>
    );
  } else if (inQueue) {
    const position = waiting.indexOf(uid) + 1;
    body = (
      <>
        <p className="muted">You're in line</p>
        <h1>#{position}</h1>
        <p className="muted">
          {answering
            ? `${nameOf(session, answering)} is answering.${position === 1 ? " You're next if they get it wrong." : ""}`
            : "Hold on…"}
        </p>
      </>
    );
  } else {
    body = (
      <>
        <button className="buzzer" onClick={onBuzz} disabled={pressing} aria-label="Buzz">
          BUZZ
        </button>
        <p className="muted">
          {answering ? `${nameOf(session, answering)} is answering. Buzz to join the queue.` : "Buzz if you know it!"}
        </p>
        {buzzError && <p className="error">{buzzError}</p>}
      </>
    );
  }

  return (
    <main className={`player-play ${tone}`}>
      <header className="player-top">
        <span>{session.players?.[uid]?.name}</span>
        <span>
          Q{cur.index + 1} · <strong>{scoreOf(session, uid)}</strong> pts
        </span>
      </header>
      <section className="player-body">
        <QuestionImage session={session} zoomable />
        {body}
      </section>
    </main>
  );
}

function ChoiceView({ code, uid, session }: { code: string; uid: string; session: Session }) {
  const cur = session.current!;
  const options = cur.options ?? [];
  const myVote = cur.votes?.[uid];
  const [sending, setSending] = useState<number | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);

  useEffect(() => {
    setSending(null);
    setVoteError(null);
  }, [cur.index]);

  async function pick(i: number) {
    if (sending !== null || myVote !== undefined) return;
    setSending(i);
    setVoteError(null);
    navigator.vibrate?.(40);
    try {
      await vote(code, uid, i);
    } catch {
      setVoteError("Voting has closed.");
      setSending(null);
    }
  }

  const chosen = myVote ?? sending;
  let body: React.ReactNode;
  let tone = "";

  if (cur.state === "closed" && cur.answerIndex !== undefined) {
    if (myVote === undefined) {
      body = (
        <>
          <p className="muted">You didn't answer. It was</p>
          <h1 className="answer-reveal">
            {OPTION_LETTERS[cur.answerIndex]}: {cur.answer}
          </h1>
        </>
      );
    } else if (myVote === cur.answerIndex) {
      tone = "tone-ok";
      body = (
        <>
          <h1>Correct!</h1>
          <p>
            {OPTION_LETTERS[cur.answerIndex]}: {cur.answer} · +{cur.points}
          </p>
        </>
      );
    } else {
      tone = "tone-bad";
      body = (
        <>
          <h1>Wrong</h1>
          <p>
            You said {OPTION_LETTERS[myVote]}. It was {OPTION_LETTERS[cur.answerIndex]}: {cur.answer}
          </p>
        </>
      );
    }
  } else if (chosen !== null && chosen !== undefined) {
    const voted = voterUids(session).length;
    const expected = expectedVoterUids(session).length;
    body = (
      <>
        <p className="muted">Locked in</p>
        <div className={`locked-in opt-${chosen}`}>
          <span className="letter">{OPTION_LETTERS[chosen]}</span>
          <span>{options[chosen]}</span>
        </div>
        <p className="muted">
          {voted} of {expected} answered. Results when everyone's in.
        </p>
      </>
    );
  } else {
    body = (
      <>
        <p className="muted">Pick your answer</p>
        <div className="choice-buttons">
          {options.map((opt, i) => (
            <button key={i} className={`choice-btn opt-${i}`} onClick={() => pick(i)}>
              <span className="letter">{OPTION_LETTERS[i]}</span>
              <span className="opt-text">{opt}</span>
            </button>
          ))}
        </div>
        {voteError && <p className="error">{voteError}</p>}
      </>
    );
  }

  return (
    <main className={`player-play ${tone}`}>
      <header className="player-top">
        <span>{session.players?.[uid]?.name}</span>
        <span>
          Q{cur.index + 1} · <strong>{scoreOf(session, uid)}</strong> pts
        </span>
      </header>
      <section className="player-body">
        <QuestionImage session={session} zoomable />
        {body}
      </section>
    </main>
  );
}
