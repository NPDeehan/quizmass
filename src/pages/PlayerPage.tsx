import { useEffect, useRef, useState } from "react";
import QuestionImage from "../components/QuestionImage";
import { buzzName, playBuzzIndex, unlockAudio } from "../sounds";
import { useBuzzCountdown } from "../time";
import { useBuzzSounds } from "../useBuzzSounds";
import { navigate } from "../router";
import {
  answeringUid,
  buzz,
  buzzSoundIndex,
  claimDouble,
  expectedGuesserUids,
  expectedVoterUids,
  guess,
  guesserUids,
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
  useBuzzSounds(session);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setJoinError(null);
    unlockAudio(); // this tap is what lets the phone make sound later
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
      return session.current.type === "info" ? (
        <InfoView uid={uid} session={session} />
      ) : session.current.type === "closest" ? (
        <ClosestView code={code} uid={uid} session={session} />
      ) : session.current.type === "choice" ? (
        <ChoiceView code={code} uid={uid} session={session} />
      ) : session.current.type === "double" ? (
        <DoubleView code={code} uid={uid} session={session} />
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
        <button
          className="link"
          onClick={() => {
            unlockAudio();
            playBuzzIndex(buzzSoundIndex(session, uid));
          }}
        >
          🔊 Your buzzer: {buzzName(buzzSoundIndex(session, uid))} — tap to hear it
        </button>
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
  const countdown = useBuzzCountdown(session);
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
    if (pressing || inQueue || countdown > 0) return;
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
          <p className="muted">
            {cur.correctUid ? `${nameOf(session, cur.correctUid)} got it` : cur.answer ? "The answer was" : "Nobody got it"}
          </p>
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
  } else if (countdown > 0) {
    body = <ReadFirst seconds={countdown} />;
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
          Q{cur.qNum ?? cur.index + 1} · <strong>{scoreOf(session, uid)}</strong> pts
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
    if (cur.answerIndex < 0) {
      body = (
        <>
          <h2 className="phone-question">{cur.text}</h2>
          <p className="muted">
            {myVote === undefined ? "You didn't vote." : `You picked ${OPTION_LETTERS[myVote]}: ${options[myVote]}`}
          </p>
          <p className="muted">The results are on the big screen.</p>
        </>
      );
    } else if (myVote === undefined) {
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
        <h2 className="phone-question small-q">{cur.text}</h2>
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
        <h2 className="phone-question">{cur.text}</h2>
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
          Q{cur.qNum ?? cur.index + 1} · <strong>{scoreOf(session, uid)}</strong> pts
        </span>
      </header>
      <section className="player-body">
        <QuestionImage session={session} zoomable />
        {body}
      </section>
    </main>
  );
}

function DoubleView({ code, uid, session }: { code: string; uid: string; session: Session }) {
  const cur = session.current!;
  const parts = cur.parts ?? [];
  const answers = cur.answers ?? [];
  const right = cur.partsRight ?? 0;
  const claimer = cur.claimedBy && session.players?.[cur.claimedBy] ? cur.claimedBy : null;
  const mine = claimer === uid;
  const lockedOut = !!cur.lockedOut?.[uid];
  const countdown = useBuzzCountdown(session);
  const [pressing, setPressing] = useState(false);
  const [missed, setMissed] = useState(false);

  useEffect(() => {
    if (mine) navigator.vibrate?.([100, 60, 100]);
  }, [mine]);

  // A new question, or it coming back open, lets this phone buzz again.
  useEffect(() => {
    setPressing(false);
    setMissed(false);
  }, [cur.index, claimer]);

  async function onBuzz() {
    if (pressing || claimer || countdown > 0) return;
    setPressing(true);
    navigator.vibrate?.(50);
    try {
      await claimDouble(code, uid);
    } catch {
      // Somebody else's buzz got there first.
      setMissed(true);
      setPressing(false);
    }
  }

  const partList = (withAnswers: boolean) => (
    <ol className="parts-phone">
      {parts.map((text, i) => (
        <li
          key={i}
          className={
            withAnswers ? "revealed" : i < right ? "done" : i === right && claimer ? "active" : "later"
          }
        >
          <span className="part-text">{text}</span>
          {withAnswers && answers[i] && <span className="part-answer">{answers[i]}</span>}
          {!withAnswers && i < right && <span className="tick">✓</span>}
        </li>
      ))}
    </ol>
  );

  let body: React.ReactNode;
  let tone = "";

  if (cur.state === "closed") {
    if (cur.correctUid === uid) {
      tone = "tone-ok";
      body = (
        <>
          <h1>Both right!</h1>
          <p>+{cur.points}</p>
        </>
      );
    } else {
      body = (
        <>
          <p className="muted">
            {cur.correctUid ? `${nameOf(session, cur.correctUid)} got them all` : "Nobody got them"}
          </p>
          {partList(true)}
        </>
      );
    }
  } else if (mine) {
    tone = "tone-turn";
    body = (
      <>
        <h1>You're up!</h1>
        <p className="muted">
          Answer {parts.length === 2 ? "both" : `all ${parts.length}`} out loud. Any wrong and it goes back to the room.
        </p>
        {partList(false)}
      </>
    );
  } else if (lockedOut) {
    tone = "tone-bad";
    body = (
      <>
        <h1>Out of this one</h1>
        {parts.length > 0 && partList(false)}
      </>
    );
  } else if (claimer) {
    body = (
      <>
        <h1>{nameOf(session, claimer)}</h1>
        <p className="muted">
          is answering. If they slip up, it comes back and you can buzz again.
        </p>
        {parts.length > 0 && partList(false)}
      </>
    );
  } else if (countdown > 0) {
    body = <ReadFirst seconds={countdown} />;
  } else {
    body = (
      <>
        <button className="buzzer" onClick={onBuzz} disabled={pressing} aria-label="Buzz">
          BUZZ
        </button>
        <p className="muted">
          {parts.length > 0
            ? "Back open — first to buzz takes it!"
            : `First buzz takes all ${parts.length || 2} parts. No queue!`}
        </p>
        {missed && <p className="error">Someone beat you to it.</p>}
        {parts.length > 0 && partList(false)}
      </>
    );
  }

  return (
    <main className={`player-play ${tone}`}>
      <header className="player-top">
        <span>{session.players?.[uid]?.name}</span>
        <span>
          Q{cur.qNum ?? cur.index + 1} · <strong>{scoreOf(session, uid)}</strong> pts
        </span>
      </header>
      <section className="player-body">
        <QuestionImage session={session} zoomable />
        {body}
      </section>
    </main>
  );
}

/** The pause before buzzers open, so everyone gets to read the question first. */
function ReadFirst({ seconds }: { seconds: number }) {
  return (
    <div className="read-first">
      <div className="countdown" key={seconds}>
        {seconds}
      </div>
      <p className="muted">Read the question…</p>
    </div>
  );
}

/** A round card: nothing to do, just look up. */
function InfoView({ uid, session }: { uid: string; session: Session }) {
  const cur = session.current!;
  return (
    <main className="player-play">
      <header className="player-top">
        <span>{session.players?.[uid]?.name}</span>
        <span>
          <strong>{scoreOf(session, uid)}</strong> pts
        </span>
      </header>
      <section className="player-body">
        <QuestionImage session={session} zoomable />
        <h2 className="phone-question">{cur.text}</h2>
        <p className="muted">Look at the big screen.</p>
      </section>
    </main>
  );
}

function ClosestView({ code, uid, session }: { code: string; uid: string; session: Session }) {
  const cur = session.current!;
  const mine = cur.guesses?.[uid];
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft("");
    setSending(false);
    setError(null);
  }, [cur.index]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(draft.replace(/[,\s]/g, ""));
    if (!Number.isFinite(value) || draft.trim() === "") {
      setError("Put in a number.");
      return;
    }
    setSending(true);
    setError(null);
    navigator.vibrate?.(40);
    try {
      await guess(code, uid, value);
    } catch {
      setError("Guessing has closed.");
      setSending(false);
    }
  }

  let body: React.ReactNode;
  let tone = "";

  if (cur.state === "closed" && cur.answerValue !== undefined) {
    const away = mine === undefined ? null : Math.abs(mine - cur.answerValue);
    tone = away !== null && away === Math.min(...guesserUids(session).map((u) => Math.abs(cur.guesses![u] - cur.answerValue!))) ? "tone-ok" : "";
    body = (
      <>
        <p className="muted">The answer was</p>
        <h1 className="answer-reveal">{cur.answer}</h1>
        {mine === undefined ? (
          <p className="muted">You didn't guess.</p>
        ) : (
          <p className="muted">
            You said {mine.toLocaleString()} — {away!.toLocaleString()} out
          </p>
        )}
      </>
    );
  } else if (mine !== undefined) {
    body = (
      <>
        <p className="muted">Locked in</p>
        <h1>{mine.toLocaleString()}</h1>
        <p className="muted">
          {guesserUids(session).length} of {expectedGuesserUids(session).length} guessed
        </p>
      </>
    );
  } else {
    body = (
      <form className="guess-form" onSubmit={send}>
        <h2 className="phone-question">{cur.text}</h2>
        <input
          className="guess-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          inputMode="decimal"
          autoComplete="off"
          placeholder="Your number"
          aria-label="Your guess"
          autoFocus
        />
        <button type="submit" disabled={sending || !draft.trim()}>
          {sending ? "Sending…" : "Lock it in"}
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    );
  }

  return (
    <main className={`player-play ${tone}`}>
      <header className="player-top">
        <span>{session.players?.[uid]?.name}</span>
        <span>
          Q{cur.qNum ?? cur.index + 1} · <strong>{scoreOf(session, uid)}</strong> pts
        </span>
      </header>
      <section className="player-body">
        <QuestionImage session={session} zoomable />
        {body}
      </section>
    </main>
  );
}
