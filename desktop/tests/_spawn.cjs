// A copy of Bifrost Pocket started by a test as its own process (_child.cjs), and
// what it says, line by line.
const { spawn } = require("node:child_process");
const path = require("node:path");

function start(env, files = []) {
  const child = spawn(process.execPath, ["--no-sandbox", path.join(__dirname, "_child.cjs"), ...files], {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    // its own process group, so a crash kills its helpers too
    detached: process.platform !== "win32",
  });
  const lines = [];
  let rest = "";
  child.stdout.on("data", (chunk) => {
    const text = rest + chunk.toString();
    const parts = text.split("\n");
    rest = parts.pop();
    lines.push(...parts);
  });
  child.stderr.on("data", () => {});
  const exited = new Promise((done) => child.on("exit", (code, signal) => done(code ?? signal)));
  // the first line that passes `test`, or null after `ms`
  const heard = async (test, ms = 30000) => {
    for (let waited = 0; waited < ms; waited += 100) {
      const line = lines.find(test);
      if (line) return line;
      await new Promise((done) => setTimeout(done, 100));
    }
    return null;
  };
  const result = async () => {
    const line = await heard((l) => l.startsWith("RESULT "));
    return line ? JSON.parse(line.slice(7)) : null;
  };
  const title = () => [...lines].reverse().find((l) => l.startsWith("TITLE "))?.slice(6) ?? "";
  // killed outright, as a crash would end it: the app and every helper it started
  const kill = () => {
    try {
      if (process.platform === "win32") child.kill("SIGKILL");
      else process.kill(-child.pid, "SIGKILL");
    } catch {
      // gone already
    }
    return exited;
  };
  return { child, lines, heard, result, title, exited, kill };
}

module.exports = { start };
