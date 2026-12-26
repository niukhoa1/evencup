// Opens a key file made by `cast wallet import` (Web3 Secret Storage, version 3). The key only ever lives in memory.
import { createDecipheriv, scryptSync, timingSafeEqual } from "node:crypto";
import { keccak256, type Hex } from "viem";

export function openKeystore(json: string, password: string): Hex {
  const { crypto: c } = JSON.parse(json);
  if (c.kdf !== "scrypt" || c.cipher !== "aes-128-ctr") throw new Error(`this key file uses ${c.kdf} and ${c.cipher}, which is not supported`);
  const { n, r, p, dklen, salt } = c.kdfparams;
  const derived = scryptSync(Buffer.from(password, "utf8"), Buffer.from(salt, "hex"), dklen, { N: n, r, p, maxmem: 256 * n * r + 1_000_000 });
  const sealed = Buffer.from(c.ciphertext, "hex");
  const mac = Buffer.from(keccak256(Buffer.concat([derived.subarray(16, 32), sealed])).slice(2), "hex");
  if (!timingSafeEqual(mac, Buffer.from(c.mac, "hex"))) throw new Error("wrong password");
  const open = createDecipheriv("aes-128-ctr", derived.subarray(0, 16), Buffer.from(c.cipherparams.iv, "hex"));
  return `0x${Buffer.concat([open.update(sealed), open.final()]).toString("hex")}`;
}

/** Asks on the terminal without showing what is typed. */
export function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error("run this in a terminal: the password has to be typed by hand");
  stdout.write(question);
  stdin.setRawMode(true); stdin.setEncoding("utf8"); stdin.resume();
  return new Promise((resolve, reject) => {
    let typed = "";
    const end = (f: () => void) => { stdin.off("data", read); stdin.setRawMode(false); stdin.pause(); stdout.write("\n"); f(); };
    const read = (chunk: any) => {
      for (const ch of String(chunk)) {
        if (ch === "\r" || ch === "\n") return end(() => resolve(typed));
        if (ch === "\u0003") return end(() => reject(new Error("stopped")));
        if (ch === "\b" || ch === "\u007f") typed = typed.slice(0, -1);
        else if (ch >= " ") typed += ch;
      }
    };
    stdin.on("data", read);
  });
}
