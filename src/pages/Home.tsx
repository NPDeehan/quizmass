import { useState } from "react";
import { navigate } from "../router";
import { createSession, normaliseCode } from "../session";

const LAST_HOSTED_KEY = "quizmass:lastHosted";

export default function Home({ uid }: { uid: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastHosted = localStorage.getItem(LAST_HOSTED_KEY);

  async function host() {
    setBusy(true);
    setError(null);
    try {
      const newCode = await createSession(uid);
      localStorage.setItem(LAST_HOSTED_KEY, newCode);
      navigate(`/host/${newCode}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    const c = normaliseCode(code);
    if (c.length === 4) navigate(`/join/${c}`);
  }

  return (
    <main className="center home">
      <h1 className="logo">QuizMass</h1>

      <form className="card" onSubmit={join}>
        <h2>Join a quiz</h2>
        <input
          className="code-input"
          value={code}
          onChange={(e) => setCode(normaliseCode(e.target.value))}
          placeholder="CODE"
          autoCapitalize="characters"
          autoComplete="off"
          inputMode="text"
          aria-label="Session code"
        />
        <button type="submit" disabled={normaliseCode(code).length !== 4}>
          Join
        </button>
      </form>

      <div className="card">
        <h2>Host a quiz</h2>
        <button onClick={host} disabled={busy}>
          {busy ? "Creating…" : "Start a new session"}
        </button>
        {lastHosted && (
          <button className="link" onClick={() => navigate(`/host/${lastHosted}`)}>
            Reopen session {lastHosted}
          </button>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}
