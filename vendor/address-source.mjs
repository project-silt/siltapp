import {base58} from "@scure/base";
import {blake2b} from "@noble/hashes/blake2.js";

const prefix = new TextEncoder().encode("SS58PRE");

export function blake2b128(bytes) {
  return blake2b(bytes, {dkLen: 16});
}

export function blake2b256(bytes) {
  return blake2b(bytes, {dkLen: 32});
}

export function accountId(address) {
  if (/^0x[0-9a-f]{64}$/i.test(address)) return address.slice(2).toLowerCase();
  if (!/^[1-9A-HJ-NP-Za-km-z]{48}$/.test(address)) throw new Error("Enter a public Silt receiving address.");
  const bytes = base58.decode(address);
  if (bytes.length !== 35 || bytes[0] !== 42) throw new Error("Expected a Silt address with prefix 42.");
  const digest = blake2b(Uint8Array.from([...prefix, ...bytes.subarray(0, 33)]));
  if (bytes[33] !== digest[0] || bytes[34] !== digest[1]) throw new Error("Address checksum mismatch. Check the receiving address.");
  return Array.from(bytes.subarray(1, 33), n => n.toString(16).padStart(2, "0")).join("");
}

export function receivingAddress(hex) {
  const digits = accountId(hex);
  const payload = Uint8Array.from([42, ...digits.match(/../g).map(pair => Number.parseInt(pair, 16))]);
  const checksum = blake2b(Uint8Array.from([...prefix, ...payload]));
  return base58.encode(Uint8Array.from([...payload, ...checksum.subarray(0, 2)]));
}
