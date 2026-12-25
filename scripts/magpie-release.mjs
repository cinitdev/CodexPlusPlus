// Only the ephemeral Windows runner receives a fork-specific build number.
import { VERSION_FILES, readVersions, readText } from "./release-meta.mjs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const { VERSION: version, GITHUB_REPOSITORY: repo } = process.env;
assert.equal(repo, "cinitdev/CodexPlusPlus");
assert.match(version, /^3\.0\.\d{1,5}$/);
assert.ok(Number(version.split(".")[2]) <= 65535);
assert.equal(process.env.GITHUB_ACTIONS, "true");
const job = process.argv[2];
if (job === "version") {
  // release-meta uses LF section boundaries. The hosted Windows checkout can use CRLF.
  for (const item of VERSION_FILES) {
    const text = readText(item.file);
    if (text.includes("\r\n")) writeFileSync(item.file,text.replaceAll("\r\n","\n"));
  }
  const versions = readVersions();
  const from = versions[0].version;
  assert.ok(from && versions.every(v => v.version === from), "inconsistent upstream versions");
  for (const item of VERSION_FILES) {
    const text = item.bump(readText(item.file), from, version);
    assert.equal(item.read(text),version,item.file);
    writeFileSync(item.file,text);
  }
} else if (job === "metadata") {
  const dir = "dist/windows/";
  const name = "CodexPlusPlus-" + version + "-windows-x64";
  const release = "https://github.com/" + repo + "/releases/";
  const href = release + "download/v" + version + "/";
  const assets = [name+"-setup.exe", name+".zip"].map(file => ({
    name:file, url:href+file,
    sha256:createHash("sha256").update(readFileSync(dir+file)).digest("hex")
  }));
  writeFileSync(dir+"SHA256SUMS.txt",assets.map(a=>a.sha256+"  "+a.name+"\n").join(""));
  assets.push({name:"SHA256SUMS.txt",url:href+"SHA256SUMS.txt"});
  writeFileSync(dir+"latest.json", JSON.stringify({
    version, url:release+"tag/v"+version, prerelease:false,
    body:"Codex++ Magpie · Windows x64", assets
  }, null, 2)+"\n");
} else throw new Error("expected version or metadata");
