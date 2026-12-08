// Whether a newer Bifrost Pocket has been released: the latest release on GitHub,
// read as the app starts and when the person asks from the menu. Nothing is
// downloaded or installed; the page shows a quiet notice with a link to the
// release. Offline, or with GitHub not answering, nothing is said.
const LATEST = "https://api.github.com/repos/lofisons/pocket/releases/latest";

// A version as its numbers: "v0.4.1" is [0, 4, 1]. What follows a dash (a pre-release) is left out.
const numbers = (version) =>
  String(version ?? "")
    .trim()
    .replace(/^v/i, "")
    .split("-")[0]
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);

// Whether `a` is a later version than `b`.
function newer(a, b) {
  const [x, y] = [numbers(a), numbers(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

// The latest release, as { version, url, newer }, or null when it could not be read.
async function latest(current, url = process.env.POCKET_UPDATE_URL || LATEST) {
  try {
    const response = await fetch(url, { headers: { accept: "application/vnd.github+json", "user-agent": "Bifrost Pocket" }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const release = await response.json();
    if (!release || typeof release.tag_name !== "string" || release.draft || release.prerelease) return null;
    const version = release.tag_name.replace(/^v/i, "");
    const page = typeof release.html_url === "string" && /^https:\/\//.test(release.html_url) ? release.html_url : "https://github.com/lofisons/bifrost-pocket/releases/latest";
    return { version, current, url: page, newer: newer(version, current) };
  } catch {
    return null;
  }
}

module.exports = { newer, latest };
