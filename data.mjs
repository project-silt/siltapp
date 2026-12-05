// Decimals are presentation units. All arithmetic uses integer grains.
const UNIT = 1_000_000_000n;
const U64_MAX = (1n << 64n) - 1n;
const HASH = /^0x[0-9a-f]{64}$/;
const SYMBOL = /^[A-Z][A-Z0-9]{1,11}$/;

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}

export function grains(text) {
  requireValue(typeof text === 'string' && /^(0|[1-9]\d{0,19})(\.\d{1,9})?$/.test(text),
    'Use a nonnegative decimal with up to nine places.');
  const [whole, part = ''] = text.split('.');
  return BigInt(whole) * UNIT + BigInt(part.padEnd(9, '0'));
}

export function formatGrains(value) {
  requireValue(typeof value === 'bigint' && value >= 0n, 'Expected a nonnegative grain amount.');
  const tail = String(value % UNIT).padStart(9, '0').replace(/0+$/, '');
  return String(value / UNIT) + (tail ? '.' + tail : '');
}

// Snapshot levels are sorted best first. A midpoint can fall halfway between two grains.
export function midPrice(market) {
  if (!market.bids.length || !market.asks.length) return null;
  const sum = grains(market.bids[0].price) + grains(market.asks[0].price);
  const wholeGrains = sum / 2n;
  if (sum % 2n === 0n) return formatGrains(wholeGrains);
  return String(wholeGrains / UNIT) + '.' + String(wholeGrains % UNIT).padStart(9, '0') + '5';
}

export function availableToTrade(market, side) {
  const buy = side === 'buy';
  const levels = buy ? market.asks : market.bids;
  const complete = buy ? market.askComplete : market.bidComplete;
  if (!complete && !levels.length) return 'Unknown';
  const total = levels.reduce((sum, level) => sum + grains(level.quantity), 0n);
  return (complete ? '' : '≥') + formatGrains(total) + ' ' + market.symbol;
}

function unsigned(value, max = U64_MAX) {
  return typeof value === 'string' && /^(0|[1-9]\d{0,19})$/.test(value) && BigInt(value) <= max;
}

function verifyLevels(levels, lot, descending) {
  requireValue(Array.isArray(levels) && levels.length <= 64, 'Invalid number of price levels.');
  let previous;
  for (const row of levels) {
    const price = grains(row.price), quantity = grains(row.quantity);
    requireValue(price > 0n && (price * lot) % UNIT === 0n && (price * lot) / UNIT <= U64_MAX,
      'Order-book price is off the market tick.');
    requireValue(quantity > 0n && quantity <= U64_MAX && quantity % lot === 0n,
      'Order-book size is off the market lot.');
    requireValue(grains(row.total) === price * quantity / UNIT, 'Order-book total differs from its price and size.');
    requireValue(previous === undefined || (descending ? previous > price : previous < price),
      'Order-book levels must be unique and in price priority.');
    previous = price;
  }
}

export function validateSnapshot(raw) {
  requireValue(raw?.schema === 1 && ['recorded', 'observer'].includes(raw.source), 'Unsupported Siltapp snapshot.');
  requireValue(typeof raw.network === 'string' && raw.network.trim().length > 0 && raw.network.length <= 128,
    'Invalid network name.');
  requireValue(typeof raw.genesis === 'string' && HASH.test(raw.genesis) &&
    typeof raw.hash === 'string' && HASH.test(raw.hash) &&
    Number.isSafeInteger(raw.height) && raw.height >= 0 && raw.height <= 0xffffffff &&
    (raw.height !== 0 || raw.hash === raw.genesis), 'Invalid finalized block identity.');
  requireValue(unsigned(raw.feeGrains), 'Invalid network fee.');
  requireValue(raw.evidenceUrl === null || (typeof raw.evidenceUrl === 'string' &&
    /^https:\/\/github\.com\/project-silt\/silt\/blob\/[0-9a-f]{40}\/[A-Za-z0-9_./-]+$/.test(raw.evidenceUrl) &&
    !raw.evidenceUrl.includes('/../')), 'Invalid source link.');
  requireValue(Array.isArray(raw.markets), 'Missing subnet markets.');
  const tickers = new Set(), netuids = new Set();
  for (const market of raw.markets) {
    requireValue(typeof market?.symbol === 'string' && SYMBOL.test(market.symbol) &&
      market.symbol !== 'SILT' && !tickers.has(market.symbol), 'Invalid or duplicate subnet ticker.');
    tickers.add(market.symbol);
    if (market.netuid !== null) {
      requireValue(unsigned(market.netuid) && market.netuid !== '0' && !netuids.has(market.netuid),
        'Invalid or duplicate subnet ID.');
      netuids.add(market.netuid);
    }
    requireValue(unsigned(market.lotGrains, UNIT) && market.lotGrains !== '0', 'Invalid lot size.');
    const lot = BigInt(market.lotGrains);
    requireValue(UNIT % lot === 0n, 'Lot size must divide one alpha.');
    requireValue(typeof market.bidComplete === 'boolean' && typeof market.askComplete === 'boolean',
      'Missing depth coverage.');
    verifyLevels(market.bids, lot, true);
    verifyLevels(market.asks, lot, false);
    requireValue(!market.bids.length || !market.asks.length ||
      grains(market.bids[0].price) <= grains(market.asks[0].price), 'Crossed resting order book.');
  }
  return raw;
}

// Price only the visible, signed-lot depth. No fees, signatures or orders.
export function quote(market, side, quantityText) {
  requireValue(side === 'buy' || side === 'sell', 'Choose buy or sell.');
  const quantity = grains(quantityText);
  const lot = BigInt(market.lotGrains);
  requireValue(quantity > 0n && quantity <= U64_MAX && quantity % lot === 0n,
    'Enter a positive whole number of market lots.');
  let remaining = quantity, total = 0n;
  for (const level of side === 'buy' ? market.asks : market.bids) {
    const available = grains(level.quantity);
    const take = available < remaining ? available : remaining;
    total += take * grains(level.price) / UNIT;
    remaining -= take;
    if (!remaining) break;
  }
  return {filled: formatGrains(quantity - remaining), remaining: formatGrains(remaining),
    total: formatGrains(total), complete: remaining === 0n};
}

// Immediate trades must fill the complete quantity. The last level reached is
// the highest purchase price or lowest sale price the user needs to accept.
export function executionLimit(market, side, quantityText) {
  const preview = quote(market, side, quantityText);
  if (!preview.complete) return null;
  requireValue(grains(preview.total) <= U64_MAX, 'The order value exceeds the chain limit.');
  const quantity = grains(quantityText);
  let remaining = quantity;
  for (const level of side === 'buy' ? market.asks : market.bids) {
    remaining -= grains(level.quantity);
    if (remaining <= 0n) {
      requireValue(quantity * grains(level.price) / UNIT <= U64_MAX,
        'The maximum order value exceeds the chain limit.');
      return level.price;
    }
  }
  return null;
}

export function passiveOrder(market, side, quantityText, priceText) {
  requireValue(side === 'buy' || side === 'sell', 'Choose a bid or ask.');
  const quantity = grains(quantityText);
  const lot = BigInt(market.lotGrains);
  requireValue(quantity > 0n && quantity <= U64_MAX && quantity % lot === 0n,
    'Enter a positive whole number of market lots.');
  const price = grains(priceText);
  const tick = UNIT / lot;
  requireValue(price > 0n && price % tick === 0n && price / tick <= U64_MAX,
    'Use a price in increments of ' + formatGrains(tick) + ' SILT.');
  const opposite = side === 'buy' ? market.asks[0] : market.bids[0];
  requireValue(!opposite || (side === 'buy' ? price <= grains(opposite.price) : price >= grains(opposite.price)),
    side === 'buy' ? 'Use a bid at or below the best ask.' : 'Use an ask at or above the best bid.');
  const value = quantity * price / UNIT;
  requireValue(value <= U64_MAX, 'The order value exceeds the chain limit.');
  return {value: formatGrains(value), reserve: formatGrains(side === 'buy' ? value : quantity)};
}
