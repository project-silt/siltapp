// Read-only comparison of a candidate archive against an independent mainnet node.
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {parseArgs} from "node:util";
import {rpc, query, fromHex} from "../../vendor/wallet-network.mjs";

const args = parseArgs({options:{
  candidate:{type:"string"}, history:{type:"string"}, reference:{type:"string"},
  public:{type:"boolean",default:false}
}}).values;
if (!args.candidate || !args.history || !args.reference)
  throw new Error("Supply --candidate RPC --history HISTORY_BASE --reference INDEPENDENT_RPC [--public].");
const call = url => (method,...params) => rpc(url,method,...params);
const local = call(args.candidate);
const reference = call(args.reference);
const genesis = "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b";
const origin = "https://siltapp.io";
const history = path => new URL(args.history.replace(/\/$/,"") + path);
const get = async path => {
  const res = await fetch(history(path),{headers:{Origin:origin},signal:AbortSignal.timeout(12000)});
  assert.equal(res.status,200,path);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"),origin);
  return res.json();
};
const value = async (call, height, account) => {
  const at = await call("chain_getBlockHash",height);
  const reader = await query({at,call},1,fromHex(account)); return reader.u64();
};
const distinct = await Promise.all([local("system_localPeerId"),reference("system_localPeerId")]);
assert.ok(distinct.every(id=>typeof id==="string" && /^[1-9A-HJ-NP-Za-km-z]{32,}$/.test(id)));
assert.notEqual(...distinct,"Candidate and reference are the same node.");
assert.equal(await local("chain_getBlockHash",0),genesis);
assert.equal(await reference("chain_getBlockHash",0),genesis);
async function shared(historyHeight) {
  const heads = await Promise.all([local("chain_getHeader"),reference("chain_getHeader")]);
  const heights = heads.map(h=>Number.parseInt(h.number,16));
  assert.ok(heights.every(h=>Number.isSafeInteger(h) && h>=101),"Archive height is below 101.");
  assert.ok(Math.abs(heights[0]-heights[1])<=4,"Observer is not near the reference tip.");
  const fixed = Math.min(...heights,historyHeight)-8;
  assert.ok(fixed>=1 && heights[0]-historyHeight<=5,"History lag exceeds the launch check.");
  const [hash,other,record] = await Promise.all([local("chain_getBlockHash",fixed),
    reference("chain_getBlockHash",fixed),get("/blocks/"+fixed)]);
  assert.match(hash,/^0x[0-9a-f]{64}$/);
  assert.equal(hash,other,"Fixed-height mainnet hashes differ.");
  assert.equal(hash,record.block.hash,"Fixed-height history hash differs from RPC.");
  return {heights,fixed,hash};
}
async function sample() {
  const [health,info] = await Promise.all([local("system_health"),get("/status")]);
  assert.ok(health.peers>=1 && !health.isSyncing,"Observer is unpeered or syncing.");
  assert.equal(info.genesis,genesis);
  assert.ok(Number.isSafeInteger(info.indexedHeight) && info.indexedHeight>=101);
  assert.equal(await local("chain_getBlockHash",info.indexedHeight),info.indexedHash);
  return {...await shared(info.indexedHeight),indexed:info.indexedHeight,peers:health.peers};
}
const first=await sample();
const one=(await get("/blocks/1")).block;
assert.equal(one.hash,await reference("chain_getBlockHash",1));
assert.deepEqual([one.reward.amountGrains,one.reward.unlockHeight,one.reward.matured],["250000000",101,true]);
const [at100,at101,ref101]=await Promise.all([value(local,100,one.reward.account),value(local,101,one.reward.account),
  value(reference,101,one.reward.account)]);
assert.equal(at101,ref101);
assert.equal(at101-at100,250000000n,"Historical balance does not include the first maturation.");
if (args.public) {
  assert.equal(new URL(args.candidate).protocol,"https:");
  const result=await fetch(args.candidate,{method:"OPTIONS",headers:{Origin:origin,
    "Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"content-type"}});
  assert.equal(result.status,204);
  assert.equal(result.headers.get("Access-Control-Allow-Origin"),origin);
  assert.equal(result.headers.get("Access-Control-Allow-Methods"),"POST");
  assert.match(result.headers.get("Access-Control-Allow-Headers"),/content-type/i);
  const post=await fetch(args.candidate,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"chain_getBlockHash",params:[0]})});
  assert.equal(post.headers.get("Access-Control-Allow-Origin"),origin);
  assert.equal((await post.json()).result,genesis);
  assert.equal((await fetch(history("/status"),{method:"POST"})).status,403);
  assert.equal((await fetch(history("/status"),{headers:{Origin:"https://example.org"}})).status,403);
  await new Promise((resolve,reject)=>{
    const url=new URL("/ws",args.candidate); url.protocol="wss:";
    const ws=new WebSocket(url);
    const timer=setTimeout(()=>finish(new Error("WSS genesis response timed out")),12000);
    function finish(error) { clearTimeout(timer); ws.close(); if(error)reject(error);else resolve(); }
    ws.onopen=()=>ws.send(JSON.stringify({jsonrpc:"2.0",id:1,method:"chain_getBlockHash",params:[0]}));
    ws.onerror=()=>finish(new Error("WSS connection failed"));
    ws.onmessage=({data})=>{ try { assert.equal(JSON.parse(data).result,genesis); finish(); } catch(e){finish(e);} };
  });
}
await delay(18000);
const last=await sample();
assert.ok(last.heights[0]>first.heights[0] && last.indexed>first.indexed,
  "No observed progress during the sample. Check producer availability and repeat before switching.");
assert.equal(await local("chain_getBlockHash",first.fixed),first.hash,"Reference point moved. Repeat after convergence.");
assert.equal(await reference("chain_getBlockHash",first.fixed),first.hash,"Reference changed branch during the check.");
console.log(JSON.stringify({genesis,candidatePeer:distinct[0],referencePeer:distinct[1],first,last,
  historicalMaturation:"250000000",publicHttpsAndWss:args.public},null,2));
