import assert from "node:assert/strict";
import {afterEach,test} from "node:test";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {receivingAddress} from "../vendor/address.mjs";
import {Store} from "./store.mjs";
import {syncStep,limitRpc} from "./sync.mjs";
import {createServer,route} from "./server.mjs";

const hash=n=>"0x"+n.toString(16).padStart(64,"0");
const genesis=hash(999),alice=hash(10),bob=hash(11),cara=hash(12);
const cleanups=[];
afterEach(async()=>{while(cleanups.length) await cleanups.pop()();});
const store=()=>{const db=new Store(":memory:",genesis); cleanups.push(()=>db.close());return db;};
function pow(height, id, parentHash, miner=alice, amount="250000000") {
  return {height,hash:hash(id),parentHash,timestampMs:height*3000,
    reward:{account:miner,amount,unlockHeight:height+2},transactions:[]};
}
const first={height:0,hash:genesis,parentHash:hash(0),reward:null,transactions:[]};
const b1=pow(1,101,genesis);
const b2=pow(2,102,b1.hash);
const b3=pow(3,103,b2.hash);
const fork2=pow(2,202,b1.hash,bob,"300000000");
const fork3=pow(3,203,fork2.hash,bob);
function transfer(n,to,success=true) {
  return {extrinsicIndex:n,extrinsicHash:hash(300+n),txId:hash(400+n),account:alice,recipient:to,amount:"1000",asset:"SILT",action:"transfer",
    fee:"3",success,error:success?null:"Insufficient balance"};
}
function rpcFixture(initial) {
  const db=new Map(), fixture={height:0,requests:0,offline:false};
  fixture.set=(chain, finalized=0)=>{
    fixture.chain=chain;
    fixture.height=chain.at(-1).height;
    fixture.finalized=finalized;
    for(const b of chain) db.set(b.hash,b);
  };
  fixture.set(initial);
  fixture.call=async(method,...args)=>{
    fixture.requests++;
    if(fixture.offline)throw new Error("Observer offline");
    if(method==="chain_getBlockHash") return fixture.chain[args[0]??fixture.height]?.hash ?? null;
    if(method==="chain_getFinalizedHead")return fixture.chain[fixture.finalized].hash;
    const block=db.get(args[0]); assert.ok(block);
    const header={parentHash:block.parentHash,number:"0x"+block.height.toString(16)};
    if(method==="chain_getHeader")return header;
    if(method==="chain_getBlock")return {block:{header,extrinsics:[]}};
    throw new Error("Unexpected RPC "+method);
  };
  fixture.decode=async(call,hash)=>db.get(hash);
  fixture.sync=(db,opts)=>syncStep(db,fixture.call,fixture.decode,opts);
  return fixture;
}
const get=(db,path)=>route(db,{method:"GET",url:"/history/v1/"+path});

test("restart midway through backfill, failure with observer offline, resume with exact reward maturity",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"silt-history-"));cleanups.push(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,"db.sqlite");
  const node=rpcFixture([first,b1,b2,b3]);node.finalized=2;
  let db=new Store(path,genesis);
  await node.sync(db,{batchSize:2});
  assert.equal(db.tip().height,1);assert.equal(db.checkpoint().hash,b1.hash);
  assert.equal(get(db,"accounts/"+alice).mining.pendingGrains,"250000000");
  db.close();
  db=new Store(path,genesis);cleanups.push(()=>db.close());node.offline=true;
  await assert.rejects(node.sync(db),/offline/);
  assert.equal(db.meta().stale,true);
  assert.equal(get(db,"blocks/1").block.hash,b1.hash);
  node.offline=false; await node.sync(db);
  const acct=get(db,"accounts/"+receivingAddress(alice));
  assert.equal(acct.account,alice);
  assert.deepEqual({...acct.mining},{blocks:3,totalGrains:"750000000",pendingGrains:"500000000",nextUnlockHeight:4,nextUnlockGrains:"250000000"});
  assert.equal(acct.activity.find(row=>row.height===1).matured,true);
  assert.equal(acct.activity.find(row=>row.height===2).matured,false);
  assert.equal(acct.finalizedHeight,2);
  const overview=get(db,"overview?blocks=2");
  assert.equal(overview.recent[0].height,db.tip().height);
  assert.equal(overview.recent[0].transactions,0);
  assert.equal(overview.producers.window,2);
  assert.equal(overview.producers.counts.reduce((n,row)=>n+row.blocks,0),2);
  assert.throws(()=>get(db,"overview?blocks=9999"),e=>e.status===400);
  assert.equal(db.meta().stale,false);
  await node.sync(db);
  assert.deepEqual({...get(db,"accounts/"+alice).mining},{...acct.mining});
  assert.throws(()=>new Store(path,hash(123456)),/different genesis/);
});

test("forked rewards, receipts and pending totals follow the canonical branch, retain orphan permalinks, reject orphan cursors",async()=>{
  const db=store(),spend={...b2,transactions:[transfer(1,bob)]};
  const node=rpcFixture([first,b1,spend,b3]);await node.sync(db);
  const before=get(db,"accounts/"+alice+"?limit=1");
  assert.ok(before.nextCursor);
  const tx=transfer(1,bob),id=tx.txId;
  assert.equal(get(db,"transactions/"+id).transaction.status,"provisional");
  assert.equal(get(db,"accounts/"+bob).activity.length,1);
  node.set([first,b1,fork2,fork3]);await node.sync(db);
  assert.equal(get(db,"blocks/2").block.hash,fork2.hash);
  assert.equal(get(db,"blocks/"+spend.hash).block.status,"orphaned");
  assert.equal(get(db,"transactions/"+id+"?block="+spend.hash).transaction.status,"orphaned");
  assert.throws(()=>get(db,"accounts/"+alice+"?cursor="+before.nextCursor),e=>e.status===409);
  assert.deepEqual({...get(db,"accounts/"+bob).mining},{blocks:2,totalGrains:"550000000",pendingGrains:"550000000",nextUnlockHeight:4,nextUnlockGrains:"300000000"});
  assert.equal(get(db,"accounts/"+bob+"?kind=transaction").activity.length,0);
  assert.equal(get(db,"accounts/"+alice).mining.totalGrains,"250000000");
  node.set([first,b1,spend,b3],2);await node.sync(db);
  assert.equal(get(db,"accounts/"+bob+"?kind=transaction").activity.length,1);
  assert.equal(get(db,"accounts/"+bob).mining.totalGrains,"0");
  assert.equal(get(db,"transactions/"+id).transaction.status,"finalized");
  node.set([first,b1,fork2,fork3],2);
  await assert.rejects(node.sync(db),/checkpoint/);
  assert.equal(get(db,"blocks/2").block.hash,spend.hash);
});

test("account activity order, filters, failed sends, grain precision, both transaction IDs and recipient history",async()=>{
  const db=store();
  const huge="9007199254740993";
  const large={...b1,reward:{...b1.reward,amount:huge},transactions:[transfer(1,bob),transfer(2,cara,false),transfer(3,bob)]};
  const node=rpcFixture([first,large,b2]);await node.sync(db);
  assert.equal(get(db,"accounts/"+alice).mining.totalGrains,(BigInt(huge)+250000000n).toString());
  assert.equal(get(db,"blocks/1").block.reward.amountGrains,huge);
  assert.equal(get(db,"accounts/"+alice+"?kind=mining").activity[1].amountGrains,huge);
  const page=get(db,"accounts/"+alice+"?limit=2&kind=transaction");
  assert.deepEqual(page.activity.map(x=>x.extrinsicIndex),[3,2]);
  assert.deepEqual(page.activity[1].transfers,[]);
  assert.equal(page.activity[1].success,false);
  assert.equal(page.activity[1].feeGrains,"3");
  node.set([first,large,b2,b3]);await node.sync(db);
  const page2=get(db,"accounts/"+alice+"?limit=2&kind=transaction&cursor="+page.nextCursor);
  assert.deepEqual(page2.activity.map(x=>x.extrinsicIndex),[1]);
  assert.equal(page2.asOfHeight,2);
  assert.equal(page2.indexedHeight,3);
  const recipients=get(db,"accounts/"+bob);
  assert.equal(recipients.activity.length,2);
  assert.equal(recipients.activity[0].role,"recipient");
  assert.deepEqual(recipients.activity[0].transfers,[{from:alice,to:bob,asset:"SILT",amountGrains:"1000"}]);
  assert.deepEqual(get(db,"accounts/"+cara).activity,[]);
  assert.equal(get(db,"transactions/"+hash(301)).transaction.txId,hash(401));
  assert.equal(get(db,"transactions/"+hash(401)).transaction.extrinsicHash,hash(301));
  assert.equal(get(db,"search?q="+hash(401)).results[0].type,"transaction");
  assert.equal(get(db,"search?q="+receivingAddress(alice)).results[0].id,alice);
  assert.equal(get(db,"search?q=1").results[0].id,b1.hash);
  assert.throws(()=>get(db,"accounts/"+bob+"?limit=51"),e=>e.status===400);
  assert.throws(()=>get(db,"blocks/8"),e=>e.status===404);
});

test("25 concurrent readers share the cache, fetch zero upstream reads and see fresh canonical data after a fork",async()=>{
  const db=store(),node=rpcFixture([first,b1,b2,b3]);await node.sync(db);
  const server=createServer(db);await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  cleanups.push(async()=>{const closed=new Promise(resolve=>server.close(resolve));server.closeAllConnections();await closed;});
  const url="http://127.0.0.1:"+server.address().port+"/history/v1";
  const count=node.requests;
  const responses=await Promise.all(Array.from({length:25},async()=>{const res=await fetch(url+"/accounts/"+alice,{headers:{Origin:"https://siltapp.io"}});assert.equal(res.headers.get("access-control-allow-origin"),"https://siltapp.io");return res.json();}));
  assert.ok(responses.every(res=>res.mining.totalGrains==="750000000"));
  assert.equal(server.historyCache.hits,24);
  assert.equal(node.requests,count);
  const blocked=await fetch(url+"/accounts/"+alice,{method:"POST"});assert.equal(blocked.status,405);
  node.set([first,b1,fork2,fork3],3);await node.sync(db);
  assert.equal((await (await fetch(url+"/accounts/"+alice)).json()).mining.totalGrains,"250000000");
  assert.equal((await (await fetch(url+"/blocks/"+b1.hash)).json()).block.status,"finalized");
  node.set([first,b1,fork2,fork3,pow(4,204,fork3.hash)],3);await node.sync(db);
  const immutable=await (await fetch(url+"/blocks/"+b1.hash)).json();
  assert.equal(immutable.indexedHeight,4);assert.equal(immutable.block.reward.matured,true);
  assert.equal(server.historyCache.hits,25);
});

test("mismatched checkpoint rolls back an entire partial insert; bounded parallel upstream requests",async()=>{
  const db=store(),node=rpcFixture([first,b1]);await node.sync(db);
  assert.throws(()=>db.apply(b1,[b2],{height:2,hash:fork2.hash}),/Finalized hash/);
  assert.equal(db.tip().height,1);
  let active=0,max=0;
  const request=limitRpc(async()=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,3));active--;},3);
  await Promise.all(Array.from({length:20},()=>request()));assert.equal(max,3);
});

test("a shorter winning PoW branch can make a finalized reward pending before its unlock block is final",async()=>{
  const db=store(),node=rpcFixture([first,b1,b2,b3]);node.finalized=1;await node.sync(db);
  const server=createServer(db);
  try {
    const req={method:"GET",url:"/history/v1/blocks/"+b1.hash};
    assert.equal(JSON.parse(server.historyCache.read(db,req,route)).block.reward.matured,true);
    node.set([first,b1,fork2],1);await node.sync(db);
    const block=JSON.parse(server.historyCache.read(db,req,route)).block;
    assert.equal(block.status,"finalized");
    assert.equal(block.reward.matured,false);
    assert.equal(get(db,"accounts/"+alice).mining.pendingGrains,"250000000");
  } finally { server.close(); }
});
