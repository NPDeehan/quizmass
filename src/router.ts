import { useEffect, useState } from "react";

/**
 * Minimal hash router. Routes look like #/host/ABCD or #/join/ABCD.
 * Hash routing means GitHub Pages only ever serves index.html, so
 * refreshing or sharing a link never hits a 404.
 */
export function useHashPath(): string[] {
  const read = () =>
    window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [parts, setParts] = useState(read);

  useEffect(() => {
    const onChange = () => setParts(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return parts;
}

export function navigate(path: string) {
  window.location.hash = path.startsWith("/") ? path : `/${path}`;
}

/** Absolute URL for a route, used for the QR code. */
export function absoluteUrl(path: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#${path.startsWith("/") ? path : `/${path}`}`;
}
