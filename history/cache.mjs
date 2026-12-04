// The HTTP service is synchronous over SQLite. Requests for the same view reuse
// its serialized response; browser traffic never results in additional node RPC.
class BoundedCache {
  constructor() { this.entries=new Map(); this.bytes=0; }
  put(key, entry) {
    const size=Buffer.byteLength(entry.json);
    if (size>256*1024) return;
    this.remove(key);
    while (this.entries.size>=128 || this.bytes+size>2*1024*1024) this.remove(this.entries.keys().next().value);
    this.entries.set(key,{...entry,size}); this.bytes+=size;
  }
  remove(key) {
    if (this.entries.has(key)) { this.bytes-=this.entries.get(key).size; this.entries.delete(key); }
  }
  get(key) { return this.entries.get(key); }
}

export class ResponseCache {
  constructor() {
    this.short=new BoundedCache(); this.final=new BoundedCache();
    this.hits=0; this.misses=0;
  }
  read(store,req,route) {
    const stamp=store.revision;
    const stale=Boolean(store.syncError) || Date.now()-store.lastChecked>30000;
    const key=req.url;
    const immutable=this.final.get(key);
    if (immutable) {
      this.hits++;
      // Immutable payload, fresh network status.
      return JSON.stringify(store.meta()).slice(0,-1)+","+immutable.json+"}";
    }
    const cached=this.short.get(key);
    if (cached && cached.stamp===stamp && cached.bestHeight===store.bestHeight && cached.stale===stale && cached.until>Date.now()) {
      this.hits++;
      return cached.json;
    }
    const object=route(store,req);
    this.misses++;
    const json=JSON.stringify(object);
    const stableBlock=object.block?.status==="finalized" && (!object.block.reward || object.finalizedHeight>=object.block.reward.unlockHeight);
    const stableTransaction=object.transaction?.status==="finalized";
    if ((stableBlock || stableTransaction) && /^\/history\/v1\/(?:blocks|transactions)\/0x[0-9a-f]{64}(?:\?block=0x[0-9a-f]{64})?$/.test(key)) {
      const name=stableBlock?"block":"transaction";
      this.final.put(key,{json:JSON.stringify(name)+":"+JSON.stringify(object[name])});
    } else {
      this.short.put(key,{json,stamp,bestHeight:store.bestHeight,stale,until:Date.now()+1000});
    }
    return json;
  }
}
