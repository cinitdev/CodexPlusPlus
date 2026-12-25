const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {webcrypto} = require("node:crypto");
const src = fs.readFileSync(__dirname + "/magpie.js","utf8");
const turn = id => ({id,status:"completed",items:[
  {type:"userMessage",content:[{type:"text",text:"继续 "+id},{type:"image",url:"secret"}]},
  {type:"commandExecution",text:"secret"},
  {type:"agentMessage",phase:"commentary",text:"secret"},
  {type:"agentMessage",phase:"final_answer",text:"第一步完成，下一步是测试。"},
]});
const target = (id="one",threadId="alpha") => ({hostId:"local",threadId,latestTurnId:id,generationTrigger:"live"});
function setup() {
  const log = [];
  let start;
  const root = {
    crypto:webcrypto,
    addEventListener:(_,cb)=>{start=cb},
    __codexPlusNativePredictions:{
      runtime:{status:()=>({enabled:true})},
      recentTurns:async()=>[turn("one")]
    },
    __codexSessionDeleteBridge:async (route,data)=>{
      log.push({route,data});
      return {status:"ok",suggestion:"继续第二步。",model:"fixture"};
    },
  };
  const load = ()=>vm.runInNewContext(src,{window:root});
  load();
  return { root, log, load, api:root.__codexPlusMagpie, next:()=>start({data:{type:"mcp-notification",method:"turn/started",params:{threadId:"alpha"}}}) };
}
const forbidden = ()=>assert.fail("unexpected fallback");
test("one native result per turn, even across heartbeat and catch-up",async()=>{
  const {api,log,root,load}=setup();
  const a=api.predict(target(),forbidden);
  load();
  const b=root.__codexPlusMagpie.predict({...target(),generationTrigger:"catch_up"},forbidden);
  assert.equal(a,b);
  const result=await a;
  assert.equal(result.text,"继续第二步。");
  assert.equal(result.sourceThreadId,"alpha");
  assert.equal(result.sourceTurnId,"one");
  assert.equal(log.length,1);
  assert.equal(log[0].route,"/magpie/predict");
  assert.doesNotMatch(JSON.stringify(log),/secret|threadId|alpha/);
});
test("cross-thread isolation, stale and interrupted turns",async()=>{
  const {api,log,next}=setup();
  const old=api.predict(target(),forbidden);
  next();
  assert.equal(await old,null);
  assert.equal(await api.predict(target("stale"),forbidden),null);
  assert.equal((await api.predict(target("one","beta"),forbidden)).sourceThreadId,"beta");
  assert.equal(log.length,1);
  assert.equal(api.context([{...turn("one"),status:"interrupted"}],"one").length,0);
});
test("respect native controls and remote threads",async()=>{
  const {root,api,log}=setup();
  assert.equal(api.predict({...target(),hostId:"ssh"},()=>42),42);
  root.__codexPlusNativePredictions.runtime.status=()=>({enabled:false});
  assert.equal(api.predict(target(),()=>7),7);
  assert.equal(log.length,0);
});
test("errors, abstention and multiple lines never trigger a second provider",async()=>{
  for (const response of [null,{status:"ok",suggestion:null},{status:"ok",suggestion:"one\ntwo"},new Error("timeout")]) {
    const {root,api}=setup();
    root.__codexSessionDeleteBridge=async()=>{if(response instanceof Error)throw response;return response};
    assert.equal(await api.predict(target(),forbidden),null);
  }
});
test("rewrite exact local sampling call sites or leave the entire pair untouched", async()=>{
  const {api,root}=setup();
  const factories=["live","catch_up"].map((trigger,i)=>({
    key:"factory"+i,source:'factory'+i+'(t,p,s){let a={...t,generationTrigger:"'+trigger+'"};return p.P(s.requestUserMessagePrediction(a,p))}'
  }));
  assert.equal(api.plan(factories.slice(0,1)).ok,false);
  assert.equal(api.plan([...factories,...factories]).ok,false);
  const planned=api.plan(factories);
  assert.equal(planned.ok,true);
  for (const f of planned.factories) {
    const fn=vm.runInNewContext("({"+f.source+"})",{window:root})[f.key];
    const value=await fn(target(),{}, {requestUserMessagePrediction:forbidden});
    assert.equal(value.text,"继续第二步。");
  }
});
