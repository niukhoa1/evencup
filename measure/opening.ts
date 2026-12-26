// Opens private values through Zama.
import type { Address, Hex } from "viem";

/** Zama's key holders take at most 50 values in a request (FHEVM v0.14) and leave a larger one without an answer.
 *  The SDK checks only the number of bits. */
export const VALUES_PER_REQUEST = 16;

type Asked = { encryptedValue: Hex; contractAddress: Address }[];

export async function openAll(decrypt: (asked: Asked) => Promise<Record<Hex, any>>, handles: Hex[], contractAddress: Address) {
  const values: Record<Hex, any> = {};
  for (let i = 0; i < handles.length; i += VALUES_PER_REQUEST) {
    Object.assign(values, await decrypt(handles.slice(i, i + VALUES_PER_REQUEST).map((encryptedValue) => ({ encryptedValue, contractAddress }))));
  }
  return handles.map((h) => {
    if (values[h] === undefined) throw new Error(`the answer for ${h} is missing`);
    return values[h];
  });
}
