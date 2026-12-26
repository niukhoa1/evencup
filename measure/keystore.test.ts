import assert from "node:assert/strict";
import { test } from "node:test";
import { privateKeyToAddress } from "viem/accounts";
import { openKeystore } from "./keystore.ts";

// Made with `cast wallet import` from the first public test key of Anvil, which everybody knows and which holds nothing.
const example = JSON.stringify({
  "version": 3,
  "crypto": {
    "cipher": "aes-128-ctr",
    "cipherparams": {
      "iv": "ee1ace38fa03706160011f1ee36c9411"
    },
    "ciphertext": "aabe63991f09dd7a9d1c3db94f85d604d52a63f753cac35b51514e43d977def9",
    "kdf": "scrypt",
    "kdfparams": {
      "dklen": 32,
      "n": 8192,
      "p": 1,
      "r": 8,
      "salt": "1a7755a9a8e754bf90ef41462545bbf0fed109fe8f9c0f7c6840b43819699699"
    },
    "mac": "324bee61fe426b6d77ac5a6074170087e29dfc2ce0f6654e23db16b3948a9cfa"
  }
});
test("opens a file made by Foundry", () => assert.equal(privateKeyToAddress(openKeystore(example, "public test")), "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"));
test("refuses a wrong password", () => assert.throws(() => openKeystore(example, "Public test"), /wrong password/));
