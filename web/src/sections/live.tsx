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
      <p className="caption">{day(live.date)}. We held all five wallets and invented the families. That is why we can show what the operator opened. A real season must never publish these totals, because they give the overlap away. The access list on the chain refuses the charities: Zama’s software reads it and stops there, so the key holders were not asked. A month could close after {live.minutes} minutes. The second took longer, because our script got stuck and we had to change it.</p>
      <dl className="live__where">
        <dt>Season contract</dt><dd><a className="fig" href={`${EXPLORER}/address/${live.season}`}>{live.season}</a> <a href={`${SOURCES}/${live.season}`}>Season’s verified source</a></dd>
        <dt>Payout vault</dt><dd><a className="fig" href={`${EXPLORER}/address/${live.vault}`}>{live.vault}</a> <a href={`${SOURCES}/${live.vault}`}>Vault’s verified source</a></dd>
      </dl>
      <details className="ways">
        <summary>All {transactions.length} transactions</summary>
        <ol>{transactions.map((t) => <li key={t.hash}><Tx hash={t.hash}>{t.title}</Tx>{t.arrivedIn && <> failed, because <Tx hash={t.arrivedIn}>{`somebody else’s transaction`}</Tx> had already done it</>}</li>)}</ol>
        <p className="caption">Ours cost {live.fee} tBNB in fees. Anyone may hand in the key holders’ signatures for a payment, and a stranger’s program is sometimes faster. The money goes to the same place.</p>
      </details>
      <p className="caption">You can <a href="https://github.com/niukhoa1/evencup#one-season-on-the-public-testnet">compare this record with the chain</a> without a key. What the owners saw when they opened their values is our statement, because only they can open them.</p>
    </>
  );
}
