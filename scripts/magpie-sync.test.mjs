import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkConflicts, checkUpdateSource, selectManifest } from "./magpie-sync.mjs";

const table = (lines, description = "settings") => ({
  fragments: [{ name: "40-backend-settings.js", description, lines }],
});
test("merge line-count conflicts while preserving changes to fragment definitions", () => {
  const base = table(4516);
  const ours = table(4517);
  const theirs = table(4525, "new title");
  assert.deepEqual(selectManifest(base, ours, theirs), theirs);
  assert.deepEqual(selectManifest(base, theirs, ours), theirs);
  assert.throws(() => selectManifest(base, table(4517, "fork title"), theirs), /Manual merge/);
});
test("only update/update conflicts in known outputs are eligible", () => {
  const manifest = "assets/inject/renderer-inject/manifest.json";
  checkConflicts([["UU", manifest], ["UU", "assets/inject/renderer-inject.js"]]);
  for (const [status, path] of [
    ["UD", manifest], ["AA", manifest], ["UU", "assets/inject/native-predictions.js"],
    ["UU", "crates/codex-plus-core/src/update.rs"], ["UU", "unrelated.generated.js"],
  ]) {
    assert.throws(() => checkConflicts([["UU", manifest], [status, path]]), /Manual merge/);
  }
});
test("reject a different update repository, including the beta channel", () => {
  const source = readFileSync("crates/codex-plus-core/src/update.rs", "utf8");
  checkUpdateSource(source);
  for (const suffix of ['";', "/releases/latest", "/releases?per_page"]) {
    const expected = "cinitdev/CodexPlusPlus" + suffix;
    assert.throws(() => checkUpdateSource(source.replace(expected, "other/repo" + suffix)));
  }
});
