// Only the generated renderer and its line counts may be rebuilt during a merge.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const manifest = "assets/inject/renderer-inject/manifest.json";
const bundle = "assets/inject/renderer-inject.js";
const shared = "assets/inject/renderer-inject/09-extension-presentation.generated.js";
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 << 20 });

function withoutCounts(doc) {
  assert.ok(Array.isArray(doc.fragments) && doc.fragments.length, "invalid fragment list");
  return { ...doc, fragments: doc.fragments.map(({ lines, ...entry }) => entry) };
}

export function selectManifest(base, ours, theirs) {
  const [b, o, t] = [base, ours, theirs].map(withoutCounts);
  if (isDeepStrictEqual(b, o)) return theirs;
  if (isDeepStrictEqual(b, t) || isDeepStrictEqual(o, t)) return ours;
  throw new Error("Both sides changed the fragment definitions. Manual merge required.");
}

export function checkConflicts(entries) {
  for (const [status, name] of entries) {
    if (status !== "UU" || ![manifest, bundle, shared].includes(name)) {
      throw new Error("Manual merge required: " + status + " " + name);
    }
  }
}

function reconcile() {
  git("rev-parse", "--verify", "MERGE_HEAD");
  const entries = git("status", "--porcelain=v1", "-z", "--untracked-files=no")
    .split("\0").filter(s => /^(UU|UD|DU|DD|AA|AU|UA) /.test(s))
    .map(s => [s.slice(0, 2), s.slice(3)]);
  checkConflicts(entries);
  if (entries.some(([, name]) => name === manifest)) {
    const versions = [1, 2, 3].map(i => JSON.parse(git("show", ":" + i + ":" + manifest)));
    const selected = selectManifest(...versions);
    writeFileSync(manifest, JSON.stringify(selected, null, 2) + "\n");
    console.log("Resolved generated line counts, preserving the fragment definitions.");
  }
  for (const file of [manifest, bundle, shared]) {
    // Never resurrect a file removed by a layout change.
    assert.ok(git("ls-files", "--stage", "--", file).trim(), "Missing renderer file: " + file);
  }
  for (const args of [[], ["--check"]]) {
    execFileSync(process.execPath, ["scripts/assemble-renderer-inject.mjs", ...args], { stdio: "inherit" });
  }
  git("add", "--", manifest, bundle, shared);
  assert.equal(git("ls-files", "-u"), "", "Unresolved index entries");
  git("diff", "--exit-code", "--");
}

export function checkUpdateSource(source) {
  const repo = "cinitdev/CodexPlusPlus";
  for (const [key, value] of Object.entries({
    DEFAULT_REPOSITORY: repo,
    DEFAULT_LATEST_JSON_URL: "https://github.com/" + repo + "/releases/latest/download/latest.json",
    DEFAULT_RELEASES_API_URL: "https://api.github.com/repos/" + repo + "/releases?per_page=15",
  })) {
    const field = new RegExp("^pub const " + key + ': &str =\\s*"([^"]+)";', "m");
    assert.equal(source.match(field)?.[1], value, "Unexpected " + key);
  }
  assert.match(source, /fetch_latest_release\(DEFAULT_LATEST_JSON_URL\)/);
  assert.match(source, /\.get\(DEFAULT_RELEASES_API_URL\)/);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "reconcile") reconcile();
  else if (process.argv[2] !== "check") throw new Error("Expected reconcile or check");
  checkUpdateSource(readFileSync("crates/codex-plus-core/src/update.rs", "utf8"));
}
