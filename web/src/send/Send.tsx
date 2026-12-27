import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { CupDefs, Mark } from "../ui/cup.tsx";
import { figure, short } from "../ui/format.ts";
import { Cards } from "./cards.tsx";
import { CARDS, EXPLORER, practice, SEATS } from "./config.ts";
import { explain } from "./problem.ts";
import { count, someCards, start, step, tooMany, type Sealed, type Step } from "./state.ts";
import { watchWallets, type Wallet } from "./wallets.ts";

const REPO = "https://github.com/niukhoa1/evencup";
const FAUCET = "https://www.bnbchain.org/en/testnet-faucet";
// Both are large and are fetched when they are needed. A failed download is tried again.
const sealing = () => import("./seal.ts");
const chaining = () => import("./chain.ts");
const below = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n; // 64 divides 2^32; smaller n lean by less than one in 10^8

const Tx = ({ hash, children }: { hash: string; children: ReactNode }) => <a href={`${EXPLORER}/tx/${hash}`} rel="noreferrer">{children}</a>;

/** Seconds since the step began, so that a long wait is seen to move. */
function Seconds({ of }: { of: Step }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const began = performance.now();
    setS(0);
    const timer = setInterval(() => setS(Math.floor((performance.now() - began) / 1000)), 500);
    return () => clearInterval(timer);
  }, [of]);
  return <span className="fig" aria-hidden="true">{s} s</span>;
}

/** What has been done, what runs now and what comes next. */
function Doing({ now, rows }: { now: number; rows: string[] }) {
  return (
    <ol className="doing">
      {rows.map((row, i) => <li key={row} className={i < now ? "is-done" : i === now ? "is-now" : ""} aria-current={i === now ? "step" : undefined}>{row}{i < now && <span className="visually-hidden"> (done)</span>}</li>)}
    </ol>
  );
}

function Leaves({ sealed }: { sealed: Sealed }) {
  return (
    <details className="leaves">
      <summary>See what the chain will get</summary>
      <div className="leaves__scroll" tabIndex={0} role="group" aria-label="The sealed list">
        <table>
          <thead><tr><th scope="col">Card</th><th scope="col">Sealed yes or no</th></tr></thead>
          <tbody>{sealed.ticks.map((t, card) => <tr key={card}><th scope="row" className="fig">{card}</th><td className="fig" title={t}>{short(t, 12, 8)}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="caption">And {figure((sealed.proof.length - 2) / 2)} bytes that prove Zama’s network checked these 64 sealed answers. To check them it got the encrypted list, not your ticks.</p>
    </details>
  );
}

export function Send() {
  const [state, act] = useReducer(step, undefined, start);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const used = useRef<Wallet>(undefined);
  const side = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const { step: at, ticks, sealed, receipt } = state;
  const n = count(ticks);

  const focusHeading = () => {
    const heading = side.current?.querySelector<HTMLElement>("h2");
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "nearest" }); // on a phone the panel is below the cards
  };

  useEffect(() => watchWallets(setWallets), []);
  // The panel changes under the button that was pressed, so the keyboard goes to its new heading.
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    focusHeading();
  }, [at]);
  // Leaving in the middle of a transaction would lose its number.
  useEffect(() => {
    if (at !== "wallet" && at !== "network") return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [at]);

  const warm = () => { sealing().then((m) => m.warm()).catch(() => {}); chaining().catch(() => {}); };
  const go: typeof act = (action) => { moveFocus.current = true; act(action); };

  const seal = async () => {
    go({ type: "seal" });
    let done: Sealed;
    try {
      done = await (await sealing()).seal(ticks);
    } catch (e) {
      return go({ type: "failed", error: explain(e, "The list could not be sealed. Check your connection or reload the page, then try again. Nothing was sent.") });
    }
    go({ type: "sealed", sealed: done });
    try {
      await (await chaining()).check(done);
      go({ type: "checked" });
    } catch (e) {
      go({ type: "failed", error: explain(e, "The contract could not be asked. Check your connection or reload the page, then seal the list again. Nothing was sent.") });
    }
  };

  const wait = async (hash: `0x${string}`, from: `0x${string}`) => {
    const chain = await chaining();
    try {
      go({ type: "sent", receipt: await chain.arrived(hash, from) });
    } catch (e) {
      const error = explain(e, "The network could not be asked. The list may still arrive; look again in a moment.");
      go(e instanceof chain.Lost ? { type: "lost", error } : { type: "failed", error });
    }
  };
  const sender = useRef<`0x${string}`>(undefined);
  const send = async (wallet: Wallet) => {
    used.current = wallet;
    go({ type: "send" });
    try {
      const { hash, from } = await (await chaining()).send(wallet.provider, sealed!);
      sender.current = from;
      go({ type: "hash", hash });
      await wait(hash, from);
    } catch (e) {
      go({ type: "failed", error: explain(e, "The wallet could not send the list. Nothing was sent.") });
    }
  };
  const lookAgain = () => { focusHeading(); act({ type: "hash", hash: state.hash! }); void wait(state.hash!, sender.current!); };

  const open = async () => {
    go({ type: "open" });
    try {
      const wallet = await (await chaining()).sameWallet(used.current!.provider, receipt!.from);
      go({ type: "opened", counts: await (await sealing()).open(receipt!.answer, wallet) });
    } catch (e) {
      go({ type: "failed", error: explain(e, "Zama could not open the answer yet. Wait a minute, then ask again.", "You said no in your wallet, so the answer stays sealed.") });
    }
  };

  const problem = state.error && <p className="side__error" role="alert">{state.error}</p>;
  const shut = at !== "pick" && at !== "seal";

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <CupDefs />
      <header className="nav container">
        <a className="brand" href="../" aria-label="Evencup, home"><Mark /><span>Evencup</span></a>
        <nav aria-label="Page"><a href="../#open">Who can open what</a></nav>
      </header>

      <main id="main" className="send container">
        <div className="split-head">
          <h1>Send a sealed list</h1>
          <p className="lead">You are the clinic. Tick the families you want to help. Your browser seals all 64 answers, and one transaction sends them to BNB Smart Chain testnet.</p>
        </div>

        <div className="bench">
          <div className="bench__bar send__bar">
            <p>{shut ? <>Sealed: all <span className="fig">{CARDS}</span> cards look the same</> : <><span className="fig">{n}</span> of <span className="fig">{SEATS}</span> seats used</>}</p>
            {at === "pick" && (
              <div>
                <button className="btn btn--stock btn--small" type="button" onClick={() => { act({ type: "ticks", ticks: someCards(20, below) }); warm(); }}>Tick 20 at random</button>
                <button className="btn btn--stock btn--small" type="button" disabled={!n} onClick={() => act({ type: "ticks", ticks: ticks.map(() => false) })}>Clear</button>
              </div>
            )}
          </div>

          <div className="bench__main">
            <Cards ticks={ticks} sealed={shut} locked={at !== "pick"} onTick={(card) => { act({ type: "tick", card }); warm(); }} />

            <div className="side send__side" ref={side}>
              {at === "pick" && (
                <>
                  <h2 tabIndex={-1}>Choose your families</h2>
                  <p>Each tick offers one unit of 100 to that card this month. The chain only gets sealed answers.</p>
                  <dl className="side__facts">
                    <div><dt>Families ticked</dt><dd className="fig">{n}</dd></div>
                    <div><dt>Your offer this month</dt><dd className="fig">{figure(n * 100)}</dd></div>
                    <div><dt>Sealed answers sent, always</dt><dd className="fig">{CARDS}</dd></div>
                  </dl>
                  {tooMany(ticks) && <p className="side__note" role="status">That is {n - SEATS} more than your seats. You can still send it. The contract will not accept the list, and only the wallet that sent it can open the answer that says so.</p>}
                  {problem}
                  <div className="side__end"><button className={`btn ${n ? "btn--ink" : "btn--stock"} btn--wide`} type="button" onClick={seal}>{n ? "Seal my list" : "Seal an empty list"}</button></div>
                  <p className="side__hint">No wallet is needed for this step. To send the list afterwards, use a browser with a wallet and a little test BNB.</p>
                </>
              )}

              {(at === "seal" || at === "check") && (
                <>
                  <h2 tabIndex={-1}>Sealing your list</h2>
                  <p>This can take up to a minute. Your ticks stay in this tab. Only sealed values leave it.</p>
                  <Doing now={at === "seal" ? 0 : 1} rows={["Seal 64 answers here, and let Zama check the proof", "Let the contract check the sealed list"]} />
                  <p className="side__wait"><Seconds of="seal" /></p>
                </>
              )}

              {at === "sealed" && sealed && (
                <>
                  <h2 tabIndex={-1}>Your sealed list is ready to send</h2>
                  <p>The contract checked the sealed values and the proof just now. Nothing has been sent yet.</p>
                  <Leaves sealed={sealed} />
                  {problem}
                  <div className="side__end side__end--stack">
                    {wallets.map((w) => <button key={w.id} className="btn btn--ink" type="button" onClick={() => send(w)}>Send with {w.name}</button>)}
                    {!wallets.length && <p className="side__note">To send it, open this page in a browser with a wallet such as MetaMask, holding a little test BNB.</p>}
                    <button className="btn btn--stock" type="button" onClick={() => go({ type: "again" })}>Change my list</button>
                  </div>
                  <p className="side__hint">The fee is about 0.001 test BNB, which has no value. <a href={FAUCET} rel="noreferrer">Get test BNB</a></p>
                </>
              )}

              {(at === "wallet" || at === "network") && (
                <>
                  <h2 tabIndex={-1}>{at === "wallet" ? "Confirm in your wallet" : "Waiting for the network"}</h2>
                  <p>{at === "wallet" ? "Your wallet asks you to connect, then to send one transaction on BNB Smart Chain testnet." : "Your list is on its way. It usually takes a few seconds."}</p>
                  <Doing now={at === "wallet" ? 0 : 1} rows={["You confirm in your wallet", "The network puts the list in a block"]} />
                  {at === "network" && !state.error && <p className="side__wait"><Seconds of="network" /></p>}
                  {state.hash && <p className="side__wait"><Tx hash={state.hash}>See the transaction</Tx></p>}
                  {problem}
                  {at === "network" && state.error && <div className="side__end side__end--stack">
                    <button className="btn btn--ink" type="button" onClick={lookAgain}>Look again</button>
                    <button className="btn btn--stock" type="button" onClick={() => go({ type: "again" })}>Make a new list</button>
                  </div>}
                </>
              )}

              {(at === "sent" || at === "open" || at === "opened") && receipt && (
                <>
                  <h2 tabIndex={-1}>{at === "opened" ? (state.counts ? "Your list was accepted" : "Your list was not accepted") : at === "open" ? "Opening your answer" : "Your list is on the chain"}</h2>
                  <p>{at === "opened"
                    ? (state.counts ? `It stayed within ${SEATS} seats. It counts until somebody sends a newer valid list. Only this wallet can open the answer.` : `It had more than ${SEATS} ticks, so the contract kept the last valid list instead. Only this wallet can open the answer.`)
                    : at === "open" ? "Sign in your wallet if it asks. Then Zama opens this one answer. It can take a minute."
                    : "Everybody can see that this wallet sent a list. Your ticks and their number stay sealed."}</p>
                  <dl className="side__facts">
                    <div><dt>Transaction</dt><dd className="fig"><Tx hash={receipt.hash}>{short(receipt.hash)}</Tx></dd></div>
                    <div><dt>Block</dt><dd className="fig">{figure(receipt.block)}</dd></div>
                    <div><dt>Month</dt><dd className="fig">{receipt.round}</dd></div>
                    <div><dt>Gas</dt><dd className="fig">{figure(receipt.gas)}</dd></div>
                    <div><dt>Accepted?</dt><dd className={at === "opened" ? "" : "is-sealed"}>{at === "opened" ? (state.counts ? "Yes" : "No") : "Sealed for you"}</dd></div>
                  </dl>
                  {problem}
                  {at === "open" ? <p className="side__wait"><Seconds of="open" /></p> : (
                    <div className="side__end side__end--stack">
                      {at === "sent" && <button className="btn btn--ink" type="button" onClick={open}>Open my answer</button>}
                      <button className="btn btn--stock" type="button" onClick={() => go({ type: "again" })}>Make another list</button>
                    </div>
                  )}
                  {at === "sent" && <p className="side__hint">Your wallet asks for a signature. It is free and is no transaction. Opening can take a minute.</p>}
                </>
              )}
            </div>
          </div>

          <p className="visually-hidden" role="status">{at === "pick" ? `${n} of ${SEATS} seats used` : ""}</p>

          <div className="bench__foot">
            <p className="bench__note">
              This is a practice season that anybody may use. The cards are examples and stand for no real family. The clinic’s seat is shared here, and the last valid list of the month counts. Nobody has the key of the payout operator here, so the amounts stay sealed too. In a real season the charity’s own wallet holds the seat.
              {practice && <> <a href={`${EXPLORER}/address/${practice.season}`} rel="noreferrer">See the season contract</a></>}
            </p>
          </div>
        </div>
      </main>

      <footer className="foot container">
        <p className="foot__say">The contract adds up sealed lists without opening one.</p>
        <p className="foot__colophon">No trackers, no cookies. This page talks to Zama’s testnet service and to public nodes of BNB Smart Chain testnet and Ethereum testnet. Test money only. <a href={REPO}>Source code</a></p>
      </footer>
    </>
  );
}
