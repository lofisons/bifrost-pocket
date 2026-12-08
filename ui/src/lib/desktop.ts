// The desktop shell's door (desktop/preload.cjs), when the page runs inside
// it. Whether it is there is the one fact that decides how saving works
// (ADR 0002): with it, a project is bound to a file and saved when the person
// says so; without it, a project is kept in the browser's storage by itself.

export interface Listed {
  id: string;
  file: string;
  name: string;
  updated: number;
  bpm: number;
  tracks: number;
  preview: boolean;
  /** Opened from outside the library folder. */
  recent?: boolean;
}
export type Saved = { file: string; error?: undefined } | { error: string; file?: undefined } | null;
export type Answer = "save" | "discard" | "cancel";

export interface Desktop {
  platform: string;
  projects: {
    list(): Promise<Listed[]>;
    read(file: string): Promise<Uint8Array>;
    open(): Promise<{ file: string; bytes: Uint8Array } | null>;
    save(file: string | null, bytes: Uint8Array, name: string, how?: "as" | "copy"): Promise<Saved>;
    add(name: string, bytes: Uint8Array): Promise<Saved>;
    trash(file: string): Promise<boolean>;
    reveal(file?: string): Promise<void>;
    recover(file: string | null, bytes: Uint8Array): Promise<void>;
    discard(): Promise<void>;
    recovered(): Promise<{ file: string | null; bytes: Uint8Array } | null>;
  };
  bifrost: {
    send(bytes: Uint8Array, name: string): Promise<{ file: string; opened: boolean; error?: undefined } | { error: string; file?: undefined; opened?: undefined }>;
  };
  dirty(on: boolean, name: string, file: string | null): void;
  ask(name: string): Promise<Answer>;
  leave(): Promise<void>;
  updates: {
    latest(): Promise<{ version: string; url: string } | null>;
    on(handler: (u: { version: string; url: string }) => void): () => void;
  };
  ready(): void;
  onMenu(handler: (what: string) => void): () => void;
  onOpen(handler: (f: { file: string; bytes: Uint8Array }) => void): () => void;
}

export const desktop: Desktop | undefined = (globalThis as { pocketDesktop?: Desktop }).pocketDesktop;
