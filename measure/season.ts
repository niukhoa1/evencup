// Runs one round in two worlds on a local fork of BSC testnet and measures it.
//
// Real: Zama's contracts and limits as deployed on chain 97, the test tokens, and every input proof (made by the
// Zama SDK and signed by the testnet relayer). Local: the blocks and the accounts. Nothing is sent to the public
// chain, and no key is needed. Private values cannot be opened here, because Zama's key holders do not see a fork.
//
//   npm run fork      (in one terminal)
//   npm run season    (in another)
import { readFileSync, writeFileSync } from "node:fs";
import { createConfig } from "@zama-fhe/sdk/viem";
import { ZamaSDK, memoryStorage } from "@zama-fhe/sdk";
import { node } from "@zama-fhe/sdk/node";
import { bscTestnet } from "@zama-fhe/sdk/chains";
import {
  createPublicClient, createTestClient, createWalletClient, encodeDeployData, encodeFunctionData, http, parseAbi,
  type Address, type Hex, type TransactionReceipt,
} from "viem";
import { bscTestnet as chain } from "viem/chains";

const FORK = "http://127.0.0.1:8597";
const LIVE = "https://bsc-testnet-rpc.publicnode.com";
const CUSDC: Address = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const USDC: Address = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
const UNIT = 100_000_000n;
const WITHDRAWAL = 96n * UNIT;
const TX_GAS_CAP = 16_777_216n;

const fork = createPublicClient({ chain, transport: http(FORK, { timeout: 120_000 }) });
const test = createTestClient({ chain, mode: "anvil", transport: http(FORK, { timeout: 120_000 }) });
const wallet = createWalletClient({ chain, transport: http(FORK, { timeout: 120_000 }) });
const live = createPublicClient({ chain, transport: http(LIVE) });

// Addresses without a known key. The fork lets us act for them.
const who = (n: number) => ("0x" + (0xe7e2c000 + n).toString(16).padStart(40, "0")) as Address;
const deployer = who(1), operator = who(2), sponsor = who(3);
const charities = [who(11), who(12), who(13), who(14), who(15)]; // the first one is the clinic

const artifact = (name: string) => {
  const a = JSON.parse(readFileSync(new URL(`../contracts/out/${name}.sol/${name}.json`, import.meta.url), "utf8"));
  return { abi: a.abi, bytecode: a.bytecode.object as Hex };
};
const Cup = artifact("Evencup"), Vault = artifact("PayoutVault");
const erc20 = parseAbi(["function mint(address,uint256)", "function approve(address,uint256) returns (bool)"]);

async function send(label: string, from: Address, tx: { to?: Address; data: Hex }) {
  const hash = await wallet.sendTransaction({ account: from, ...tx, gas: 90_000_000n, chain } as any);
  const receipt = await fork.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted`);
  return receipt;
}
const call = (label: string, from: Address, to: Address, abi: any, functionName: string, args: any[] = []) =>
  send(label, from, { to, data: encodeFunctionData({ abi, functionName, args }) });

async function sdkFor(user: Address) {
  return new ZamaSDK(createConfig({
    chains: [{ ...bscTestnet, network: LIVE } as any], publicClient: live as any,
    walletClient: createWalletClient({ chain, transport: http(LIVE), account: user }),
    relayers: { [bscTestnet.id]: node({ poolSize: 1 } as any) } as any, storage: memoryStorage, telemetry: "off",
  } as any));
}

const encryptMs: number[] = [];
async function encryptList(sdk: ZamaSDK, cup: Address, user: Address, mask: bigint) {
  const values = Array.from({ length: 64 }, (_, h) => ({ type: "ebool" as const, value: ((mask >> BigInt(h)) & 1n) === 1n }));
  const t = performance.now();
  const e: any = await sdk.encrypt({ values, contractAddress: cup, userAddress: user } as any);
  encryptMs.push(Math.round(performance.now() - t));
  return { ticks: e.encryptedValues as Hex[], proof: e.inputProof as Hex };
}

/** Shape of a receipt: emitters, event types and sizes, without the ciphertext handles. */
const shape = (r: TransactionReceipt) => r.logs.map((l) => `${l.address}|${l.topics[0]}|${l.topics.length}|${l.data.length}`);

/** One round. `masks` holds one list per charity; bit h is the tick for card h. */
async function season(masks: bigint[]) {
  const members = charities.slice(0, masks.length);
  const vaultR = await send("vault", deployer, { data: encodeDeployData({ ...Vault, args: [CUSDC, operator, sponsor, WITHDRAWAL, 3] }) });
  const vault = vaultR.contractAddress!;
  const now = (await fork.getBlock()).timestamp;
  const cupR = await send("cup", deployer, {
    data: encodeDeployData({ ...Cup, args: [{
      token: CUSDC, vault, charities: members, limits: Array.from({ length: 64 }, (_, h) => (h < 32 ? 1 : 2)),
      unit: UNIT, seats: 32, rounds: 3, roundLength: 3600, joinDeadline: now + 86_400n,
    }] }),
  });
  const cup = cupR.contractAddress!;
  const steps: Record<string, TransactionReceipt> = { "deploy vault": vaultR, "deploy season": cupR };

  await call("setSeason", sponsor, vault, Vault.abi, "setSeason", [cup]);
  const fund = async (from: Address, to: Address, amount: bigint) => {
    await call("mint", from, USDC, erc20, "mint", [from, amount]);
    await call("approve", from, USDC, erc20, "approve", [to, amount]);
  };
  await fund(sponsor, vault, 3n * WITHDRAWAL);
  await call("float", sponsor, vault, Vault.abi, "payFloat");
  const sdk = await sdkFor(members[0]);
  let proofBytes = 0;
  for (const [i, address] of members.entries()) {
    await fund(address, cup, 96n * UNIT);
    await call("join", address, cup, Cup.abi, "join");
    const { ticks, proof } = await encryptList(sdk, cup, address, masks[i]);
    proofBytes = (proof.length - 2) / 2;
    steps[`submit ${i + 1}`] = await call("submit", address, cup, Cup.abi, "submit", [ticks, proof]);
  }
  sdk.terminate?.();
  steps.open = await call("open", deployer, cup, Cup.abi, "open");
  await test.increaseTime({ seconds: 3601 });
  await test.mine({ blocks: 1 });
  steps.close = await call("close", deployer, cup, Cup.abi, "closeRound");
  steps.withdraw = await call("withdraw", operator, vault, Vault.abi, "withdraw");
  for (const address of members) await call("vote", address, cup, Cup.abi, "voteToEnd");
  steps.settle = await call("settle", deployer, cup, Cup.abi, "settle");
  console.log(`season with ${members.length} charities done`);
  return { steps, proofBytes };
}

await test.setBlockGasLimit({ gasLimit: 100_000_000n });
for (const a of [deployer, operator, sponsor, ...charities]) {
  await test.setBalance({ address: a, value: 10n ** 20n });
  await test.impersonateAccount({ address: a });
}

const CLINIC = 0xff_0000_00ffn; // 16 clients, half of them with a limit of two units
const start = await test.snapshot();
const alone = await season([CLINIC, 0n, 0n]);
await test.revert({ id: start });
const again = await test.snapshot();
const shared = await season([CLINIC, CLINIC, CLINIC]);
await test.revert({ id: again });
const largest = await season([CLINIC, CLINIC, CLINIC, CLINIC, CLINIC]); // the most the contract accepts for 64 cards

const rows = Object.keys(alone.steps).map((step) => {
  const a = alone.steps[step], b = shared.steps[step];
  return {
    step, gasAlone: Number(a.gasUsed), gasShared: Number(b.gasUsed),
    differencePercent: Number((Math.abs(Number(a.gasUsed - b.gasUsed)) * 100 / Number(a.gasUsed)).toFixed(3)),
    fitsOneTransaction: a.gasUsed < TX_GAS_CAP && b.gasUsed < TX_GAS_CAP,
    sameEvents: JSON.stringify(shape(a)) === JSON.stringify(shape(b)),
  };
});
const closeGasOfLargest = Number(largest.steps.close.gasUsed);
const report = {
  what: "One round on a local fork of BSC testnet with real Zama contracts and real input proofs",
  forkBlock: Number(await fork.getBlockNumber()), date: new Date().toISOString(),
  cards: 64, charities: 3, transactionGasCap: Number(TX_GAS_CAP), proofBytes: alone.proofBytes, encryptMs, rows,
  largestSeason: { charities: 5, cards: 64, closeGas: closeGasOfLargest, settleGas: Number(largest.steps.settle.gasUsed), fitsOneTransaction: BigInt(closeGasOfLargest) < TX_GAS_CAP },
};
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
console.table(rows);
console.log(report.largestSeason);
console.log({ proofBytes: alone.proofBytes, encryptMs });
process.exit(rows.every((r) => r.fitsOneTransaction && r.sameEvents && r.differencePercent < 1) && report.largestSeason.fitsOneTransaction ? 0 : 1);
