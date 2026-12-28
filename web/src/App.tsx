import type { CSSProperties } from "react";
import broken from "./data/broken.json";
import live from "./data/live.json";
import season from "./data/season.json";
import { gas, gasCap, largestClose, listNoise, path, readers, testCount } from "./content/evidence.ts";
import { practice } from "./send/config.ts";
import { Demo } from "./sections/demo.tsx";
import { Live } from "./sections/live.tsx";
import { Slip } from "./sections/slip.tsx";
import { Tests } from "./sections/tests.tsx";
import { TwoMonths } from "./sections/two-months.tsx";
import { CopyButton } from "./ui/copy-button.tsx";
import { Cup, CupDefs, Mark } from "./ui/cup.tsx";
import { day, figure } from "./ui/format.ts";

const COMMANDS = `git submodule update --init
cd contracts
npm ci --legacy-peer-deps --ignore-scripts
FOUNDRY_PROFILE=dev forge test`;

const fullSettle = season.record.find((r) => r.title === "Settle")!.gas;

const month = [
  { who: "Each charity", title: "Sends a sealed list", text: "One yes or no for every one of 64 cards. All 64 are sent, so the length says nothing.", cup: { marked: true } },
  { who: "The contract", title: "Adds without opening", text: "It adds the sealed lists and stops every card at its public limit.", cup: {} },
  { who: "The vault", title: "Pays out 9,600", text: "The same public amount every month, whether 0 or 64 families were helped.", cup: {} },
  { who: "The payout operator", title: "Opens the final amounts", text: "It sees what each card gets, not who gave, and pays the families.", cup: { open: true, units: 2 as const } },
  { who: "Anyone, at the end", title: "Settles the season", text: "The sponsor gets its advance back. Charities get back only what was set aside for months that did not run.", cup: { open: true, units: 0 as const } },
];

export function App() {
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <CupDefs />
      <header className="nav container" id="top">
        <a className="brand" href="#top" aria-label="Evencup, home"><Mark /><span>Evencup</span></a>
        <nav aria-label="Page">
          <a className="nav__more" href="#month">How it works</a>
          <a className="nav__more" href="#tests">Tests</a>
          <a className="nav__live" href="./live/">Live data</a>
          <a className={practice ? "nav__more" : ""} href="#open">Who can open what</a>
          {practice && <a href="./send/">Send a list</a>}
        </nav>
      </header>

      <main id="main">
        <section className="hero container">
          <h1>Try to find out who helped.</h1>
          <div className="hero__row">
            <div className="hero__say">
              <p className="lead">Evencup lets several charities top up the same family to a fair amount. None is told who else helped.</p>
              <p className="caption">A whole season ran on BNB testnet. <a href="./live/">See who can open the amounts</a>{practice && <>, or <a href="./send/">send a sealed list</a></>}</p>
            </div>
            <div className="hero__actions">
              <a className="btn btn--ink" href="#try">See if you can tell</a>
              <a className="btn btn--stock" href="#open">Who can open what</a>
            </div>
          </div>
          <TwoMonths />
        </section>

        <section className="try container" id="try">
          <div className="split-head">
            <h2>Can you tell who helped?</h2>
            <p className="lead">You are the clinic. For twelve of your families, you get your own list and the public record.</p>
          </div>
          <Demo />
        </section>

        <section className="month container" id="month">
          <div className="split-head">
            <h2>One month, five steps</h2>
            <p className="lead">A clinic, a food bank and a refugee project share a list of numbered cards. No names.</p>
          </div>
          <ol className="steps">
            {month.map((s) => (
              <li key={s.title}><Cup {...s.cup} /><p className="steps__who">{s.who}</p><h3>{s.title}</h3><p>{s.text}</p></li>
            ))}
          </ol>
        </section>

        <section className="family" id="family">
          <div className="container">
            <div className="split-head">
              <h2>The family needs no wallet and no app</h2>
              <p className="lead">It gets a slip with one amount. Turn the offers on and off: the cup never goes over its line.</p>
            </div>
            <Slip />
          </div>
        </section>

        <section className="rules container" id="tests">
          <h2>Each promise has a test that can fail</h2>
          <Tests />
        </section>

        <section className="broken container" id="evidence">
          <div className="broken__head">
            <h2 className="broken__say">We broke the contracts on purpose in {broken.breakages} ways. The tests noticed {broken.noticed === broken.breakages ? "all" : ""} {broken.noticed}.</h2>
            <p className="lead">Unbroken, all <span className="fig">{testCount}</span> tests pass. They check the logic and the access rights on Zama’s local mock. The real encryption ran on the public testnet.</p>
          </div>
          <details className="ways">
            <summary>Read the {broken.breakages} ways</summary>
            <ol>{broken.what.map((what) => <li key={what}>{what}</li>)}</ol>
            <p className="caption">Run them again with <code className="fig">node breakages/run.mjs</code> in the contracts folder, with Node.js 24.2 or newer.</p>
          </details>
          <div className="gas">
            <table>
              <caption>What each step costs, in gas, with 64 cards. The chain allows {figure(gasCap)} in one transaction.</caption>
              <thead><tr><th scope="col">Step</th><th scope="col" className="r">Nobody else helps</th><th scope="col" className="r">All three help</th><th scope="col" className="gas__bar">Share of what the chain allows</th></tr></thead>
              <tbody>
                {gas.map((g) => (
                  <tr key={g.key} className={g.key === "close" ? "is-key" : ""}>
                    <th scope="row">{g.step}</th><td className="fig r">{figure(g.alone)}</td><td className="fig r">{figure(g.shared)}</td>
                    <td className="gas__bar"><span className="gas__track" style={{ "--s": g.alone / gasCap } as CSSProperties} /><span className="visually-hidden">{Math.round((g.alone / gasCap) * 100)}%</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="caption">Measured on 25 December 2026 on a local copy of BNB Smart Chain testnet, with Zama’s deployed contracts. The first of three lists is shown. Between the two runs a list differs by at most {listNoise} gas, about 0.001%, because random zero bytes in a sealed list cost less. The largest season, five charities, closes for {figure(largestClose)}. Settling costs {figure(fullSettle)} after three full months, because then only the sponsor gets money back.</p>
          </div>
        </section>

        <section className="live container" id="live">
          <Live />
        </section>

        <section className="open" id="open">
          <div className="container open__grid">
            <div className="open__head">
              <h2>Who can open what</h2>
              <p className="caption">One test walks through every sealed value of a whole season and checks who may open it: <code className="fig">test_completeListOfReadRights</code></p>
            </div>
            <table className="rights">
              <thead><tr><th scope="col">Who</th><th scope="col">Can open</th><th scope="col">Cannot open</th></tr></thead>
              <tbody>
                {readers.map((r) => (
                  <tr key={r.who}><th scope="row">{r.who}</th><td><Cup open units={2} className="cup--mini" /><span>{r.opens}</span></td><td><Cup className="cup--mini" /><span>{r.sealed}</span></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="path" id="path">
          <div className="container">
            <h2>The path to mainnet</h2>
            <dl className="path__rows">{path.map((p) => <div key={p.title}><dt>{p.title}</dt><dd>{p.text}</dd></div>)}</dl>
          </div>
        </section>

        <section className="run container" id="run">
          <div className="run__do">
            <h2>Run it yourself</h2>
            <p className="lead">You need Foundry and Node.js.</p>
            <div className="cmd"><pre tabIndex={0} aria-label="Commands"><code>{COMMANDS}</code></pre><CopyButton text={COMMANDS}>Copy commands</CopyButton></div>
          </div>
          <div className="faq">
            <details><summary>Is it running anywhere?</summary><p>One season ran on BNB Smart Chain testnet on {day(live.date)} and is finished. <a href="#live">See what each side could open</a>. This page only shows records and sends nothing to a chain. <a href="./live/">The live data page</a> reads the chain in your browser.{practice && <> To send a list to a practice season, use <a href="./send/">the send page</a>.</>}</p></details>
            <details><summary>How do I know the answers of the test were fixed?</summary><p>The page shows a hash of the answers before you choose, and your browser checks it afterwards. The answers are a file of this page, so it works without a server.</p></details>
            <details><summary>Why not publish the exact total?</summary><p>Add one card and watch the total. If it does not move, that family has already reached its limit through others. A test shows this leak: <code className="fig">test_control_exactTotalsWouldGiveItAway</code></p></details>
            <details><summary>Why does this run on a chain?</summary><p>Everybody can read the rules and no charity can change them. Charities can send their lists at different times, and the limit and the payment happen in one place.</p></details>
            <details><summary>What is it built with?</summary><p>The Zama Protocol, which computes on encrypted values, for BNB Smart Chain testnet. It is an entry to the BNB Privacy Hackathon.</p></details>
          </div>
        </section>
      </main>

      <footer className="foot container">
        <p className="foot__say">The contracts give no charity an answer about who else helped.</p>
        <p className="foot__colophon">Live on BNB Smart Chain testnet. Every family, charity and card here is an example. MIT licence. No trackers, no cookies. <a href="https://github.com/niukhoa1/evencup">Source code</a></p>
      </footer>
    </>
  );
}
