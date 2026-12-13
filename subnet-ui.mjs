import {formatGrains, midPrice, availableToTrade} from "./data.mjs";
import {receivingAddress} from "./vendor/address.mjs";

const HASH = /^0x[0-9a-f]{64}$/i;
const SYMBOL = /^[A-Z][A-Z0-9]{1,11}$/;
const EVIDENCE_FILE = "evidence/stocktensor.json";

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function link(text, href) {
  const e = el("a", text, "history-link");
  e.href = href;
  return e;
}
function details(label, ...children) {
  const e = el("details", null, "subnet-details");
  const body = el("div", null, "disclosure-body");
  body.append(...children);
  e.append(el("summary", label), body);
  return e;
}
function facts(items, cls = "subnet-facts") {
  const d = el("dl", null, cls);
  for (const [label, value] of items) {
    if (value == null) continue;
    const dd = el("dd");
    dd.append(value);
    const part = el("div");
    part.append(el("dt", label), dd);
    d.append(part);
  }
  return d;
}
function panel(title, copy) {
  const p = el("section", null, "panel subnet-panel");
  p.append(el("h2", title));
  if (copy) p.append(el("p", copy));
  return p;
}
function table(headings, rows) {
  const wrap = el("div", null, "subnet-table");
  const t = el("table"), head = t.createTHead().insertRow();
  for (const heading of headings) {
    const th = el("th", heading); th.scope = "col"; head.append(th);
  }
  const body = t.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const val of row) tr.insertCell().append(val ?? "—");
  }
  wrap.append(t);
  return wrap;
}
function quantity(value, unit) {
  if (typeof value === "number" && !Number.isSafeInteger(value)) throw new Error("Record contains an inexact grain amount.");
  const n = BigInt(value);
  return (n < 0n ? "−" : "") + formatGrains(n < 0n ? -n : n) + " " + unit;
}
function acct(value, live) {
  if (!value) return "—";
  const address = HASH.test(value) ? receivingAddress(value) : value;
  if (!live) return el("code", address, "subnet-address");
  const a = link(address.slice(0,9) + "…" + address.slice(-7), "#accounts/" + address);
  a.title = address;
  return a;
}
function height(value) { return "#" + Number(value).toLocaleString("en-US"); }
function block(value, hash, live) {
  return live && HASH.test(hash) ? link(height(value), "#explorer/" + hash) : height(value);
}
function hero(title, label, metrics) {
  const h = el("header", null, "subnet-hero");
  h.append(el("span",label,"subnet-label"), el("h2",title), facts(metrics,"subnet-hero-metrics"));
  return h;
}
function parseGrains(n) {
  if (!(typeof n === "number" && Number.isSafeInteger(n) && n >= 0) &&
      !(typeof n === "string" && /^(0|[1-9][0-9]*)$/.test(n))) throw new Error("Missing or invalid recorded grain amount.");
  return BigInt(n);
}

export function recordedRewards(rec) {
  const p = rec.payout, positions = p.positions;
  const rows = ["miner", "validator", "staker"].map(role => {
    const s = positions[role];
    const change = parseGrains(s.after) - parseGrains(s.before);
    if (change < 0n || change !== parseGrains(p.positionDeltas[role])) throw new Error("The recorded position changes do not reconcile.");
    return {role, before:s.before, after:s.after, change};
  });
  const owner = p.ownerBalance;
  const award = parseGrains(p.ownerAward);
  if (!owner) throw new Error("The recording omits the owner's balance comparison.");
  if (parseGrains(owner.after) - parseGrains(owner.before) !== award) throw new Error("Owner balance disagrees with its award.");
  rows.push({role:"owner", before:owner.before, after:owner.after, change:award});
  const gross=parseGrains(p.grossValidatorDividend);
  if (rows[0].change !== parseGrains(p.minerAward) || parseGrains(p.minerAward)+gross+award !== parseGrains(p.issued)) throw new Error("The recorded epoch allocations do not reconcile to issued alpha.");
  const difference=gross - rows[1].change - rows[2].change;
  if(difference < -2n || difference > 2n) throw new Error("The recorded validator positions disagree with their dividend.");
  return rows;
}
function recordWork(rec) {
  const jobs = rec.upstream.bundle.tasks;
  const p = panel("Work and grading", "The miner submitted price forecasts to Stocktensor. Its validator scored them against a recorded price feed and signed the results off-chain.");
  const rows = jobs.map(task => {
    const submission = task.responses.find(r => r.miner === rec.upstream.miner_hotkey);
    const f = submission?.forecast;
    return [task.asset,task.horizon,f?.point,task.realised?.answer,task.scores?.[rec.upstream.miner_hotkey]];
  });
  p.append(table(["Asset", "Horizon", "Miner forecast", "Reference result", "Score"],rows));
  const statement = rec.gradeBinding.statement;
  p.append(facts([
    ["Signed weight",statement.weights.map(([uid, weight]) => String(weight) + " → miner UID " + uid).join(", ")],
    ["On-chain weight",rec.gradeRow?.map(([uid,weight]) => String(weight)+" → UID "+uid).join(", ")],
    ["Grade included",height(rec.receipts.grade.height)]
  ]));
  p.append(details("Grade receipt and signed work",facts([
    ["Miner on Silt",acct(rec.roles.miner.hotkey,false)],["Validator on Silt",acct(rec.roles.validator.hotkey,false)],
    ["Stocktensor commitment",statement.upstreamCommitment],["Silt transaction ID",rec.receipts.grade.tx_id],
    ["Block hash",rec.receipts.grade.block],["Signed task IDs",jobs.map(t=>t.task_id).join(" · ")]
  ])));
  return p;
}
function recordPayout(rec,rows) {
  const p = panel("Subnet token payouts", "These amounts compare positions immediately before and after settlement. The validator and its staker share the validator dividend.");
  const s = rec.ticker, payout = rec.payout;
  p.append(facts([["Settlement block",height(payout.height)],["Subnet tokens issued",quantity(payout.issued,s)],
    ["Validator dividend before sharing",quantity(payout.grossValidatorDividend,s)]]));
  const roles = {miner:"Miner",validator:"Validator",staker:"Staker",owner:"Owner"};
  const labels = {miner:"Miner stake",validator:"Validator stake",staker:"Delegated stake",owner:"Free balance"};
  p.append(table(["Recipient","Credited to","Change"],rows.map(r=>[roles[r.role],labels[r.role],quantity(r.change,s)])));
  const gain=rows.reduce((sum,r)=>sum+r.change,0n);
  if(gain !== parseGrains(payout.issued)) {
    const remaining=parseGrains(payout.issued)-gain;
    p.append(facts([["Issued minus claimable balance changes",quantity(remaining,s)]]),
      el("p","Staked shares use whole grains when valuing each position. The before-and-after balances below show the resulting difference."));
  }
  const verify = el("div");
  verify.append(table(["Position","Before","After"],rows.map(r=>[roles[r.role],r.before == null ? "—" : quantity(r.before,s),r.after == null ? "—" : quantity(r.after,s)])));
  const c = payout.validatorCommission;
  if(c) verify.append(facts([["Validator commission rate",(100*c.take/c.denominator).toLocaleString("en-US",{maximumFractionDigits:4})+"% ("+c.take+"/"+c.denominator+")"],["Commission included in validator earnings",quantity(c.amountGrains,s)]]));
  verify.append(facts([["Parent block hash",payout.parent],["Settlement block hash",payout.hash],
    ["Staker",acct(rec.staker,false)],["Owner",acct(rec.owner,false)]]));
  p.append(details("Verify balances and settlement",verify));
  return p;
}
function recordedRedemption(rec) {
  const s=rec.ticker, r=rec.payout.redemption, e=rec.receipts.redeem_backer;
  const empty=r.book.before.bids === 0 && r.book.before.asks === 0 && r.book.after.bids === 0 && r.book.after.asks === 0;
  const p=panel("Staker withdrawal", empty ? "The staker unstaked subnet tokens to its free balance while the order book had zero bids and zero asks." : "The staker unstaked subnet tokens to its free balance.");
  p.append(facts([["Unstaked at "+height(e.height),quantity(rec.payout.backerWithdrawal,s)],["Remaining stake",quantity(r.remaining,s)],["Free balance after",quantity(r.liquidAfter,s)]]));
  p.append(details("Withdrawal receipt",facts([["Free balance before",quantity(r.liquidBefore,s)],["Position before",quantity(r.priorStake,s)],
    ["Transaction ID",e.tx_id],["Block hash",e.block]])));
  return p;
}

function stockWalkthrough(rec) {
  const guide = panel("Follow the recording");
  guide.classList.add("stock-walkthrough");
  const steps = el("fieldset", null, "stock-steps");
  steps.append(el("legend", "Recording step", "sr-only"));
  const content = el("div", null, "stock-step-content");
  const titles = ["Forecast", "Grade", "Payout"];
  const inputs = titles.map((title, i) => {
    const label = el("label");
    const input = el("input");
    input.type = "radio";
    input.name = "stock-recording-step";
    input.checked = i === 0;
    input.addEventListener("change", () => showStep(i));
    label.append(input, el("span", String(i+1), "stock-step-number"), title);
    steps.append(label);
    return input;
  });
  const periods = {"1h":"1 hour", "1d":"1 day", "1w":"1 week"};
  const tasks = rec.upstream.bundle.tasks;
  const horizon = el("select");
  horizon.id = "stock-forecast-horizon";
  for (const key of Object.keys(periods)) {
    const task = tasks.find(t => t.horizon === key);
    if (!task) continue;
    const option = el("option", periods[key]);
    option.value = key;
    horizon.append(option);
  }
  const horizonLabel = el("label", "Forecast horizon", "stock-horizon");
  horizonLabel.htmlFor = horizon.id;
  horizonLabel.append(horizon);
  const metrics = el("div");
  function showForecast(graded) {
    const task = tasks.find(t => t.horizon === horizon.value);
    const price = task.responses.find(r => r.miner === rec.upstream.miner_hotkey).forecast.point;
    const values = graded ? [
      ["Miner’s forecast", "$"+price], ["Test feed after "+periods[task.horizon], "$"+task.realised.answer],
      ["Validator’s score", task.scores[rec.upstream.miner_hotkey]]
    ] : [["Price at submission", "$"+task.reference.answer], ["Miner’s forecast", "$"+price]];
    metrics.replaceChildren(facts(values));
  }
  horizon.addEventListener("change", () => showForecast(inputs[1].checked));
  function showStep(i) {
    content.replaceChildren();
    if (i === 2) {
      const payout = rec.payout, unit = rec.ticker;
      content.append(el("h3", "Who earned the subnet tokens?"),
        el("p", "At block "+height(payout.height)+", Silt issued "+quantity(payout.issued,unit)+" for the scoring period. The validator shared its dividend with the staker who backed it."),
        facts([["Miner’s stake",quantity(payout.minerAward,unit)],["Validator and staker",quantity(payout.grossValidatorDividend,unit)],["Owner’s free balance",quantity(payout.ownerAward,unit)]]));
      return;
    }
    const graded = i === 1;
    content.append(el("h3", graded ? "How did the validator grade it?" : "What did the miner predict?"),
      el("p", graded ? "The validator compared each forecast with the later test-feed price and scored it off-chain. It gave this test’s only miner the full weight in Silt block "+height(rec.receipts.grade.height)+"."
        : "The miner signed price forecasts for NVIDIA (NVDA). Choose a horizon to see the starting price and the miner’s prediction for that time."),
      horizonLabel, metrics);
    showForecast(graded);
    const next = el("button", graded ? "See the payout →" : "See the grade →", "stock-next");
    next.type = "button";
    next.addEventListener("click", () => { inputs[i+1].click(); inputs[i+1].focus({preventScroll:true}); });
    content.append(next);
  }
  guide.append(steps,content);
  showStep(0);
  return guide;
}

function recordedPage(rec, netuid, offline) {
  if (!HASH.test(rec.genesis) || !SYMBOL.test(rec.ticker) || !Array.isArray(rec.upstream?.bundle?.tasks)) throw new Error("Invalid Stocktensor rehearsal record.");
  if (rec.quietSubnet && "SN"+rec.quietSubnet.netuid===netuid) return quietPage(rec);
  if ("SN"+rec.netuid!==netuid) return absent("This subnet does not appear in the recorded work cycle.");
  const rows = recordedRewards(rec);
  const f = document.createDocumentFragment();
  const header = el("header", null, "subnet-hero stock-intro");
  header.append(el("span","Recorded localnet · "+netuid+" · "+rec.ticker,"subnet-label"), el("h2","Stocktensor"),
    el("p","Stocktensor miners forecast stock prices. In this local test, a validator grades NVIDIA forecasts using a simulated price feed, then Silt pays out STOCK, the subnet’s test token."));
  f.append(header, stockWalkthrough(rec));
  const p = panel("Registration and evidence");
  const config=rec.policy;
  if(config) p.append(facts([["Grading",config.mode],["Epoch length",config.tempo+" blocks"],
    ["Reward split",[config.minerBps/100+"% miners",config.validatorBps/100+"% validators",config.ownerBps/100+"% owner"].join(" · ")]]));
  p.append(facts([["Registered",height(rec.receipts.register.height)],["SILT burned",quantity(rec.registrationBurnGrains,"SILT")],
    ["Registration transaction",rec.receipts.register.tx_id],["Localnet genesis",rec.genesis]]));
  if (!offline) p.append(link("Open the complete localnet record (JSON)",EVIDENCE_FILE));
  else {
    const a = link("Save the embedded localnet record (JSON)","data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(rec)));
    a.download="stocktensor.json"; p.append(a);
  }
  if (rec.preGrade) p.append(details("Before the first grade",facts([["Confirmed block",height(rec.preGrade.height)],
    ["Registered participants",String(rec.preGrade.memberCount)],["Published weight rows",String(rec.preGrade.gradedRows)],["Funded orders",rec.preGrade.bids+" bids · "+rec.preGrade.asks+" asks"],["Block hash",rec.preGrade.hash]])));
  if(rec.quietSubnet) p.append(el("p","Also in this rehearsal"),link("SN"+rec.quietSubnet.netuid+" · "+rec.quietSubnet.ticker+" (inactive subnet)","#subnets/recorded/SN"+rec.quietSubnet.netuid));
  const record = details("Inspect the full recording and receipts", recordWork(rec), recordPayout(rec,rows), recordedRedemption(rec), p);
  record.className = "panel stock-full-record";
  f.append(record);
  return f;
}
function quietPage(rec) {
  const q=rec.quietSubnet;
  const f=document.createDocumentFragment();
  f.append(hero(q.ticker,"SN"+q.netuid+" · Recorded localnet", [["Members",String(q.memberCount)],["Published weight rows",String(q.gradedRows)],["Funded orders",q.bids+" bids · "+q.asks+" asks"]]));
  const p=panel("Work and grading","This subnet was registered and observed before any miner or validator joined. There are no work submissions or validator scores in this recording.");
  const r=panel("Subnet token rewards","There are no participant payouts recorded for this subnet in the rehearsal.");
  const m=panel("Subnet token market","There are no funded bids or asks at the recorded block.");
  const evidence=panel("Registration and evidence");
  evidence.append(facts([["Registration",height(q.registration.height)],["Grading",q.policy.mode],["Observed at",height(q.height)],
    ["Observed block hash",q.hash],["Registration transaction",q.registration.tx_id],["Localnet genesis",rec.genesis]]),
    link("View the Stocktensor recording","#subnets/recorded/SN"+rec.netuid));
  f.append(p,r,m,evidence);
  return f;
}
function absent(text) { return panel("Subnet unavailable",text); }
function marketPanel(m, live) {
  const p=panel("Subnet token market");
  if (!m.bids.length && !m.asks.length) p.append(el("p","The order book is empty. There are no funded bids or asks at this block."));
  const price = midPrice(m);
  p.append(facts([["Pair",m.symbol+" / SILT"],["Price",price === null ? "—" : price+" SILT"],["Buyers want",availableToTrade(m,"sell")],["Sellers offer",availableToTrade(m,"buy")],["Lot size",quantity(m.lotGrains,m.symbol)]]));
  if (live) p.append(link("Open market ↗","#trade/"+m.symbol));
  return p;
}

function positionForm(s, view, readPosition) {
  const container=el("div");
  const form=el("form",null,"position-form");
  const inputs=["Staker address","Validator operator address"].map(label => {
    const field=el("label",label);
    const input=el("input");
    input.required=true;input.autocomplete="off";input.maxLength=72;input.spellcheck=false;
    field.append(input);form.append(field);return input;
  });
  const button=el("button","Look up position","compact");button.type="submit";form.append(button);
  const result=el("div");result.setAttribute("role","status");
  form.addEventListener("submit",async event=>{
    event.preventDefault();button.disabled=true;result.replaceChildren(el("p","Reading this position at "+height(s.height)+"…"));
    try {
      const value=await readPosition(s.symbol,inputs[0].value.trim(),inputs[1].value.trim(),view);
      if (!value || value.hash!==s.hash) throw new Error("The position could not be verified at this block.");
      const w=value.window;
      result.replaceChildren(facts([["Stake",quantity(value.stakeGrains,s.symbol)],["Position earnings",quantity(value.earnedGrains,s.symbol)],
        ["Deposited",quantity(value.depositedGrains,s.symbol)],["Withdrawn",quantity(value.withdrawnGrains,s.symbol)],
        ["Commission earned",value.commissionEarnedGrains == null ? null : quantity(value.commissionEarnedGrains,s.symbol)],
        ["Position earnings change at settlement",w?.stakeEarnedChangeGrains==null?null:quantity(w.stakeEarnedChangeGrains,s.symbol)],
        ["Redeemable stake before settlement",w?.stakeBeforeGrains==null?null:quantity(w.stakeBeforeGrains,s.symbol)],
        ["Redeemable stake after settlement",w?.stakeAfterGrains==null?null:quantity(w.stakeAfterGrains,s.symbol)],
        ["Change in redeemable stake",w?.claimChangeGrains==null?null:quantity(w.claimChangeGrains,s.symbol)],
        ["Commission change at settlement",w?.commissionChangeGrains==null?null:quantity(w.commissionChangeGrains,s.symbol)],
        ["Settlement",w ? block(w.height,w.hash,true) : null]]));
      if (value.windowUnavailable) result.append(el("p","The observer could not verify a change across the settlement block."));
    } catch(err) {result.replaceChildren(el("p",err.message));}
    finally {button.disabled=false;}
  });
  container.append(form,result);
  return details("Look up a staker’s position",container);
}
function livePage(s, view, readPosition) {
  if (!s || s.hash !== view.hash || s.genesis !== view.genesis || !SYMBOL.test(s.symbol)) throw new Error("Could not verify the subnet at the selected block.");
  const f=document.createDocumentFragment(), sn="SN"+s.netuid, unit=s.symbol;
  f.append(hero(unit,sn+"", [["Grading",String(s.mode)],["Subnet tokens in circulation",quantity(s.circulatingGrains,unit)],["Read at block",block(s.height,s.hash,true)]]));
  const work=panel("Work and grading");
  if (s.work.length) work.append(table(["Work","Worker","Submission","Settled at"],s.work.map(e=>[e.label,acct(e.worker,true),e.submission,e.block==null ? "—" : link(height(e.block),"#explorer/"+e.block)])));
  else work.append(el("p","No work records are available in this chain view. Subnets may deliver submissions privately or through their own services."));
  if (s.grades.length) work.append(table(["Validator","Target","Grade","Submitted at"],s.grades.map(e=>[acct(e.validator,true),e.miner ? acct(e.miner,true) : e.label, e.mechanism==null ? e.label : String(e.weight)+" · mechanism "+e.mechanism, e.block==null?"—":link(height(e.block),"#explorer/"+e.block)])));
  else work.append(el("p","No published grades in this view."));
  f.append(work);
  const rewards=panel("Subnet token rewards",s.epochThrough==null ? "A settled daily reward round has not been reported in this view." : "Latest recorded daily reward round through "+height(s.epochThrough)+".");
  if (s.settlement) rewards.append(facts([["Settled at",block(s.settlement.height,s.settlement.hash,true)]]));
  if (s.rewards.length) rewards.append(table(["Role","Account","Amount","Basis"],s.rewards.map(r=>[r.role,acct(r.account,true),quantity(r.amountGrains,unit),r.basis])));
  rewards.append(positionForm(s,view,readPosition));
  f.append(rewards);
  const policy=panel("Subnet policy");
  const percent = bps=> (bps / 100)+"%";
  policy.append(facts([["Registered at",height(s.born)],["Owner",acct(s.owner,true)],["Policy",s.fixed?"Fixed":"Upgradeable"],
    ["Reward split", [percent(s.splitBps.miner)+" miners",percent(s.splitBps.validator)+" validators",percent(s.splitBps.owner)+" owner"].join(" · ")],
    ["Issued",quantity(s.issuedGrains,unit)],["Burned",quantity(s.burnedGrains,unit)],["Registration burn",s.registrationBurnGrains==null?null:quantity(s.registrationBurnGrains,"SILT")]]));
  if(s.coverage?.length) policy.append(details("Chain data coverage",el("p",s.coverage.join(" "))));
  f.append(policy);
  if (s.market) f.append(marketPanel(s.market,true));
  return f;
}
async function loadEvidence() {
  const embedded=document.getElementById("embedded-subnet-evidence");
  if(embedded) return JSON.parse(embedded.textContent);
  const r=await fetch(new URL(EVIDENCE_FILE,document.baseURI),{credentials:"same-origin"});
  if(!r.ok) throw new Error("The recorded subnet evidence could not be loaded.");
  return r.json();
}
export function createSubnetView({readSubnet,readPosition}) {
  const content=document.getElementById("subnet-content");
  let last="", generation=0, cached;
  return async function show({value,recorded=false,byTicker=false,source,view}) {
    const key=JSON.stringify([recorded,value,byTicker,source,recorded ? "" : view?.hash]);
    if(key===last) return;
    last=key;
    const id=++generation;
    content.replaceChildren();
    if(!value) return;
    let retry;
    try {
      if (!/^SN[1-9][0-9]{0,19}$/.test(value) && !SYMBOL.test(value)) throw new Error("Enter a subnet name, number or ticker.");
      let body;
      if (recorded) {
        content.append(el("p","Loading the recorded work cycle…","index-note"));
        cached ??= loadEvidence().catch(e=>{cached=null;throw e;});
        body=recordedPage(await cached,value,Boolean(document.getElementById("embedded-subnet-evidence")));
      } else if (!view) {
        body=el("p","Waiting for a network snapshot…","index-note");
      } else if (source==="live") {
        if (view.phase==="pow") body=absent("Subnet registration isn’t live yet.");
        else {
          content.append(el("p","Reading subnet state at "+height(view.height)+"…","index-note"));
          const s=await readSubnet(value,view,byTicker);
          if (id!==generation) return;
          if (s && (byTicker || !/^SN[0-9]+$/.test(value))) history.replaceState(null,"","#subnets/SN"+s.netuid);
          body=s ? livePage(s,view,readPosition) : absent("This subnet is unregistered at "+height(view.height)+".");
        }
      } else {
        const idLookup=!byTicker && /^SN[1-9][0-9]*$/.test(value);
        const m=(idLookup && view.markets.find(m=>m.netuid!=null && "SN"+m.netuid===value))
          || view.markets.find(m=>m.symbol===value);
        if(m) {body=panel(m.symbol,"This market snapshot contains funded orders only.");body.append(marketPanel(m,true));}
        else body=absent("This subnet does not appear in the selected market snapshot.");
      }
      if(id===generation) content.replaceChildren(body);
    } catch(e) {
      if(id!==generation) return;
      retry=el("button","Try again","compact");retry.type="button";
      retry.addEventListener("click",()=>{last="";void show({value,recorded,byTicker,source,view});});
      const p=panel("Subnet data unavailable",e.message);p.append(retry);content.replaceChildren(p);
    }
  };
}
