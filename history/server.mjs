import {createServer as createHttpServer} from "node:http";
import {pathToFileURL} from "node:url";
import {setTimeout as delay} from "node:timers/promises";
import {rpc} from "../vendor/wallet-network.mjs";
import {Store, HttpError} from "./store.mjs";
import {limitRpc,syncStep} from "./sync.mjs";
import {ResponseCache} from "./cache.mjs";

const PREFIX = "/history/v1/";
const MAINNET = "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b";

export function route(store, req) {
  if (req.method !== "GET") throw new HttpError(405,"This history endpoint accepts GET requests.");
  if (!req.url?.startsWith(PREFIX)) throw new HttpError(404,"Unknown history endpoint.");
  if (req.url.length > 1024) throw new HttpError(414,"Request URL is too long.");
  const url = new URL(req.url, "http://history.local");
  const path = url.pathname.slice(PREFIX.length);
  const query = url.searchParams;
  if (path === "status") return store.status();
  if (path === "search") {
    const q = query.get("q")?.trim();
    if (!q || q.length > 100) throw new HttpError(400,"Enter a block height, hash, transaction ID or receiving address.");
    return store.search(q);
  }
  if (path === "overview") {
    const blocks=query.get("blocks") ?? "1200";
    if (!/^[1-9]\d{0,3}$/.test(blocks) || Number(blocks)>2400) throw new HttpError(400,"Use a window between 1 and 2400 blocks.");
    return store.overview(Number(blocks));
  }
  const parts=path.split("/");
  if (parts.length !== 2 || !parts[1]) throw new HttpError(404,"Unknown history endpoint.");
  const [resource,id] = parts;
  if (resource === "blocks") return store.block(id);
  if (resource === "transactions") return store.transaction(id,query.get("block"));
  if (resource === "accounts") {
    const limit=query.get("limit") ?? "25";
    const kind=query.get("kind") ?? "all";
    if (!/^([1-9]|[1-4][0-9]|50)$/.test(limit)) throw new HttpError(400,"Use a page size between 1 and 50.");
    if (!["all","mining","transaction"].includes(kind)) throw new HttpError(400,"Unknown activity filter.");
    return store.account(id,Number(limit),query.get("cursor"),kind);
  }
  throw new HttpError(404,"Unknown history endpoint.");
}

export function createServer(store) {
  const cache = new ResponseCache();
  const server = createHttpServer({maxHeaderSize:8192},(req,res)=>{
    res.setHeader("Content-Type","application/json; charset=utf-8");
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Vary","Origin");
    if (req.headers.origin==="https://siltapp.io") res.setHeader("Access-Control-Allow-Origin",req.headers.origin);
    try {
      if(req.method!=="GET") throw new HttpError(405,"This history endpoint accepts GET requests.");
      res.end(cache.read(store,req,route));
    }
    catch (error) {
      res.statusCode = error instanceof HttpError ? error.status : 500;
      if (res.statusCode===405) res.setHeader("Allow","GET");
      if (res.statusCode===500) console.error("History query failed:",error.message);
      res.end(JSON.stringify({error:res.statusCode===500?"History query could not be completed.":error.message}));
    }
  });
  server.historyCache=cache;
  server.maxConnections=64;
  server.maxRequestsPerSocket=128;
  server.headersTimeout=8000;
  server.requestTimeout=10000;
  server.keepAliveTimeout=3000;
  server.setTimeout(15000, socket=>socket.destroy());
  return server;
}

async function main() {
  const {decodeBlock} = await import("./decode.mjs");
  const db=process.env.SILT_HISTORY_DB ?? "/data/history.sqlite";
  const endpoint=process.env.SILT_HISTORY_RPC ?? "http://127.0.0.1:9944";
  const host=process.env.SILT_HISTORY_HOST ?? "127.0.0.1";
  const port=Number(process.env.SILT_HISTORY_PORT ?? "8796");
  const store=new Store(db,process.env.SILT_HISTORY_GENESIS ?? MAINNET);
  const call=limitRpc((method,...args)=>rpc(endpoint,method,...args));
  const server=createServer(store);
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,host,resolve);});
  const stop=new AbortController();
  const shutdown=()=>{stop.abort(); server.close();};
  process.once("SIGTERM",shutdown);process.once("SIGINT",shutdown);
  let waitMs=0;
  while (!stop.signal.aborted) {
    try {
      const result=await syncStep(store,call,decodeBlock);
      waitMs=result.caughtUp?1500:35;
    } catch (error) {
      if (store.syncError!==error.message) console.error("History sync paused:",error.message);
      store.syncError=error.message; waitMs=Math.max(1000,Math.min(15000,waitMs*2));
    }
    await delay(waitMs,undefined,{signal:stop.signal}).catch(()=>{});
  }
  server.closeAllConnections();
  store.close();
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(error=>{console.error("Cannot start history service:",error.message);process.exitCode=1;});
}
