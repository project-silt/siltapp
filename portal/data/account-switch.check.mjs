// Network check (not part of the unit tests): a read that is still in flight when the listener stops must not be delivered.
//   node portal/data/account-switch.check.mjs wss://testnet-rpc.siltnetwork.org <silt address>
import {createV2} from "./v2.mjs";
const [endpoint, address] = process.argv.slice(2);
const src = await createV2({endpoint});
let after = 0, stopped = false, before = 0;
const off = src.onAccount(address, () => { stopped ? after++ : before++; });
off(); stopped = true; // switch away before the first read can finish
await new Promise(r => setTimeout(r, 6000));
console.log(after === 0 ? "ok   nothing delivered after the listener stopped" : `FAIL ${after} answer(s) delivered after the listener stopped`);
process.exit(after === 0 ? 0 : 1);
