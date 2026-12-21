import { adjustScore, leaderboard } from "../game";
import type { Session } from "../session";

interface Props {
  session: Session;
  code: string;
  /** Host only: show +/- buttons to fix scores by hand. */
  editable?: boolean;
  highlightUid?: string | null;
  limit?: number;
}

export default function Scoreboard({ session, code, editable, highlightUid, limit }: Props) {
  const rows = leaderboard(session).slice(0, limit);
  if (rows.length === 0) return <p className="muted">No players yet.</p>;

  return (
    <ol className="scoreboard">
      {rows.map((r) => (
        <li key={r.uid} className={r.uid === highlightUid ? "highlight" : undefined}>
          <span className="rank">{r.rank}</span>
          <span className="name">{r.name}</span>
          {editable && (
            <span className="adjust">
              <button title={`Take a point from ${r.name}`} onClick={() => adjustScore(code, r.uid, -1)}>
                −
              </button>
              <button title={`Give ${r.name} a point`} onClick={() => adjustScore(code, r.uid, 1)}>
                +
              </button>
            </span>
          )}
          <span className="score">{r.score}</span>
        </li>
      ))}
    </ol>
  );
}
