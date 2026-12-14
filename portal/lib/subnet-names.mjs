// Subnet tickers and names are chosen by their owners, so they are cleaned before anyone sees them.
// The same rules as Silt Wallet's (W7: TK-1 to TK-4, and TK-5 closed here), ported from the wallet's
// apps/extension/src/ui/silt/chain/reads.ts (commit f985dbb; TK-6 from 3149fce). Keep the two in step.

/** Coins people know by their letters: no subnet's alpha may be taken for one. */
export const KNOWN_COINS = new Set((
  "ADA APT ARB ATOM AVAX AXL BCH BNB BONK BSC BTC BUSD CBBTC CRO DAI DOGE DOT ETC ETH EUR EURC " +
  "EURT FDUSD FIL FRAX FTM GBP GRT GUSD HBAR HYPE ICP INJ JPY JUP KSM LDO LEO LINK LTC LUNA " +
  "MATIC MKR NEAR OKB OM ONDO OP PAXG PEPE POL PYUSD RENDER RETH RNDR SEI SHIB SOL STETH " +
  "STRK STX SUI TAO TIA TON TRUMP TRX TUSD UNI USD USDC USDD USDE USDG USDP USDS USDT UST " +
  "VET WBTC WETH WIF WLD WSTETH WTAO XAUT XLM XMR XRP XTZ ZEC " +
  "AVALANCHE BINANCE BITCOIN BITTENSOR CARDANO CHAINLINK COSMOS DOGECOIN ETHER ETHEREUM " +
  "LITECOIN MONERO POLKADOT POLYGON RIPPLE SOLANA STELLAR TETHER TONCOIN TRON UNISWAP USDCOIN"
).split(" "));

/**
 * A ticker is `ticker=ORCA` in the `additional` field of a subnet's identity. Letters only (2 to 10),
 * shown in capitals; never anything that reads as SILT, as plain alpha, as a subnet's number
 * ("SN2", "SNI") or as a well-known coin.
 */
export function tickerOf(additional) {
  const found = /(?:^|[\s;,])ticker=([A-Za-z]{2,10})(?=$|[\s;,])/.exec(additional ?? "")?.[1];
  const ticker = found?.toUpperCase();
  return ticker && !/SILT|ALPHA|^SN[IOL]*$/.test(ticker) && !KNOWN_COINS.has(ticker) ? ticker : null;
}

/** Two subnets claiming one ticker: neither gets it, so one can't be taken for the other. Mutates and returns the list. */
export function dropSharedTickers(list) {
  const count = new Map();
  for (const s of list) if (s.ticker) count.set(s.ticker, (count.get(s.ticker) ?? 0) + 1);
  for (const s of list) if (s.ticker && count.get(s.ticker) > 1) s.ticker = null;
  return list;
}

// Letters of other scripts that look like Latin ones, for comparing a name with SILT or a coin (TK-5).
const LOOKALIKE = {А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", І: "I", Ѕ: "S", Ј: "J",
  а: "A", е: "E", о: "O", р: "P", с: "C", х: "X", і: "I", ѕ: "S", ј: "J", ԁ: "D", ӏ: "L",
  Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X",
  ο: "O", ν: "V", ι: "I", ρ: "P", τ: "T", υ: "U"};
// Pairs of (look-alike letter → Latin letter) for building a word that matches in any mix of letters (W7, TK-6).
const LOOKALIKE_PAIRS = [
  ["АВЕКМНОРСТХІЅЈаеорсхіѕјԁӏ", "ABEKMHOPCTXISJAEOPCXISJDL"],
  ["ΑΒΕΖΗΙΚΜΝΟΡΤΥΧονιρτυ", "ABEZHIKMNOPTYXOVIPTU"],
].flatMap(([from, to]) => [...from].map((c, i) => [c, to[i]]));
/** Not in the table above: next to a number they read as the letter, alone they are letters of their own. */
const MORE = {s: "ՏՍꓢ", u: "ԱսυцՍ", b: "Ьь", n: "ΝИпոռꓠ", t: "тτꓔ", i: "ıɪ", d: "ԁժꓒ", e: "ҽ℮"};
/** A word in any mix of Latin letters and their look-alikes: "Subnеt" with a Cyrillic "е" is "subnet" too. */
const inAnyLetters = word => [...word].map(letter => {
  const alike = LOOKALIKE_PAIRS.filter(([, to]) => to.toLowerCase() === letter).map(([c]) => c);
  return "[" + [letter, letter.toUpperCase(), ...alike, ...(MORE[letter] ?? "")].join("") + "]";
}).join("");
const NUMBERED = new RegExp(`[\\p{P}\\p{S}\\s]*(?<![\\p{L}\\p{N}])(?:SN|${inAnyLetters("subnet")}|${inAnyLetters("netuid")})[\\s\\p{P}\\p{S}]*\\p{N}+[)\\]}]*`, "giu");
const fold = text => [...text].map(c => LOOKALIKE[c] ?? c).join("").toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");

const INVISIBLE = /[\p{C}\p{DI}\p{Zl}\p{Zp}⠀]/gu;
const cleanName = name => {
  const text = String(name ?? "").replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
  return text ? [...text].slice(0, 32).join("") : undefined;
};

/**
 * A validator's name is its operator's. No control, invisible or direction characters, one line, at most 32
 * letters, and never SILT or a well-known coin (SA-19). Returns undefined when nothing is left (the address is shown instead).
 */
export function cleanValidatorName(name) {
  const clean = cleanName(String(name ?? "").normalize("NFKC").replace(/[\t\n\r\u2028\u2029]+/g, " "));
  const word = clean ? fold(clean) : "";
  return word && (word === "SILT" || KNOWN_COINS.has(word)) ? undefined : clean;
}

/**
 * A subnet's name is its owner's too. No control, invisible or direction characters, no subnet number
 * ("SN2", "Subnet 2", "netuid 2": the portal writes the number itself), and never SILT or a coin.
 * Returns undefined when nothing is left, so the subnet goes by its number.
 */
export function cleanSubnetName(name) {
  let text = String(name ?? "").normalize("NFKC").replace(INVISIBLE, "")
    // letters of other scripts that look like an S or an N
    .replace(/(?<![\p{L}\p{N}])[SsЅѕՏՍꓢ][NnΝИпꓠ](?=[\s\p{P}\p{S}]*\p{N})/gu, "SN");
  // until nothing changes: taking one out can put another together ("SN SN9 2")
  for (let before = ""; before !== text;) {
    before = text;
    text = text.replace(NUMBERED, " ");
  }
  const clean = cleanName(text.replace(/·/g, "-"));
  const word = clean ? fold(clean) : "";
  return word && (word === "SILT" || KNOWN_COINS.has(word)) ? undefined : clean;
}

/** The one-letter icon for a subnet: its ticker's or name's first letter, "#" when it has neither. */
export const subnetLetter = m => (String(m?.ticker ?? m?.name ?? "").match(/[A-Za-z0-9]/)?.[0] ?? "#").toUpperCase();
