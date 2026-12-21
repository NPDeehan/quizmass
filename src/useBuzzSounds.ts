import { useEffect, useRef } from "react";
import { buzzOrder, buzzSoundIndex } from "./game";
import { playBuzzIndex } from "./sounds";
import type { Session } from "./session";

/**
 * Plays each player's own buzz sound as their buzz lands, so the room can
 * hear who got in. The sound follows the server, not the local tap, so what
 * you hear matches who actually buzzed first.
 *
 * Buzzes that happened before this page was looking (joining late, a refresh)
 * are taken as already heard rather than replayed in a burst.
 */
export function useBuzzSounds(session: Session | null) {
  const heard = useRef<{ index: number | null; uids: Set<string> }>({ index: null, uids: new Set() });

  useEffect(() => {
    const cur = session?.current;
    if (!cur) {
      heard.current = { index: null, uids: new Set() };
      return;
    }

    const buzzedIn =
      cur.type === "double" ? (cur.claimedBy ? [cur.claimedBy] : []) : buzzOrder(session);

    if (heard.current.index !== cur.index) {
      heard.current = { index: cur.index, uids: new Set(buzzedIn) };
      return;
    }

    let delay = 0;
    for (const uid of buzzedIn) {
      if (heard.current.uids.has(uid)) continue;
      heard.current.uids.add(uid);
      const at = delay;
      const sound = buzzSoundIndex(session, uid);
      // Several buzzes at once are spaced out so they stay tellable apart.
      setTimeout(() => playBuzzIndex(sound), at);
      delay += 140;
    }
  }, [session]);
}
