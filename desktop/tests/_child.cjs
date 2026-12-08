// Bifrost Pocket started as its own process by a test (recovery.cjs, instance.cjs):
// it says READY when the page has started, TITLE on every change of the
// window's title, and RESULT with what CHILD_DO (a script run in the page)
// answered. CHILD_ANSWER answers the close question (0 save, 1 don't save,
// 2 cancel); CHILD_WAIT makes the script wait for a title; CHILD_CLOSE closes the window once the script ran.
const { app, BrowserWindow, dialog } = require("electron");

dialog.showMessageBox = async (_win, options) => ({ response: options?.buttons?.includes("Don't save") ? Number(process.env.CHILD_ANSWER ?? 2) : 0 });
app.setName("Bifrost Pocket");
require("../main.cjs");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

app.whenReady().then(async () => {
  let win;
  for (let i = 0; i < 200 && !(win = BrowserWindow.getAllWindows()[0]); i++) await wait(50);
  const page = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  for (let i = 0; i < 200; i++) {
    if (await page(`return !!window.pocket && !!window.pocket.project()`).catch(() => false)) break;
    await wait(100);
  }
  let last = "";
  const titled = () => {
    if (!win || win.isDestroyed()) return;
    const title = win.getTitle();
    if (title !== last) console.log(`TITLE ${(last = title)}`);
  };
  titled();
  setInterval(titled, 100);
  win.on("page-title-updated", titled);
  console.log("READY");
  // CHILD_WAIT: the script waits for a title that starts so (a file handed over at start)
  for (let i = 0; process.env.CHILD_WAIT && i < 300 && !win.getTitle().startsWith(process.env.CHILD_WAIT); i++) await wait(100);
  if (process.env.CHILD_DO) console.log(`RESULT ${JSON.stringify(await page(process.env.CHILD_DO).catch((e) => String(e)))}`);
  titled();
  if (process.env.CHILD_CLOSE) win.close();
});
