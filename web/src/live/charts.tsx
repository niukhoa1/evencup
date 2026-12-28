import type { CSSProperties } from "react";
import { gas, gasCap, listNoise } from "../content/evidence.ts";
import { EXPLORER } from "../send/config.ts";
import { day, figure } from "../ui/format.ts";
import { rows, season } from "./facts.ts";
import { Tag } from "./tag.tsx";

const top = season.months[0].withdrawn;
const Bar = ({ value, kind, name }: { value: number; kind: "shut" | "open"; name: string }) => (
  <div className="column" style={{ "--v": value / top } as CSSProperties}><strong className="fig">{figure(value)}</strong><span className={`column__bar column__bar--${kind}`} aria-hidden="true" /><span className="column__name">{name}</span></div>
);

/** The same three months twice, on one scale: a flat line for the public, three different totals for the operator. */
export function Months() {
  return (
    <>
      <div className="sheet__head">
        <h2>Everyone sees the same sum every month <Tag /></h2>
        <p>The vault releases {figure(top)} test dollars whatever happens. The payout operator opens the real amounts, pays the families from that sum and holds the rest, so the real total stays private.</p>
      </div>
      <div className="pair">
        <figure>
          <figcaption>What everyone saw</figcaption>
          <div className="columns">{season.months.map((m) => <Bar key={m.month} value={m.withdrawn} kind="shut" name={`Month ${m.month}`} />)}</div>
          <p className="caption">Payments on the chain: {season.months.map((m, i) => <span key={m.month}>{i > 0 && ", "}<a href={`${EXPLORER}/tx/${m.payment}`} rel="noreferrer">month {m.month}</a></span>)}</p>
        </figure>
        <figure>
          <figcaption>What the operator opened</figcaption>
          <div className="columns columns--open">{season.months.map((m) => <Bar key={m.month} value={m.paid} kind="open" name={`Month ${m.month}`} />)}</div>
          <p className="caption">For {season.months.map((m) => m.families).join(", ").replace(/, (\d+)$/, " and $1")} families. The dashed line is the public {figure(top)}.</p>
        </figure>
      </div>
      <p className="caption sheet__foot">Recorded on {day(season.date)}. A month was set to {season.minutes} minutes, so the whole season fits in one day. In a real season only the left side is public. The families are invented, so we can show the right side here.</p>
    </>
  );
}

const closes = rows.filter((r) => /^Month \d: close$/.test(r.title)).map((r) => r.gas);
const apart = (g: (typeof gas)[number]) => Math.abs(g.alone - g.shared);
const share = (n: number) => ({ "--v": n / gasCap }) as CSSProperties;

export function Gas() {
  const close = gas.find((g) => g.key === "close")!;
  return (
    <>
      <div className="sheet__head">
        <h2>The gas does not give it away <Tag /></h2>
        <p>One month, played twice: nobody else helps, or all three help the same families. Closing it costs {figure(close.alone)} gas both times.</p>
      </div>
      <ul className="twokey" aria-hidden="true"><li>Nobody else helps</li><li>All three help</li><li className="twokey__most">The most in one transaction: {figure(gasCap)}</li></ul>
      <table className="twins">
        <caption className="visually-hidden">Gas for each step. The most in one transaction is {figure(gasCap)}.</caption>
        <thead><tr><th scope="col">Step</th><th className="twins__plot" aria-hidden="true"><span>0</span><span>Gas</span><span>{figure(gasCap)}, the most in one transaction</span></th><th scope="col" className="r">Nobody else helps</th><th scope="col" className="r">All three help</th><th scope="col" className="r">Apart</th></tr></thead>
        <tbody>
          {gas.map((g) => (
            <tr key={g.key}>
              <th scope="row">{g.step}</th>
              <td className="twins__plot" aria-hidden="true"><span className="twins__bar" style={share(g.alone)} /><span className="twins__bar twins__bar--all" style={share(g.shared)} /></td>
              <td className="fig r" data-is="Nobody else helps">{figure(g.alone)}</td><td className="fig r" data-is="All three help">{figure(g.shared)}</td>
              <td className="fig r twins__apart" data-is="Apart">{figure(apart(g))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="caption sheet__foot">
        Recorded on 25 December 2026 on a local copy of BNB testnet. Between these two runs a sealed list differs by at most {listNoise} gas, because random zero bytes cost less. The first list of each charity in a season costs more to send than its later ones, whatever is in it.
        {" "}The public season agrees: with different lists, months 1 and 2 also closed for {figure(closes[0])} gas each. Month 3 took {closes[2] - closes[1]} more, because the last close also ends the season.
      </p>
    </>
  );
}
