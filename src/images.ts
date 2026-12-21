/**
 * Question pictures. When a quiz is loaded the host's browser resolves every
 * "image" / "revealImage" (a file from the loaded folder, or a link), shrinks
 * it and keeps the result in IndexedDB. Each picture is only sent to Firebase
 * when its question is shown, so players never see file names, links, or
 * pictures from questions that haven't come up yet.
 */
import type { Quiz } from "./quiz";

export type ImageField = "image" | "revealImage";

export interface PreparedImage {
  /** A data: URL (normally), or the original link if it couldn't be downloaded. */
  src: string;
  kind: "data" | "link";
  /** The "image" value this came from, so it can be reused across reloads. */
  ref?: string;
}

/** Keyed by imageKey(questionIndex, field). */
export type QuizImages = Record<string, PreparedImage>;

export interface ImageIssue {
  question: number; // 1-based, for messages
  field: ImageField;
  ref: string;
  level: "error" | "warning";
  message: string;
}

export const imageKey = (index: number, field: ImageField) => `${index}:${field}`;

const MAX_SIDE = 1280;
const TARGET_BYTES = 450_000;

// ---------- Loading files ----------

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;

export function isImageFile(name: string) {
  return IMAGE_EXT.test(name);
}

function normalisePath(p: string) {
  return p.replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "").toLowerCase();
}

/**
 * Index files by every suffix of their path, so "flags/japan.svg" matches a
 * file picked as "My Quiz/flags/japan.svg", and "japan.svg" matches by name.
 */
export function indexFiles(files: Array<{ file: File; path: string }>): Map<string, File> {
  const map = new Map<string, File>();
  for (const { file, path } of files) {
    const parts = normalisePath(path || file.name).split("/");
    for (let i = 0; i < parts.length; i++) {
      const key = parts.slice(i).join("/");
      if (!map.has(key)) map.set(key, file);
    }
  }
  return map;
}

/** Collects files from a drop, walking into dropped folders. */
export async function filesFromDrop(dt: DataTransfer): Promise<Array<{ file: File; path: string }>> {
  const entries = Array.from(dt.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => !!e);
  if (entries.length === 0) {
    return Array.from(dt.files).map((file) => ({ file, path: file.name }));
  }
  const out: Array<{ file: File; path: string }> = [];
  async function walk(entry: FileSystemEntry): Promise<void> {
    if (entry.isFile) {
      const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      out.push({ file, path: entry.fullPath });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (batch.length === 0) break;
        for (const child of batch) await walk(child);
      }
    }
  }
  for (const e of entries) await walk(e);
  return out;
}

// ---------- Shrinking ----------

async function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // The decoded image stays usable after the URL is revoked.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function encode(img: HTMLImageElement, maxSide: number, quality: number): string {
  // SVGs without a size report 0; give them a sensible one.
  const w0 = img.naturalWidth || 1200;
  const h0 = img.naturalHeight || 800;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const webp = canvas.toDataURL("image/webp", quality);
  if (webp.startsWith("data:image/webp")) return webp;
  // Browsers that can't encode WebP: JPEG on white (JPEG has no transparency).
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  return canvas.toDataURL("image/jpeg", quality);
}

export async function shrink(blob: Blob): Promise<string> {
  const img = await blobToImage(blob);
  let out = encode(img, MAX_SIDE, 0.82);
  if (out.length > TARGET_BYTES) out = encode(img, 1024, 0.7);
  if (out.length > TARGET_BYTES) out = encode(img, 800, 0.6);
  return out;
}

// ---------- Preparing a quiz ----------

const isLink = (ref: string) => /^https?:\/\//i.test(ref);

/**
 * Full path first ("flags/japan.svg"); if the files were picked one by one
 * they have no folder, so fall back to the file name ("japan.svg").
 */
function findFile(files: Map<string, File>, ref: string): File | undefined {
  const wanted = normalisePath(ref);
  return files.get(wanted) ?? files.get(wanted.split("/").pop()!);
}

export async function prepareImages(
  quiz: Quiz,
  files: Map<string, File>,
  /** Already-prepared pictures; reused when the same ref isn't supplied again. */
  existing: QuizImages = {},
  onProgress?: (done: number, total: number) => void,
): Promise<{ images: QuizImages; issues: ImageIssue[] }> {
  const byRef = new Map<string, PreparedImage>();
  for (const img of Object.values(existing)) if (img.ref) byRef.set(img.ref, img);

  const jobs: Array<{ index: number; field: ImageField; ref: string }> = [];
  quiz.questions.forEach((q, index) => {
    for (const field of ["image", "revealImage"] as const) {
      const ref = q[field];
      if (ref) jobs.push({ index, field, ref });
    }
  });

  const images: QuizImages = {};
  const issues: ImageIssue[] = [];
  let done = 0;
  onProgress?.(0, jobs.length);

  for (const { index, field, ref } of jobs) {
    const issue = (level: ImageIssue["level"], message: string) =>
      issues.push({ question: index + 1, field, ref, level, message });
    const keep = (img: PreparedImage) => {
      images[imageKey(index, field)] = { ...img, ref };
    };

    // A picture we already prepared for this exact ref, unless the file has
    // been supplied again (then re-read it, in case it changed).
    const reusable = byRef.get(ref);
    const supplied = !isLink(ref) && !!findFile(files, ref);
    if (reusable && !supplied) {
      keep(reusable);
      onProgress?.(++done, jobs.length);
      continue;
    }

    try {
      if (isLink(ref)) {
        let blob: Blob | null = null;
        try {
          const res = await fetch(ref, { mode: "cors" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          blob = await res.blob();
        } catch {
          blob = null;
        }
        if (blob) {
          keep({ src: await shrink(blob), kind: "data" });
        } else {
          // Some sites refuse to be downloaded by other pages. Fall back to
          // sending the link itself; players' browsers can still show it.
          keep({ src: ref, kind: "link" });
          issue(
            "warning",
            "This site doesn't allow the picture to be copied, so the link itself is sent to players (they could read it).",
          );
        }
      } else if (ref.startsWith("data:image/")) {
        const blob = await (await fetch(ref)).blob();
        keep({ src: await shrink(blob), kind: "data" });
      } else {
        const file = findFile(files, ref);
        if (!file) {
          issue(
            "error",
            files.size
              ? "This file wasn't among the ones loaded."
              : "This picture is a file, and no picture files were loaded.",
          );
        } else {
          keep({ src: await shrink(file), kind: "data" });
        }
      }
    } catch {
      issue("error", "Couldn't read this picture. Is it a valid image?");
    }
    onProgress?.(++done, jobs.length);
  }
  return { images, issues };
}

// ---------- Storage (IndexedDB: localStorage is too small for pictures) ----------

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("quizmass", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("images");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveImages(code: string, images: QuizImages): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("images", "readwrite");
    tx.objectStore("images").put(images, code);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadImages(code: string): Promise<QuizImages> {
  const db = await openDb();
  const result = await new Promise<QuizImages | undefined>((resolve, reject) => {
    const req = db.transaction("images").objectStore("images").get(code);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result ?? {};
}
