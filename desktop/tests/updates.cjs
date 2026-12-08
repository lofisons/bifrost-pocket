// A newer release (ticket 25): read at start from the releases page (here a
// stub on this computer), it shows one line with a link on the status bar;
// nothing is downloaded. The same version, or no answer, says nothing.
const { app, session } = require("electron");
const http = require("node:http");
const { room, ok, finish, window, driver, wait } = require("./_drive.cjs");

let tag = "v9.9.9";
let asked = 0;
const server = http.createServer((_req, res) => {
  asked++;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ tag_name: tag, html_url: `https://github.com/lofisons/bifrost-pocket/releases/tag/${tag}`, draft: false, prerelease: false }));
});

server.listen(0, "127.0.0.1", () => {
  process.env.POCKET_UPDATE_URL = `http://127.0.0.1:${server.address().port}/latest`;
  process.env.POCKET_UPDATE_DELAY = "0";
  const dir = room("updates");
  app.setName("Bifrost Pocket");
  require("../main.cjs");
  let downloads = 0;
  app.whenReady().then(async () => {
    session.defaultSession.on("will-download", () => downloads++);
    try {
      const win = await window();
      const { ready, until, page } = driver(win);
      await ready();
      const shown = await until(`return !!document.querySelector('[data-pocket="update"]')`, 10000);
      const line = await page(`const a = document.querySelector('[data-pocket="update"]'); return a ? { text: a.textContent, href: a.href } : null`);
      ok("a newer release shows one line with a link to its page", shown && /9\.9\.9/.test(line?.text ?? "") && line?.href === "https://github.com/lofisons/bifrost-pocket/releases/tag/v9.9.9", JSON.stringify(line));
      ok("the releases page was asked once, at start", asked === 1, String(asked));
      await wait(500);
      ok("nothing is downloaded", downloads === 0);
      // the same version as this one says nothing
      const { latest } = require("../updates.cjs");
      tag = `v${app.getVersion()}`;
      const same = await latest(app.getVersion());
      ok("the same version is not newer", same && same.newer === false, JSON.stringify(same));
      const none = await latest(app.getVersion(), "http://127.0.0.1:9/none");
      ok("no answer says nothing", none === null);
    } catch (error) {
      ok("the run", false, String(error?.stack ?? error));
    }
    server.close();
    finish(dir);
  });
});
