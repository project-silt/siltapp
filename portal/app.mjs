// siltapp v2 portal: shell, router and shared context. Pages live in ./pages and load on first use.
import {pickNetwork, mockWalletAllowed} from "./config.mjs";
import {createWallet, explain} from "./wallet.mjs";
import {h, clear, toastHost, short, amount} from "./ui.mjs";

const ROUTES = {markets: "markets", trade: "trade", stake: "stake", subnets: "subnets", portfolio: "portfolio", activity: "activity"};
const LOW_FEE = 50_000_000n; // 0.05 SILT

const $ = id => document.getElementById(id);
const pick = pickNetwork(location);

async function openSource() {
  if (pick.mode === "mock") {
    const {createMock} = await import("./data/mock.mjs");
    const source = createMock();
    if (mockWalletAllowed(pick)) {
      const {installMockWallet} = await import("./data/mock-wallet.mjs");
      if (!window.injectedWeb3?.["silt-wallet"]) installMockWallet(window, source);
    }
    return source;
  }
  if (pick.mode === "v2") {
    const {createV2} = await import("./data/v2.mjs");
    return createV2(pick.network);
  }
  return null;
}

const ctx = {
  pick, source: null, wallet: null, markets: [], pending: [],
  marketOf: netuid => ctx.markets.find(m => m.netuid === netuid) ?? null,
  go: hash => { location.hash = hash; },
  /** Transactions sent from this page, shown in Activity until the indexer has them. */
  recordPending({what}) {
    const row = {what, status: "awaiting-approval", at: Date.now(), txHash: null, block: null, fee: null, error: null};
    ctx.pending.unshift(row); ctx.pending.length = Math.min(ctx.pending.length, 50);
    return {update: s => { Object.assign(row, {status: s.status, txHash: s.txHash ?? row.txHash, block: s.blockNumber ?? row.block, fee: s.fee !== undefined ? BigInt(s.fee) : row.fee, error: s.error ?? null}); window.dispatchEvent(new Event("portal:pending")); }};
  },
};

// ---- Header -------------------------------------------------------------------------------------
function renderNetwork(head) {
  const el = $("network");
  const badge = ctx.source?.kind === "mock" ? h("span.chip.warn", {title: "Made-up markets for trying the portal. Nothing here is on chain."}, "Demo data") : null;
  clear(el, badge, h("span.dot", {class: head?.best ? "live" : ""}), (ctx.source?.label ?? "Silt v2") + (head?.best ? " · block " + head.best.toLocaleString("en-US") : ""),
    head?.finalized ? h("span.sub.small", " · final " + head.finalized.toLocaleString("en-US")) : null);
}

let account = null, menuOpen = false;
function renderWallet() {
  const w = ctx.wallet.state, el = $("wallet");
  if (w.status === "connected") {
    const a = w.accounts.find(x => x.address === w.address);
    clear(el, h("button.account", {type: "button", "aria-haspopup": "true", "aria-expanded": String(menuOpen), on: {click: () => { menuOpen = !menuOpen; renderWallet(); }}},
      h("span.dot.live"), h("span.mono", short(w.address)), account ? h("span.small.sub", amount(account.free, {dp: 2}) + " SILT") : null),
      menuOpen ? h("div.menu", {role: "menu"},
        w.accounts.map(x => h("button", {type: "button", role: "menuitemradio", "aria-checked": String(x.address === w.address), on: {click: () => { ctx.wallet.select(x.address); menuOpen = false; }}},
          h("b", x.name || "Account"), " ", h("span.chip", x.kind === "legacy" ? "v1 legacy" : "v2"), h("div.mono.small.sub", short(x.address)))),
        h("hr"),
        h("button", {type: "button", on: {click: () => { navigator.clipboard?.writeText(w.address); menuOpen = false; renderWallet(); }}}, "Copy address"),
        h("a", {href: "../#accounts/" + w.address, role: "menuitem"}, "View in Explorer"),
        h("button", {type: "button", on: {click: () => { ctx.wallet.disconnect(); menuOpen = false; }}}, "Disconnect")) : null);
  } else {
    clear(el, h("button.connect", {type: "button", disabled: w.status === "connecting" || !ctx.source, on: {click: openConnect}}, w.status === "connecting" ? "Connecting…" : "Connect Silt Wallet"));
  }
  renderBanners();
}

function renderBanners() {
  const w = ctx.wallet?.state, el = $("banners");
  const items = [];
  if (w?.status === "connected" && !ctx.wallet.networkMatches()) items.push(h("p.banner.warn", `Silt Wallet is on ${w.network?.name ?? "another network"}. Switch it to ${ctx.source?.label ?? "Silt v2"} in the wallet’s Network settings; nothing can be signed until they match.`));
  if (w?.status === "connected" && account && account.free < LOW_FEE) items.push(h("p.banner.warn", "Keep a little SILT for fees: fees are paid in SILT only, and this account has less than 0.05 SILT free."));
  clear(el, items);
}

function openConnect() {
  const dlg = $("connect");
  const w = ctx.wallet.state;
  clear(dlg.querySelector(".dialog-body"),
    h("h2", w.status === "missing" ? "Install Silt Wallet" : "Connect Silt Wallet"),
    w.status === "missing"
      ? [h("p", "Silt Wallet is a browser extension. It keeps your keys on your computer and signs Silt transactions."),
         h("p", h("a.inline", {href: "https://github.com/project-silt/wallet/releases", rel: "noopener", target: "_blank"}, "Signed download on GitHub ↗")),
         h("p.small.sub", "Just looking? Every page works without a wallet, and Portfolio can show any address read-only.")]
      : [h("p", "Silt Wallet will ask which accounts to share with this site. siltapp only sees addresses."),
         ctx.source?.kind === "mock" ? h("p.small.sub", "On this local demo a mock wallet answers instead of the real extension.") : null],
    h("p.notice", "siltapp is an interface to the on-chain order book; your wallet signs every order. siltapp never holds keys or funds."),
    w.error && w.status !== "missing" ? h("p.error", explain(w.error)) : null,
    h("div.row",
      h("button", {type: "button", on: {click: () => dlg.close()}}, "Close"),
      w.status === "missing" ? h("button.primary", {type: "button", on: {click: async () => { await ctx.wallet.connect(); if (ctx.wallet.state.status === "connected") dlg.close(); else openConnect(); }}}, "Try again")
        : h("button.primary", {type: "button", on: {click: async () => { await ctx.wallet.connect(); if (ctx.wallet.state.status === "connected") dlg.close(); else openConnect(); }}}, "Open Silt Wallet")));
  if (!dlg.open) dlg.showModal();
}
ctx.openConnect = openConnect;

// ---- Router -------------------------------------------------------------------------------------
let cleanup = null, routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  const [name = "markets", ...params] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const page = ROUTES[name] ?? "markets";
  for (const a of document.querySelectorAll("nav.main a")) a.toggleAttribute("aria-current", a.dataset.page === page);
  cleanup?.(); cleanup = null;
  const view = $("view");
  if (!ctx.source) return;
  try {
    const mod = await import(`./pages/${page}.mjs`);
    if (seq !== routeSeq) return;
    clear(view);
    view.dataset.page = page;
    cleanup = await mod.render(ctx, view, params.map(decodeURIComponent));
    document.title = (mod.title?.(params) ?? page[0].toUpperCase() + page.slice(1)) + " · siltapp";
  } catch (e) {
    console.error(e);
    clear(view, h("div.panel.error", "This page couldn’t load: " + (e.message ?? e)));
  }
  view.focus({preventScroll: true});
}

// ---- Start --------------------------------------------------------------------------------------
async function main() {
  toastHost($("toasts"));
  renderNetwork(null);
  if (pick.mode === "not-live") {
    clear($("view"), h("section.panel.not-live", h("h1", "The portal opens with Silt v2"),
      h("p", "Trading, staking and subnets move here at block 400,001, when Silt v2 takes over from mining. Until then, follow the countdown in the Explorer."),
      h("p", h("a.button.primary", {href: "../#explorer"}, "Open the Explorer"))));
    $("wallet").hidden = true;
    return;
  }
  try { ctx.source = await openSource(); }
  catch (e) { clear($("view"), h("div.panel.error", explain({message: e.message}) || "Can’t reach the Silt node.")); return; }
  ctx.wallet = createWallet({appName: "siltapp", genesis: () => ctx.source.genesis});
  ctx.source.onHead(renderNetwork);
  ctx.source.onMarkets(ms => { ctx.markets = ms; window.dispatchEvent(new Event("portal:markets")); });
  let unsubAccount = null, watching = null;
  ctx.wallet.onChange(w => {
    if (w.address !== watching) {
      unsubAccount?.(); account = null; watching = w.address;
      if (w.address) unsubAccount = ctx.source.onAccount(w.address, a => { account = a; ctx.account = a; renderWallet(); window.dispatchEvent(new Event("portal:account")); });
      ctx.account = null;
      window.dispatchEvent(new Event("portal:account"));
    }
    // Close the connect dialog once connected, however the connection finished (it is modal: left
    // open, nothing behind it takes input).
    if (w.status === "connected" && $("connect").open) $("connect").close();
    renderWallet();
    window.dispatchEvent(new Event("portal:wallet"));
  });
  ctx.wallet.resume();
  document.addEventListener("click", e => { if (menuOpen && !$("wallet").contains(e.target)) { menuOpen = false; renderWallet(); } });
  window.addEventListener("hashchange", route);
  route();
}

main();
