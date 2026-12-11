// What the page may ask of the shell, and nothing else: its project files, the
// unsaved mark, a newer version, and the menu. The page runs isolated and
// sandboxed; this is its only door (ADR 0002: the page saves by itself into
// the browser's storage unless `window.pocketDesktop` lends it a file).
const { contextBridge, ipcRenderer } = require("electron");

const listen = (channel) => (handler) => {
  const heard = (_event, detail) => handler(detail);
  ipcRenderer.on(channel, heard);
  return () => ipcRenderer.removeListener(channel, heard);
};

contextBridge.exposeInMainWorld("pocketDesktop", {
  platform: process.platform,
  projects: {
    // The library folder's projects, then the recent files from elsewhere.
    list: () => ipcRenderer.invoke("pocket:projects-list"),
    read: (file) => ipcRenderer.invoke("pocket:projects-read", file),
    // A project file chosen in the system's dialog: { file, bytes }, or null.
    open: () => ipcRenderer.invoke("pocket:projects-open"),
    // Written to `file`; with no file, or `as`, to one chosen in the system's dialog.
    // `copy` writes it without binding the project to it. Answers { file } or { error }, or null if cancelled.
    save: (file, bytes, name, how) => ipcRenderer.invoke("pocket:projects-save", file, bytes, name, how),
    // A copy in the library under a free name (a copy of a project, one carried over from the browser).
    add: (name, bytes) => ipcRenderer.invoke("pocket:projects-add", name, bytes),
    trash: (file) => ipcRenderer.invoke("pocket:projects-trash", file),
    reveal: (file) => ipcRenderer.invoke("pocket:projects-reveal", file),
    // What was not saved: written beside the file a moment after each change, let go of, or found after a crash.
    recover: (file, bytes) => ipcRenderer.invoke("pocket:projects-recover", file, bytes),
    discard: () => ipcRenderer.invoke("pocket:projects-discard"),
    recovered: () => ipcRenderer.invoke("pocket:projects-recovered"),
  },
  // The project handed to Bifrost: written into Bifrost's projects folder and
  // opened in Bifrost when it is installed. Answers { file, opened } or { error }.
  bifrost: {
    send: (bytes, name) => ipcRenderer.invoke("pocket:bifrost-send", bytes, name),
  },
  // The unsaved mark on the title, and the file the window is about.
  dirty: (on, name, file) => ipcRenderer.send("pocket:dirty", Boolean(on), String(name || ""), file || null),
  // Before another project replaces this one: "save", "discard" or "cancel".
  ask: (name) => ipcRenderer.invoke("pocket:ask", name),
  // The window may close now (after the page saved, when closing asked it to).
  leave: () => ipcRenderer.invoke("pocket:leave"),
  // A newer release: { version, url } once the start's check found one.
  updates: {
    latest: () => ipcRenderer.invoke("pocket:update-latest"),
    on: listen("pocket:update"),
  },
  // The page's ground as its colour scheme paints it (#rrggbb), for the window behind it.
  paint: (colour) => ipcRenderer.send("pocket:paint", String(colour)),
  // The page is ready for files handed over by the system.
  ready: () => ipcRenderer.send("pocket:ready"),
  onMenu: listen("pocket:menu"),
  // A file handed over by the system: { file, bytes }.
  onOpen: listen("pocket:open"),
});
