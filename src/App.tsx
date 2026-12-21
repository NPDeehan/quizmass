import { useAnonUser } from "./firebase";
import { useHashPath } from "./router";
import { normaliseCode } from "./session";
import Home from "./pages/Home";
import HostPage from "./pages/HostPage";
import PlayerPage from "./pages/PlayerPage";
import ScreenPage from "./pages/ScreenPage";

export default function App() {
  const { user, error } = useAnonUser();
  const [view, rawCode] = useHashPath();

  if (error) {
    return (
      <main className="center">
        <h1>Can't connect</h1>
        <p className="muted">{error}</p>
      </main>
    );
  }
  if (!user) {
    return (
      <main className="center">
        <p className="muted">Connecting…</p>
      </main>
    );
  }

  const code = normaliseCode(rawCode ?? "");
  if (view === "host" && code) return <HostPage code={code} uid={user.uid} />;
  if (view === "screen" && code) return <ScreenPage code={code} />;
  if (view === "join" && code) return <PlayerPage code={code} uid={user.uid} />;
  return <Home uid={user.uid} />;
}
