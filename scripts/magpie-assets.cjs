// Offline compatibility check. No CDP connection, application startup, source export or disk writes.
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const path = require("node:path");
const fd = fs.openSync(process.argv[2], "r");
function read(offset, n) {
  const out = Buffer.alloc(n);
  assert.equal(fs.readSync(fd, out, 0, n, offset), n);
  return out;
}
const head = read(0,16);
const base = head.readUInt32LE(4)+8;
const webview = JSON.parse(read(16,head.readUInt32LE(12))).files.webview.files;
const tree = webview.assets.files;
const index = webview["index.html"];
const html = read(base+Number(index.offset),index.size).toString();
const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m=>({src:new URL(m[1],"app://-/").href}));
const box = vm.createContext({ URL, console, setTimeout, clearTimeout });
box.window = box;
for (const name of ["native-fast-unlock","native-fast-rspack","native-predictions","magpie"]) {
  const src = fs.readFileSync(path.join(__dirname, "../assets/inject/" + name + ".js"), "utf8");
  vm.runInContext(src,box,{timeout:3000,filename:name});
}
box.__codexPlusNativePredictions.runtime.update({ enhancementsEnabled:true, codexAppNativePredictions:true });
const entries = new Map();
const factories = [];
for (const [name,v] of Object.entries(tree)) {
  if (/^\d+\.[a-f\d]+\.js$/.test(name)) entries.set("app://-/assets/"+name, read(base+Number(v.offset),v.size).toString());
}
for (const [name,v] of Object.entries(tree.async.files)) {
  if (!name.endsWith(".js") || !v.offset) continue;
  const code = read(base+Number(v.offset),v.size).toString();
  if (!code.includes(".requestUserMessagePrediction(")) continue;
  const start = code.indexOf("export const __webpack_modules__=");
  assert.ok(start>=0);
  const body = code.slice(start+"export const __webpack_modules__=".length).split("\n//# sourceMappingURL=")[0].trim().replace(/;$/,"");
  // Only instantiate the module table. Never execute any Codex factory.
  const modules = vm.runInNewContext("("+body+")",{}, {timeout:3000});
  for (const [key,fn] of Object.entries(modules)) {
    const source = Function.prototype.toString.call(fn);
    if (source.includes(".requestUserMessagePrediction(")) {
      factories.push({key,source});
      console.log(name,key,source.length);
    }
  }
}
fs.closeSync(fd);
(async () => {
  const prepare = box.__codexPlusNativeFastUnlock.prepareDocumentModules;
  const result = await prepare({
    location:{protocol:"app:",host:"-"},
    document:{scripts},
    fetchText:async url=>entries.get(url),
    readRspackFactories:async()=>factories,
  });
  console.log(JSON.stringify(result.diagnostics));
  assert.equal(result.ok,true);
  assert.equal(result.diagnostics.rewriters.predictions,"magpie");
  assert.equal(result.diagnostics.rewriters.fast,undefined);
  const body = result.modules[0].patchedSource;
  assert.equal(body.split("window.__codexPlusMagpie.predict(").length-1,2);
  const check = require("node:child_process").spawnSync(process.execPath,["--check","--input-type=module"],{input:body});
  assert.equal(check.status,0,"Syntax check of transformed chunk failed");
  console.log("PASS: both local prediction sites, Rspack registration, syntax");
})().catch(e=>{console.error(e.message);process.exitCode=1});
