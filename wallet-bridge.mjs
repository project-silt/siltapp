import {grains, formatGrains} from "./data.mjs";

export function tradeTicket({genesis, ticker, operation, quantity, limit}) {
  if (!/^0x[0-9a-f]{64}$/.test(genesis) || !/^[A-Z][A-Z0-9]{1,11}$/.test(ticker) || ticker === "SILT" ||
      !["buy", "sell", "bid", "ask"].includes(operation)) throw new Error("Invalid Silt trade.");
  const amount = grains(quantity), price = grains(limit);
  if (!amount || amount > 0xffffffffffffffffn || !price) throw new Error("Invalid size or limit price.");
  return {format:"silt-trade-ticket", version:1, genesis, ticker, operation,
    quantity:formatGrains(amount), limit:formatGrains(price)};
}

export async function reviewTrade(draft) {
  const ticket = tradeTicket(draft);
  const url = URL.createObjectURL(new Blob([JSON.stringify(ticket, null, 2) + "\n"], {type:"application/json"}));
  const a = document.createElement("a");
  a.href = url;
  a.download = "silt-" + ticket.ticker.toLowerCase() + "-" + ticket.operation + ".json";
  document.body.append(a);
  try { a.click(); }
  finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); }
  return {message:"Unsigned trade details saved.", downloaded:true};
}
