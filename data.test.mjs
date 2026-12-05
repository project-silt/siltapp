import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {formatGrains, grains, midPrice, availableToTrade, quote, validateSnapshot, executionLimit, passiveOrder} from './data.mjs';

const sample = JSON.parse(readFileSync(new URL('./snapshot.json', import.meta.url)));
const vector = sample.markets.find(row => row.symbol === 'VEC');

test('market availability sums token quantities on the opposite side and identifies partial books', () => {
  const book = {...vector, bids: [{quantity:'9007199.254740993'}, {quantity:'0.000000001'}], askComplete:false};
  assert.equal(availableToTrade(book, 'sell'), '9007199.254740994 VEC');
  assert.equal(availableToTrade(book, 'buy'), '≥0.006 VEC');
  assert.equal(availableToTrade({...book, asks: []}, 'buy'), 'Unknown');
  assert.equal(availableToTrade({...book, bids: []}, 'sell'), '0 VEC');
});

test('mid-price uses both best funded levels and preserves half-grain precision', () => {
  assert.equal(midPrice(vector), '1');
  assert.equal(midPrice(sample.markets.find(row => row.symbol === 'SCI')), '2');
  assert.equal(midPrice({...vector, asks: []}), null);
  assert.equal(midPrice({...vector, bids: []}), null);
  assert.equal(midPrice({asks: [], bids: []}), null);
  assert.equal(midPrice({bids: [{price:'1'}], asks: [{price:'1.000000001'}]}), '1.0000000005');
  assert.equal(midPrice({bids: [{price:'18446744073.709551614'}], asks: [{price:'18446744073.709551615'}]}), '18446744073.7095516145');
});

test('the packaged market snapshot matches the recorded chain export', () => {
  // SHA-256 of the compact JSON from the chain repository's exporter.py --recorded.
  const digest = createHash('sha256').update(JSON.stringify(sample)).digest('hex');
  assert.equal(digest, 'f261710dc15a1fa1fea3d4dd5fa21c9c45e51b5e2013374de1514164bf19381f');
  assert.deepEqual(validateSnapshot(sample), sample);
  assert.equal(sample.height, 120);
  assert.equal(sample.markets.length, 2);
  assert.equal(vector.netuid, null);
});

test('preview walks real asks and bids in priority order, including one-grain cost precision', () => {
  assert.deepEqual(quote(vector, 'buy', '0.002'), {
    filled: '0.002', remaining: '0', total: '0.00206', complete: true
  });
  assert.deepEqual(quote(vector, 'sell', '0.005'), {
    filled: '0.005', remaining: '0', total: '0.0048', complete: true
  });
  assert.deepEqual(quote(vector, 'buy', '0.000001'), {
    filled: '0.000001', remaining: '0', total: '0.00000102', complete: true
  });
});

test('preview reports empty and insufficient books without inventing a price', () => {
  assert.deepEqual(quote({...vector, bids: []}, 'sell', '1'), {
    filled: '0', remaining: '1', total: '0', complete: false
  });
  const original = structuredClone(vector);
  assert.deepEqual(quote(vector, 'buy', '0.007'), {
    filled: '0.006', remaining: '0.001', total: '0.00626', complete: false
  });
  assert.deepEqual(vector, original);
  for (const value of ['0', '0.000000001', 'NaN', '0.0000000001', '18446744073.709551616']) {
    assert.throws(() => quote(vector, 'buy', value));
  }
});

test('token arithmetic uses exact integers above JS safe-integer precision', () => {
  const value = '18446744073.709551615';
  assert.equal(grains(value), 18446744073709551615n);
  assert.equal(formatGrains(grains(value)), value);
  for (const malformed of [1, null, '1e9', '1.1234567890', '-1', '1,000', 'Infinity']) {
    assert.throws(() => grains(malformed));
  }
});

test('validate a block-zero observer or a partial large book and reject inconsistent snapshots', () => {
  validateSnapshot({...sample, source:'observer', hash:sample.genesis, height:0, evidenceUrl:null, markets:[]});
  validateSnapshot({...sample, markets:[{...vector, netuid:'18446744073709551615', askComplete:false}]});
  const invalidChanges = [
    doc => {doc.evidenceUrl = 'javascript:alert(1)';},
    doc => {doc.height = 0;},
    doc => {doc.feeGrains = '0.1';},
    doc => {doc.markets[0].netuid = doc.markets[1].netuid = '3';},
    doc => {doc.markets[0].asks[0].total = '1';},
    doc => {doc.markets[0].lotGrains = '3';},
    doc => {doc.markets[0].asks[0].price = '2.02001';},
    doc => {doc.markets[0].asks[0].quantity = '0.000000001';},
    doc => {doc.markets[0].asks.reverse();},
    doc => {doc.markets[0].asks[0] = doc.markets[0].bids[1];},
    doc => {delete doc.markets[1].askComplete;}
  ];
  for (const change of invalidChanges) {
    const doc = structuredClone(sample);
    change(doc);
    assert.throws(() => validateSnapshot(doc));
  }
});

test('market buy caps the worst funded ask and limits the whole order exposure', () => {
  assert.equal(executionLimit(vector, 'buy', '0.003'), '1.04');
  assert.equal(executionLimit(vector, 'buy', '1'), null);
  assert.equal(executionLimit(vector, 'sell', '0.003'), '0.96');
  assert.equal(executionLimit(vector, 'sell', '1'), null);
  assert.equal(executionLimit({...vector, asks: []}, 'buy', '0.000001'), null);
  assert.throws(() => executionLimit({...vector, asks:[{quantity:'18446744073.709551',price:'100'}]}, 'buy', '18446744073.709551'), /order value/);
});

test('limit bids and asks validate lot, tick, equal-price passive offers and reserve units', () => {
  assert.deepEqual(passiveOrder(vector, 'buy', '0.001', '1.02'), {value:'0.00102', reserve:'0.00102'});
  assert.deepEqual(passiveOrder(vector, 'sell', '0.003', '0.98'), {value:'0.00294', reserve:'0.003'});
  assert.throws(() => passiveOrder(vector, 'buy', '0.001', '1.021'), /below/);
  assert.throws(() => passiveOrder(vector, 'sell', '0.001', '0.979'), /above/);
  assert.throws(() => passiveOrder(vector, 'buy', '0.000000001', '1'), /lots/);
  assert.throws(() => passiveOrder(vector, 'buy', '0.001', '0.00001'), /increments/);
  assert.throws(() => passiveOrder({...vector, asks:[]}, 'buy', '18446744073.709551', '2'), /chain limit/);
  const equal = {...vector, asks:[{...vector.bids[0]}]};
  assert.doesNotThrow(() => validateSnapshot({...sample, markets:[equal]}));
});
