// The mock wallet's main account, with a real key descriptor so its 5… and silt_… forms agree (same maths as the chain).
import {descriptorAccount, siltFromDescriptor, ss58} from "../lib/address.mjs";

const descriptor = Uint8Array.from({length: 66}, (_, i) => i === 0 ? 2 : i === 1 ? 4 : (i * 37 + 11) & 255); // version 2, ML-DSA rotating (4)
export const MOCK_MAIN = ss58(descriptorAccount(descriptor));
export const MOCK_MAIN_SILT = siltFromDescriptor(descriptor);
