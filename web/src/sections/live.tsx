import live from "../data/live.json";
import { Cup } from "../ui/cup.tsx";
import { day, figure } from "../ui/format.ts";

const EXPLORER = "https://testnet.bscscan.com", SOURCES = "https://repo.sourcify.dev/97";
const Tx = ({ hash, children }: { hash: string; children: string }) => <a href={`${EXPLORER}/tx/${hash}`}>{children}</a>;
const transactions: { title: string; hash: string; arrivedIn?: string }[] = live.transactions;

export function Live() {
  return (
    <>
      <div className="split-head">
        <h2>A whole season ran on BNB Smart Chain testnet</h2>
        <p className="lead">In public every month looks the same: {figure(live.months[0].withdrawn)}. The payout operator opened a different total each time. The charities tried to open an amount and were refused.</p>
      </div>
      <div className="strip">
        <svg viewBox="0 0 238 58" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((y) => <path key={y} className={y === 5 ? "is-open" : ""} d={Array.from({ length: 24 }, (_, x) => `M${x * 10} ${y * 10}h8v8h-8z`).join("")} />)}</svg>
        <p><strong>192 sealed amounts, six readers.</strong> Your browser asks the chain who may open each one, and shows every answer.</p>
        <a className="btn btn--stock" href="./live/">Open the live data</a>
      </div>
      <table className="live__table">
        <thead><tr><th scope="col">Month</th><th scope="col">Everyone sees</th><th scope="col">Only the payout operator could open</th><th scope="col">The charities could open</th></tr></thead>
        <tbody>
          {live.months.map((m) => (
            <tr key={m.month}>
              <th scope="row">Month {m.month}</th>
              <td data-who="Everyone sees"><div className="live__cell"><Cup /><strong>{figure(m.withdrawn)} withdrawn</strong><Tx hash={m.payment}>{`Payment of month ${m.month}`}</Tx></div></td>
              <td data-who="Only the payout operator could open"><div className="live__cell"><Cup open units={2} /><strong>{figure(m.paid)} for {m.families} families</strong><span>The amount of every card</span></div></td>
              <td data-who="The charities could open"><div className="live__cell"><Cup marked /><strong>No amount: all {m.denied} were refused</strong><span>Only that their own list was accepted</span></div></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="caption">{day(live.date)}. We played all five roles with our own wallets and invented the families, so we can show here what stays private in a real season. The access list on the chain refuses the charities, and Zama’s software stops there. A month was set to {live.minutes} minutes, so the whole season fits in one day.</p>
      <dl className="live__where">
        <dt>Season contract</dt><dd><a className="fig" href={`${EXPLORER}/address/${live.season}`}>{live.season}</a> <a href={`${SOURCES}/${live.season}`}>Season’s verified source</a></dd>
        <dt>Payout vault</dt><dd><a className="fig" href={`${EXPLORER}/address/${live.vault}`}>{live.vault}</a> <a href={`${SOURCES}/${live.vault}`}>Vault’s verified source</a></dd>
      </dl>
      <details className="ways">
        <summary>All {transactions.length} transactions</summary>
        <ol>{transactions.map((t) => <li key={t.hash}><Tx hash={t.hash}>{t.title}</Tx>{t.arrivedIn && <> failed, because <Tx hash={t.arrivedIn}>{`somebody else’s transaction`}</Tx> had already done it</>}</li>)}</ol>
        <p className="caption">Ours cost {live.fee} tBNB in fees. Anyone may hand in the key holders’ signatures for a payment, so it does not depend on us. The money always goes to the same place.</p>
      </details>
      <p className="caption">You can <a href="https://github.com/niukhoa1/evencup#one-season-on-the-public-testnet">compare this record with the chain</a> without a key.</p>
    </>
  );
}
