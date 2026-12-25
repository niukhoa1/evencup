import { useEffect, useRef, useState } from "react";
import { gas } from "../content/evidence.ts";
import season from "../data/season.json";
import { figure, short } from "../ui/format.ts";
import { Cup } from "../ui/cup.tsx";
import { Segmented } from "../ui/segmented.tsx";

type View = "clinic" | "truth";
const close = gas.find((g) => g.key === "close")!;
const worlds = [
  { title: "Nobody else helps this family", food: 0, refugee: 0, units: 1 as const },
  { title: "Everybody helps this family", food: 100, refugee: 100, units: 2 as const },
];
const record = [
  { name: "Lists sent", values: ["3", "3"] },
  { name: "Gas to close the month", values: [figure(close.alone), figure(close.shared)] },
  { name: "Withdrawn", values: [figure(season.withdrawal), figure(season.withdrawal)] },
  { name: "Sealed amount", values: [season.months[0].sealedAmounts[41], season.months[1].sealedAmounts[41]].map((h) => short(h, 10, 0)) },
];
const STEPS = record.length;

/** The value the clinic sees and the real one share a place. Only one of them is there for screen readers. */
const Face = ({ view, truth }: { view: View; truth: number }) => (
  <dd className="fig flip" data-view={view}>
    <span data-face="clinic" aria-hidden={view !== "clinic"}>covered</span>
    <span data-face="truth" aria-hidden={view !== "truth"}>{truth}</span>
  </dd>
);

export function TwoMonths() {
  const [view, setView] = useState<View>("clinic");
  const [shown, setShown] = useState(STEPS);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);

  const running = shown < STEPS;
  const run = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    clearInterval(timer.current);
    setShown(0);
    timer.current = setInterval(() => setShown((n) => {
      if (n + 1 >= STEPS) clearInterval(timer.current);
      return Math.min(STEPS, n + 1);
    }), 420);
  };

  return (
    <div className="worlds">
      <div className="worlds__bar">
        <Segmented label="Whose view" value={view} onChange={setView}
          options={[{ value: "clinic", label: "What the clinic sees" }, { value: "truth", label: "What really happened" }]} />
        <p className="worlds__card">Card 41, limit <span className="fig">200</span></p>
        <button className="btn btn--stock btn--small" type="button" onClick={run}>Replay the record</button>
      </div>
      <div className="worlds__pair">
        {worlds.map((w) => (
          <div className="world" key={w.title}>
            <h2 className="world__title">{w.title}</h2>
            <div className="world__body">
              <Cup marked open={view === "truth"} units={w.units} label={view === "truth" ? `A glass cup with ${w.units * 100} of 200` : "A covered cup, level hidden"} />
              <dl className="taps">
                <div><dt>Clinic</dt><dd className="fig">100</dd></div>
                <div><dt>Food bank</dt><Face view={view} truth={w.food} /></div>
                <div><dt>Refugee project</dt><Face view={view} truth={w.refugee} /></div>
                <div className="taps__sum"><dt>Paid</dt><Face view={view} truth={w.units * 100} /></div>
              </dl>
            </div>
          </div>
        ))}
      </div>
      <table className="ledger">
        <caption className="visually-hidden">The public record of both months</caption>
        <colgroup><col /><col className="ledger__mid" /><col /></colgroup>
        <thead className="visually-hidden"><tr><th scope="col">Nobody else helps</th><th scope="col">Record</th><th scope="col">Everybody helps</th></tr></thead>
        <tbody>
          {record.map((r, i) => (
            <tr key={r.name} className={i >= shown ? "is-wait" : ""}>
              <td className="fig">{r.values[0]}</td><th scope="row">{r.name}</th><td className="fig">{r.values[1]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="worlds__note">
        <span role="status">{running ? "Replaying the recorded figures." : view === "clinic" ? "The numbers match. The sealed amounts cannot be read." : "Paid 100 and 200. The public numbers still match."}</span>
        <span>Gas recorded on a local copy of BNB Smart Chain testnet. The card is an example. Its sealed amounts come from two other recorded months and only show what one looks like.</span>
      </p>
    </div>
  );
}
