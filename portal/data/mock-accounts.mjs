// The mock wallet's main account, with a real key descriptor so its 5… and silt_… forms agree (same maths as the chain).
import {descriptorAccount, siltFromDescriptor, ss58} from "../lib/address.mjs";

const descriptor = Uint8Array.from({length: 66}, (_, i) => i === 0 ? 2 : i === 1 ? 4 : (i * 37 + 11) & 255); // version 2, ML-DSA rotating (4)
export const MOCK_MAIN = ss58(descriptorAccount(descriptor));
export const MOCK_MAIN_SILT = siltFromDescriptor(descriptor);

// The accounts list (what the indexer's /v1/accounts serves), for the mock chain: 120 accounts, largest first, deterministic.
// globalThis.__SILT_MOCK_ACCOUNTS_DOWN makes the "indexer" not answer, for tests.
const G9 = 1_000_000_000n;
const mockRows = (() => {
  const rows = [];
  for (let n = 1; n <= 120; n++) {
    const d = Uint8Array.from({length: 66}, (_, i) => i === 0 ? 2 : i === 1 ? 4 : (i * 29 + n * 53 + 7) & 255);
    const total = BigInt(Math.round(2_000_000 / (n ** 1.15))) * G9 / 10n + BigInt(n) * 1234n;
    const staked = n % 3 === 0 ? total / 2n : 0n, unlocking = n % 11 === 0 ? total / 20n : 0n, reserved = n % 7 === 0 ? total / 50n : 0n;
    rows.push({rank: n, address: ss58(descriptorAccount(d)), total, free: total - staked - unlocking - reserved, staked, unlocking, reserved,
      label: n % 3 === 0 ? "Validator" : n === 2 ? "Stewards (2-of-3)" : n === 5 ? "Subnet 4 owner" : null});
  }
  const issuance = rows.reduce((s, r) => s + r.total, 0n) * 3n / 2n;
  return {rows: rows.map(r => ({...r, shareBp: Number((r.total * 10_000n) / issuance)})), issuance};
})();
export const mockAccountsPage = (page = 1) => {
  if (globalThis.__SILT_MOCK_ACCOUNTS_DOWN) return null;
  const size = 50, pages = Math.ceil(mockRows.rows.length / size);
  return {updatedAt: Date.now() - 4 * 60_000, block: 412_600, page, pages, pageSize: size, accounts: mockRows.rows.length + 40, holders: mockRows.rows.length, issuance: mockRows.issuance,
    rows: mockRows.rows.slice((page - 1) * size, page * size)};
};
