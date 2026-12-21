// Browser walk-through of the portal on mock data (mock chain + mock wallet): connect, swap both
// ways, advanced market buy, click-to-fill, cancel, stake / unstake, claim, register a
// subnet, stake alpha, activity, reject, phone layout. Types key by key to catch focus loss.
//
//   python3 serve.py &                       # http://127.0.0.1:8794/
//   npm i playwright-core   (in a scratch folder; no browser download needed)
//   HS=/path/to/chrome-headless-shell SHOTS=/tmp/shots node portal/e2e/flows.mjs
//
// E12 runs the same steps by hand against the testnet with the real Silt Wallet.
import {chromium} from "playwright-core";
import {MOCK_MAIN} from "../data/mock-accounts.mjs";
const S = (process.env.SHOTS ?? ".") + "/";
const browser = await chromium.launch({executablePath: process.env.HS});
const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
const errors = [];
page.on("pageerror", e => errors.push("pageerror: " + e.message));
page.on("console", m => { if (m.type() === "error" && !/frame-ancestors/.test(m.text())) errors.push("console: " + m.text()); });
const B = process.env.PORTAL ?? "http://127.0.0.1:8794/portal/";
const approve = async () => { await page.waitForSelector(".mock-wallet"); await page.click(".mock-wallet button.primary"); await page.waitForSelector(".mock-wallet", {state: "detached"}); };
const inBlock = () => page.waitForSelector(".toast:has-text('In block')", {timeout: 10000});
const clearToasts = () => page.evaluate(() => document.querySelectorAll(".toast").forEach(t => t.remove()));
const step = async (name, fn) => { try { await fn(); console.log("ok  ", name); } catch (e) { console.log("FAIL", name, e.message.split("\n")[0]); await page.screenshot({path: S + "fail-" + name.replace(/\W+/g, "-") + ".png"}); } };

await page.goto(B + "#markets");
await step("connect", async () => { await page.click("header button.connect"); await page.click("text=Open Silt Wallet"); await page.waitForSelector(".wallet .account"); });
await step("swap typing keeps focus across blocks", async () => {
  await page.goto(B + "#trade/2"); await page.waitForSelector("text=Enter an amount");
  await page.click('input[aria-label="You pay"]');
  await page.keyboard.type("12.5", {delay: 120});
  await page.waitForTimeout(3500); await page.keyboard.type("0", {delay: 50});
  const v = await page.inputValue('input[aria-label="You pay"]'); if (v !== "12.50") throw new Error("value " + v);
  await page.waitForSelector("button.wide.buy:has-text('Buy')");
});
await step("sell swap", async () => {
  await page.click('button[aria-label="Swap direction"]');
  await page.fill('input[aria-label="You pay"]', "100");
  await page.click("button.wide.sell"); await approve(); await inBlock();
  const res = await page.locator("p.result.ok").first().innerText({timeout: 15000});
  if (!/Sold .* for .* SILT/.test(res)) throw new Error("no in-place result: " + res);
  if (process.env.SHOT) await page.screenshot({path: process.env.SHOT + "swap-result.png", clip: {x: 0, y: 60, width: 760, height: 820}});
  await clearToasts();
});
await step("swap card folds: price limit and details hidden until asked", async () => {
  await page.goto(B + "#trade/7"); await page.waitForSelector("section.swap-card");
  if (await page.isVisible(".gear-pop") || await page.isVisible(".swap-card dl.quote")) throw new Error("swap card shows folded parts");
});
await step("advanced typing + market buy", async () => {
  await page.goto(B + "#trade/7/advanced"); await page.waitForSelector(".book tr.level");
  await page.click('input[aria-label="Amount"]'); await page.keyboard.type("5", {delay: 80});
  await page.waitForTimeout(3200); await page.keyboard.type("0", {delay: 80});
  if (await page.inputValue('input[aria-label="Amount"]') !== "50") throw new Error("focus lost");
  await page.click("button[role=tab]:text-is('Market')"); await page.click("button.wide.buy"); await approve(); await inBlock(); await clearToasts();
  await page.click("button[role=tab]:text-is('Depth')"); await page.waitForSelector(".depth svg");
  await page.screenshot({path: S + "adv-depth.png"});
});
await step("click level fills form, cancel an order", async () => {
  await page.click(".book tr.ask-row >> nth=-1");
  const p = await page.inputValue('input[aria-label="Price in SILT"]'); if (!p) throw new Error("no price");
  await page.click("section[style*=orders] td button:text-is('Cancel') >> nth=0"); await approve(); await inBlock(); await clearToasts();
});
await step("stake more and unstake", async () => {
  await page.goto(B + "#stake"); await page.waitForSelector("text=Validators");
  await page.click('input[aria-label="Amount of SILT"]'); await page.keyboard.type("1", {delay: 80}); await page.waitForTimeout(3200); await page.keyboard.type("0", {delay: 80});
  if (await page.inputValue('input[aria-label="Amount of SILT"]') !== "10") throw new Error("focus lost");
  await page.click("button.wide.primary:has-text('Stake 10')"); await approve(); await inBlock(); await clearToasts();
  await page.click(".tabs button:has-text('Unstake')"); await page.fill('input[aria-label="Amount of SILT"]', "5");
  await page.click("button.wide.primary:has-text('Unstake 5')"); await approve(); await inBlock(); await clearToasts();
});
await step("stake page has no auto-buy", async () => {
  if (await page.getByText(/auto-buy/i).count()) throw new Error("auto-buy is still shown");
  await page.screenshot({path: S + "stake.png", fullPage: true});
});
await step("claim reward", async () => { await page.click("button:has-text('Pay out now')"); await approve(); await inBlock(); await clearToasts(); });
await step("subnets: registration cost strip and per-subnet cost; subnet tabs", async () => {
  await page.goto(B + "#subnets"); await page.waitForSelector("text=Registering a subnet:"); await page.waitForSelector("th:has-text('Reg. cost')");
  if (!/falls to [0-9.,]+ SILT over the next/.test(await page.locator(".cost-box").innerText())) throw new Error("cost strip has no schedule");
  await page.goto(B + "#subnets/2"); await page.click("button[role=tab]:text-is('Miners & validators')");
  await page.waitForSelector("th:has-text('UID')"); await page.waitForSelector("th:has-text('Delegated')");
  const total = await page.locator("#view tbody tr, main tbody tr").count(); if (total < 12) throw new Error("neurons: " + total);
  await page.click("button[role=tab]:text-is('Miners 9')"); await page.waitForTimeout(200);
  if (await page.isVisible("th:has-text('Delegated')")) throw new Error("miners show validator columns");
  await page.click("button[role=tab]:text-is('Emission')"); await page.waitForSelector("text=History of changes"); await page.waitForSelector("text=Split changed");
  await page.click("button[role=tab]:text-is('Settings')"); await page.waitForSelector("text=Commit-reveal");
  await page.click("button[role=tab]:text-is('Holders')"); await page.waitForSelector("th:has-text('Holder')");
  if (process.env.SHOT) { await page.screenshot({path: process.env.SHOT + "subnet-holders.png"}); }
});
await step("explorer: network charts, staking calculator", async () => {
  await page.goto(B + "#explorer"); 
    await page.click("button[role=tab]:text-is('Network')"); await page.waitForSelector("text=Staking calculator");
  await page.waitForSelector("svg.netchart"); const n = await page.locator("svg.netchart").count(); if (n < 5) throw new Error("charts: " + n);
  await page.fill("input[aria-label='SILT to stake']", "2000"); await page.waitForSelector("text=Your yearly return");
  const before = await page.locator(".quote").last().innerText(); await page.click("button[role=tab]:text-is('3 years')");
  if (before === await page.locator(".quote").last().innerText()) throw new Error("calculator ignores the duration");
  if (process.env.SHOT) await page.screenshot({path: process.env.SHOT + "network.png", fullPage: true});
});
await step("register subnet", async () => {
  await page.goto(B + "#subnets/register"); await page.waitForSelector("button.wide.primary");
  const hk = 'input[aria-label="Subnet’s hotkey (Silt address)"]';
  if ((await page.inputValue(hk)) !== "") throw new Error("the hotkey field is not empty by default");
  await page.fill(hk, MOCK_MAIN); await page.waitForTimeout(600);
  if (!/Use a separate hotkey\. Your main account should never be the hotkey/.test(await page.locator("main").innerText())) throw new Error("the connected account was not refused");
  if (await page.locator("button.wide.primary:has-text('Burn')").count()) throw new Error("the register button is offered for the connected account");
  await page.fill(hk, "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"); await page.waitForSelector("button.wide.primary:has-text('Burn')");
  await page.click("button.wide.primary"); await approve(); await page.waitForURL(/#subnets\/9/, {timeout: 10000});
  await page.screenshot({path: S + "subnet-new.png"}); await clearToasts();
});
await step("address rules: tao_ blocked, silt_ typo, silt_ converted, unseen 5… hotkey accepted (no stop screen)", async () => {
  await page.goto(B + "#subnets/register"); await page.waitForSelector("button.wide.primary");
  const f = 'input[aria-label="Subnet’s hotkey (Silt address)"]', note = () => page.locator(".addr-note").innerText();
  await page.fill(f, "tao_AQEHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB2_GKIFP7N0l");
  if (!/Bittensor address/.test(await note())) throw new Error("tao_ not blocked: " + await note());
  await page.fill(f, "silt_AQEHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHB5Pe67H0woWt");
  if (!/another network/.test(await note())) throw new Error("classical silt_ not refused: " + await note());
  await page.fill(f, "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2A");
  if (!/has a typo/.test(await note())) throw new Error("typo not caught: " + await note());
  await page.fill(f, "silt_AgQHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHR47Q4qOeF2M");
  if (!/This is the Silt address 5CSfB/.test(await note())) throw new Error("silt_ not read: " + await note());
  await page.fill(f, "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"); await page.waitForTimeout(600);
  // A hotkey is new by nature (Lee, Dec 17): an address Silt hasn't seen is accepted with no stop screen.
  if (await page.isVisible("dialog.addr-stop")) throw new Error("the hotkey field showed a stop screen");
});
await step("portfolio + alpha stake", async () => {
  await page.goto(B + "#portfolio"); await page.waitForSelector("text=Balances");
  await page.click("section:has-text('Balances') button:has-text('Stake') >> nth=0");
  await page.fill('input[aria-label="Amount"]', "1"); await page.fill('input[aria-label="Validator’s Silt address"]', "5Hotkey");
  await page.click("section button.primary:has-text('Stake')"); await approve(); await inBlock(); await clearToasts();
  await page.screenshot({path: S + "portfolio.png", fullPage: true});
});
await step("activity", async () => {
  await page.goto(B + "#activity"); await page.waitForSelector("td:has-text('Register subnet')");
  await page.screenshot({path: S + "activity.png", fullPage: true});
});
await step("explorer: latest blocks, a transaction, search to a block and an account", async () => {
  await page.goto(B + "#explorer"); await page.waitForSelector("text=Latest blocks");
  await page.locator("section.panel").nth(1).locator("a.inline.mono").first().click();
  await page.waitForSelector("dt:has-text('Result')");
  await page.goto(B + "#explorer"); await page.fill("form.search.big input", "5"); await page.press("form.search.big input", "Enter");
  await page.waitForSelector("h1:has-text('Block #5')");
  await page.goto(B + "#explorer"); await page.fill("form.search.big input", "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"); await page.press("form.search.big input", "Enter");
  await page.waitForSelector("h1:has-text('Account')"); await page.waitForSelector("h2:has-text('History')");
  await page.screenshot({path: S + "explorer-account.png", fullPage: true});
});
await step("validators: list, a validator's page, nominate from it", async () => {
  await page.goto(B + "#validators"); await page.waitForSelector("tbody tr.clickable");
  await page.locator("tbody tr.clickable").first().click(); await page.waitForSelector("h2:has-text('Stakers')");
  await page.waitForSelector("h2:has-text('Reward points')");
  await page.click("a:has-text('Stake behind')"); await page.waitForSelector("tbody input[type=checkbox]:checked");
});
await step("subnet page: market, book, trades; search by ticker", async () => {
  await page.goto(B + "#subnets"); await page.locator("tbody tr.clickable").first().click();
  await page.waitForSelector("h2:has-text('Order book')"); await page.waitForSelector("h2:has-text('Recent trades')");
  await page.goto(B + "#explorer"); await page.fill("form.search.big input", "vec"); await page.press("form.search.big input", "Enter");
  await page.waitForSelector("h1:has-text('VEC')");
});
await step("reject shows not sent", async () => {
  await page.goto(B + "#stake"); await page.waitForSelector("text=Stop backing");
  await page.click("text=Stop backing"); await page.waitForSelector(".mock-wallet"); await page.click(".mock-wallet button:has-text('Reject')");
  await page.waitForSelector(".toast:has-text('Not sent')");
});
await step("phone layout", async () => {
  await page.setViewportSize({width: 390, height: 844}); await page.goto(B + "#trade/1"); await page.waitForTimeout(1200);
  await page.screenshot({path: S + "phone-swap.png"});
  const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth ? null
    : [...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map(e => e.tagName + "." + e.className + ":" + Math.round(e.getBoundingClientRect().right)).join(", "));
  if (wide) throw new Error("page wider than the phone: " + wide);
  await page.click("nav.main .more"); await page.click("#moresheet a[data-page=validators]");
  await page.waitForSelector("h1:has-text('Validators')");
  if (!(await page.isHidden("#moresheet"))) throw new Error("More sheet stayed open");
  await page.goto(B + "#markets"); await page.waitForSelector("table.cards td.ph-title");
  if (await page.isVisible("table.cards thead")) throw new Error("phone table still has a header row");
});
console.log("errors:", errors.length ? errors.join("\n") : "none");
await browser.close();
