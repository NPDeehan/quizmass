import { useEffect, useState } from "react";
import type { Session } from "../session";

/** The current picture, if this question has one. True while it's still on its way. */
export function questionPicture(session: Session): { src: string | null } | null {
  const cur = session.current;
  if (!cur) return null;
  const media = session.media;
  if (media && media.index === cur.index) return { src: media.src };
  return cur.hasImage ? { src: null } : null;
}

interface Props {
  session: Session;
  /** Phones: tap to see the picture full screen. */
  zoomable?: boolean;
  className?: string;
}

export default function QuestionImage({ session, zoomable, className = "" }: Props) {
  const pic = questionPicture(session);
  const [zoomed, setZoomed] = useState(false);

  // Close the full-screen view when the picture changes (new question or reveal).
  useEffect(() => setZoomed(false), [pic?.src]);

  if (!pic) return null;

  return (
    <>
      <div
        className={`q-image ${zoomable ? "zoomable" : ""} ${className}`}
        onClick={zoomable && pic.src ? () => setZoomed(true) : undefined}
      >
        {pic.src ? (
          <img key={pic.src.slice(-40)} src={pic.src} alt="Question picture" draggable={false} />
        ) : (
          <div className="q-image-loading">Loading picture…</div>
        )}
        {zoomable && pic.src && <span className="zoom-hint">Tap to enlarge</span>}
      </div>
      {zoomed && pic.src && (
        <div className="image-overlay" onClick={() => setZoomed(false)}>
          <img src={pic.src} alt="Question picture, full screen" />
          <span className="zoom-hint">Tap to close</span>
        </div>
      )}
    </>
  );
}
