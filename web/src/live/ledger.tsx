import { useMemo, useState } from "react";
import { EXPLORER } from "../send/config.ts";
import { figure, short } from "../ui/format.ts";
import { agrees, arrange, micro, rows, season, senders, type Column, type Receipt } from "./facts.ts";
import { Tag } from "./tag.tsx";

const FEW = 10;
const fee = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const columns: { key: Column; label: string; right?: boolean }[] = [
  { key: "step", label: "Step" }, { key: "who", label: "Sent by" }, { key: "block", label: "Block", right: true }, { key: "gas", label: "Gas", right: true }, { key: "fee", label: "Fee, millionths of a tBNB", right: true },
];

export function Ledger() {
  const [who, setWho] = useState(senders[0]);
  const [sort, setSort] = useState<{ by: Column; up: boolean }>({ by: "gas", up: false });
  const [all, setAll] = useState(false);
  const [checking, setChecking] = useState(false);
  const [chain, setChain] = useState<Map<string, Receipt> | "failed" | null>(null);
  const list = useMemo(() => arrange(rows, who, sort.by, sort.up), [who, sort]);
  const right = chain instanceof Map ? rows.filter((r) => agrees(r, chain.get(r.hash))).length : 0;

  const check = async () => {
    if (checking) return;
    setChecking(true);
    try { setChain(await (await import("./read.ts")).receipts()); } catch { setChain("failed"); }
    setChecking(false);
  };
  // Words and blocks start at the beginning, amounts at the largest.
  const by = (key: Column) => setSort((s) => ({ by: key, up: s.by === key ? !s.up : key !== "gas" && key !== "fee" }));

  return (
    <>
      <div className="sheet__head">
        <h2>All {rows.length} transactions <Tag live={right === rows.length} /></h2>
        <p>The whole season cost {season.fee} tBNB in fees. Let your browser fetch every receipt and compare it with this record.</p>
      </div>
      <div className="ledger__bar">
        <label>Sent by<select aria-label="Sent by" value={who} onChange={(e) => { setWho(e.target.value); setAll(false); }}>{senders.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="ledger__sort">Sort by<select aria-label="Sort by" value={sort.by} onChange={(e) => by(e.target.value as Column)}>{columns.map((c) => <option key={c.key} value={c.key}>{c.label.split(",")[0]}</option>)}</select></label>
        <p role="status">{checking ? "Fetching the receipts…" : chain === "failed" ? "The public nodes did not answer. Try again in a moment." : chain ? <><strong>{right} of {rows.length} match the chain</strong>: sender, result, block, gas and fee</> : ""}</p>
        <button className="btn btn--ink btn--small" type="button" aria-disabled={checking} onClick={check}>{chain ? "Check again" : `Check all ${rows.length} on the chain`}</button>
      </div>
      <table className="txs">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.right ? "r" : ""} aria-sort={sort.by === c.key ? (sort.up ? "ascending" : "descending") : undefined}>
                <button type="button" onClick={() => by(c.key)}>{c.label}<span aria-hidden="true" /></button>
              </th>
            ))}
            <th scope="col">Transaction</th><th scope="col">On the chain</th>
          </tr>
        </thead>
        <tbody>
          {(all ? list : list.slice(0, FEW)).map((r) => {
            const ok = chain instanceof Map ? agrees(r, chain.get(r.hash)) : null;
            return (
              <tr key={r.hash}>
                <th scope="row">{r.title}{r.arrivedIn && <span className="txs__late">Too late: <a href={`${EXPLORER}/tx/${r.arrivedIn}`} rel="noreferrer">a stranger</a> had already done it</span>}</th>
                <td data-is="Sent by">{r.who}</td>
                <td className="fig r" data-is="Block">{figure(r.block)}</td>
                <td className="fig r" data-is="Gas">{figure(r.gas)}</td>
                <td className="fig r" data-is="Fee">{fee.format(micro(r.feeWei))}</td>
                <td data-is="Transaction"><a className="fig" href={`${EXPLORER}/tx/${r.hash}`} rel="noreferrer">{short(r.hash)}</a></td>
                <td data-is="On the chain" className={ok ? "txs__ok" : ""}>{ok === null ? <span className="txs__not">not checked</span> : ok ? <><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 4.8" /></svg>same</> : "different"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {list.length > FEW && <button className="btn btn--stock btn--small txs__more" type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length}`}</button>}
    </>
  );
}
