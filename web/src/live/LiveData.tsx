import { useEffect, useRef, useState } from "react";
import { EXPLORER, practice } from "../send/config.ts";
import { CupDefs, Mark } from "../ui/cup.tsx";
import { day, figure } from "../ui/format.ts";
import { Board } from "./board.tsx";
import { Gas, Months } from "./charts.tsx";
import { AMOUNTS, season, span, type Practice, type Reading } from "./facts.ts";
import { Ledger } from "./ledger.tsx";
import { Tag } from "./tag.tsx";

const REPO = "https://github.com/niukhoa1/evencup";
const reader = () => import("./read.ts");
const closing = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });

/** The time, once a second. Zero until the page runs, so that the first view is the same everywhere. */
function useNow() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Asks again every few seconds while somebody looks at the page. */
function useAsked<T>(ask: () => Promise<T>, seconds: number) {
  const [answer, setAnswer] = useState<T | null>(null);
  useEffect(() => {
    let busy = false;
    const go = () => { if (!document.hidden && !busy) { busy = true; ask().then(setAnswer, () => {}).finally(() => { busy = false; }); } };
    go();
    const timer = setInterval(go, seconds * 1000);
    return () => clearInterval(timer);
  }, []);
  return answer;
}
const askHead = () => reader().then((r) => r.head());
const askPractice = (): Promise<Practice | null> => (practice ? reader().then((r) => r.readPractice()) : Promise.resolve(null));

export function LiveData() {
  const [reading, setReading] = useState<Reading | null>(null);
  const [state, setState] = useState<"reading" | "ready" | "failed">("reading");
  const busy = useRef(false), now = useNow(), head = useAsked(askHead, 6), p = useAsked(askPractice, 60);

  const read = async () => {
    if (busy.current) return;
    busy.current = true;
    setState("reading");
    try {
      const [next] = await Promise.all([reader().then((r) => r.readRights()), new Promise((go) => setTimeout(go, 500))]); // long enough to be seen
      setReading(next);
      setState("ready");
    } catch {
      setState("failed");
    }
    busy.current = false;
  };
  useEffect(() => { void read(); }, []);

  const newest = Math.max(head ?? 0, reading?.block ?? 0), over = p && p.closed >= p.rounds, left = p ? p.closesAt - now / 1000 : 0;
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <CupDefs />
      <header className="nav container">
        <a className="brand" href="../" aria-label="Evencup, home"><Mark /><span>Evencup</span></a>
        <nav aria-label="Page">
          <a className="nav__more" href="#months">Payments</a>
          <a className="nav__more" href="#gas">Gas</a>
          <a className="nav__more" href="#transactions">Transactions</a>
          {practice && <a href="../send/">Send a list</a>}
        </nav>
      </header>

      <main id="main" className="data container">
        <div className="split-head">
          <h1>Ask the chain who can open an amount</h1>
          <p className="lead">{`Evencup lets several charities top up the same family, and none is told who else helped. Here your browser asks BNB testnet who may open each of the ${AMOUNTS} sealed amounts of a finished season.`}</p>
        </div>

        <Board reading={reading} state={state} now={now} onRead={read} />
        <p className="caption data__note">
          The board shows Zama’s access list on the chain. Zama’s key holders look there before they help to open a value. “Everyone” asks whether a value was opened to all. The season contract may calculate with the amounts and has no function that opens them.
          We played all roles of this season with our own wallets and invented the families, so we can show here what the operator opened. <a href={`${EXPLORER}/address/${season.season}`} rel="noreferrer">See the season contract</a>
        </p>

        <section className="now" aria-labelledby="now">
          <div className="now__head">
            <h2 id="now">On the chain now <Tag live off={state === "failed"} /></h2>
            <p className="caption">BNB testnet is at block <span className="fig">{newest ? figure(newest) : "…"}</span></p>
          </div>
          <dl className="now__facts">
            <div><dt>Sealed amounts in the finished season</dt><dd>{reading ? figure(reading.sealed.length) : "…"}</dd><dd className="caption">64 cards in each of three months</dd></div>
            <div><dt>Withdrawals made</dt><dd>{reading ? `${reading.withdrawals} of ${reading.rounds}` : "…"}</dd><dd className="caption">{reading ? `${figure(reading.withdrawal)} test dollars` : "The same sum"} each time, for everyone to see</dd></div>
            {practice && <>
              <div><dt>Practice season, open to anybody</dt><dd>{p ? (over ? "Finished" : `Month ${p.closed + 1} of ${p.rounds}`) : "…"}</dd><dd className="caption"><a href="../send/">Send a sealed list yourself</a></dd></div>
              <div><dt>Until this practice month can close</dt><dd>{p && now ? (over ? "Closed" : left > 0 ? span(left) : "Now") : "…"}</dd><dd className="caption">{p ? (over ? "All months are closed" : `${closing.format(p.closesAt * 1000)} UTC. Then anyone can close it`) : "Anyone can close it then"}</dd></div>
            </>}
          </dl>
        </section>

        <section className="sheet" id="months"><Months /></section>
        <section className="sheet" id="gas"><Gas /></section>
        <section className="sheet" id="transactions"><Ledger /></section>
      </main>

      <footer className="foot container">
        <p className="foot__say">Read the chain, not our word for it.</p>
        <p className="foot__colophon">No trackers, no cookies. This page asks public nodes of BNB Smart Chain testnet and sends nothing. The season ran on {day(season.date)} with test money. <a href={`${REPO}/blob/main/docs/EVIDENCE.md`}>All the evidence</a> · <a href={REPO}>Source code</a></p>
      </footer>
    </>
  );
}
