// The projects a person keeps in this browser: each one a whole project,
// saved as the bytes of a project file (`.lf`). IndexedDB, because a project
// with recordings in it does not fit in the smaller stores.

import { zipEntry } from "./zip";
import { desktop } from "./desktop";

export interface SetInfo {
  id: string;
  name: string;
  /** Milliseconds since 1970. */
  updated: number;
  bpm: number;
  tracks: number;
  /** Its file carries a preview: the first thirty seconds of the song as last exported. */
  preview?: boolean;
}
interface ProjectRow extends SetInfo {
  lf: Uint8Array;
}

/** A project file as the engine answers it: its bytes as base64, and what the list shows. */
export interface FileInfo {
  lf: string;
  name: string;
  bpm: number;
  tracks: number;
}

const DB = "pocket";
const STORE = "projects";
let opening: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opening ??= new Promise((ok, err) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => err(r.error);
  });
  return opening;
}

function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((ok, err) => {
        const r = work(d.transaction(store, mode).objectStore(store));
        r.onsuccess = () => ok(r.result);
        r.onerror = () => err(r.error);
      }),
  );
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const toBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Every project, the one touched last first. */
export async function listSets(): Promise<SetInfo[]> {
  const rows = await run<ProjectRow[]>("readonly", (s) => s.getAll()).catch(() => []);
  return rows
    .map(({ id, name, updated, bpm, tracks, lf }) => ({ id, name, updated, bpm, tracks, preview: !!(lf && zipEntry(lf, "preview.wav")) }))
    .sort((a, b) => b.updated - a.updated);
}

/** A project's preview (`preview.wav` in its file), if it has one. */
export async function previewOf(id: string): Promise<Uint8Array | null> {
  // on a desktop the list is the folder's files, by their paths
  const lf = desktop ? await desktop.projects.read(id).catch(() => null) : await loadSet(id);
  return lf ? zipEntry(lf, "preview.wav") : null;
}

/** A project's file. */
export async function loadSet(id: string): Promise<Uint8Array | null> {
  const row = await run<ProjectRow | undefined>("readonly", (s) => s.get(id)).catch(() => undefined);
  return row?.lf ?? null;
}

export async function saveSet(id: string, file: FileInfo): Promise<void> {
  const row: ProjectRow = { id, name: file.name || "Untitled", updated: Date.now(), bpm: Math.round(file.bpm), tracks: file.tracks, lf: toBytes(file.lf) };
  await run("readwrite", (s) => s.put(row));
}

export async function deleteSet(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
}
