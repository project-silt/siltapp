// A WebSocket JSON-RPC client with reconnect and resubscribe (shared by the portal and Silt Console).
export class Rpc {
  constructor(url, {WebSocketImpl = globalThis.WebSocket, onState = () => {}} = {}) {
    this.url = url; this.WS = WebSocketImpl; this.onState = onState;
    this.id = 1; this.pending = new Map(); this.subs = new Map(); this.closed = false; this.backoff = 500;
    this.ready = this.open();
  }
  open() {
    return new Promise((resolve, reject) => {
      const ws = new this.WS(this.url);
      this.ws = ws;
      ws.onopen = () => { this.backoff = 500; this.onState("open"); resolve(); this.resubscribe(); };
      ws.onerror = () => reject(new Error("Can't reach the Silt node at " + this.url));
      ws.onclose = () => {
        for (const p of this.pending.values()) p.reject(new Error("Connection to the Silt node closed."));
        this.pending.clear();
        if (this.closed) return;
        this.onState("reconnecting");
        setTimeout(() => { this.ready = this.open().catch(() => {}); }, this.backoff);
        this.backoff = Math.min(this.backoff * 2, 15000);
      };
      ws.onmessage = e => this.message(JSON.parse(typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data)));
    });
  }
  message(m) {
    if (m.id !== undefined && this.pending.has(m.id)) {
      const p = this.pending.get(m.id); this.pending.delete(m.id);
      m.error ? p.reject(new Error(m.error.message ?? "Node error")) : p.resolve(m.result);
    } else if (m.params?.subscription !== undefined) {
      const s = [...this.subs.values()].find(x => x.serverId === m.params.subscription);
      if (s) s.cb(m.params.result);
      else {
        // A notification can arrive in the same packet as the reply that names it: keep it.
        const early = this.early ??= new Map();
        if (!early.has(m.params.subscription)) early.set(m.params.subscription, []);
        early.get(m.params.subscription).push(m.params.result);
        if (early.size > 64) early.delete(early.keys().next().value);
      }
    }
  }
  async call(method, params = []) {
    await this.ready;
    if (this.ws.readyState !== 1) await this.ready;
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {resolve, reject});
      this.ws.send(JSON.stringify({jsonrpc: "2.0", id, method, params}));
    });
  }
  /** Subscribe; survives reconnects. Returns an unsubscribe function. */
  subscribe(method, params, unsubMethod, cb) {
    const key = this.id++;
    const s = {method, params, unsubMethod, cb, serverId: null};
    this.subs.set(key, s);
    this.call(method, params).then(id => this.attach(s, id)).catch(() => {});
    return () => { this.subs.delete(key); if (s.serverId !== null) this.call(unsubMethod, [s.serverId]).catch(() => {}); };
  }
  resubscribe() {
    for (const s of this.subs.values()) { s.serverId = null; this.call(s.method, s.params).then(id => this.attach(s, id)).catch(() => {}); }
  }
  attach(s, id) {
    s.serverId = id;
    const early = this.early?.get(id);
    if (early) { this.early.delete(id); for (const r of early) s.cb(r); }
  }
  close() { this.closed = true; this.ws?.close(); }
}
