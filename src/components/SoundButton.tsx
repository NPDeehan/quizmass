import { useState } from "react";
import { audioReady, playBuzzIndex, unlockAudio } from "../sounds";

/**
 * Browsers keep a page silent until someone interacts with it, and the big
 * screen never gets tapped on its own. This turns the buzz sounds on, and
 * disappears once they work.
 */
export default function SoundButton() {
  const [on, setOn] = useState(() => audioReady());
  if (on) return null;
  return (
    <button
      className="sound-button"
      onClick={() => {
        unlockAudio();
        playBuzzIndex(0);
        setTimeout(() => setOn(audioReady()), 200);
      }}
    >
      🔇 Turn on buzz sounds
    </button>
  );
}
