import { useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import answersUrl from "../data/answers.json?url";
import seasonData from "../data/season.json";
import { guessingGives, matchesCommitment, score, truth, verdict } from "../game/game.ts";
import { guessed, newPlay, overall, play, ready } from "../game/play.ts";
import type { Answers, Guess, Season } from "../game/types.ts";
import { Cup } from "../ui/cup.tsx";
import { figure, short } from "../ui/format.ts";
import { Segmented } from "../ui/segmented.tsx";
import { usePour } from "../ui/use-pour.ts";

const season = seasonData as Season;
const NAME: Record<Guess, string> = { "only-us": "Only us", "someone-else": "Others too" };
/** The answers are a separate file. It is requested when the visitor opens the cups, not before. */
const loadAnswers = async (month: number): Promise<Answers> => {
  const response = await fetch(answersUrl);
  if (!response.ok) throw new Error(`Answers: ${response.status}`);
  return (await response.json())[month];
};

const closing = season.months.map((m) => season.record.find((r) => r.month === m.month && r.title === "Close month")!.gas);

export function Demo() {
  const [state, act] = useReducer(play, undefined, () => newPlay(season.months.length));
  const [view, setView] = useState<"sealed" | "list">("sealed");
  const [family, setFamily] = useState(0);
  const [answers, setAnswers] = useState<Record<number, Answers>>({});
  const side = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string>(undefined);
  const onScreen = useRef(state.month);
  onScreen.current = state.month;

  const month = season.months[state.month];
  const now = state.months[state.month];
  const known = now.phase === "opened" ? answers[state.month] : undefined;
  const right = known && truth(known);
  const list = view === "list" && known;

  // Moves the keyboard to the next useful control after the panel changed, and only then.
  useEffect(() => {
    if (!focusNext.current) return;
    side.current?.querySelector<HTMLElement>(focusNext.current)?.focus({ preventScroll: true });
    focusNext.current = undefined;
  });

  const goTo = (index: number) => {
    act({ type: "month", month: index });
    setView("sealed");
    setFamily(Math.max(0, state.months[index].guesses.findIndex((g) => !g)));
  };
  const choose = (guess: Guess) => {
    act({ type: "guess", family, guess });
    const open = now.guesses.map((g, i) => (g || i === family ? -1 : i)).filter((i) => i >= 0);
    if (open.length) setFamily(open.find((i) => i > family) ?? open[0]);
    else focusNext.current = "[data-open]";
  };
  const fill = () => {
    const bits = crypto.getRandomValues(new Uint8Array(12));
    now.guesses.forEach((g, i) => { if (!g) act({ type: "guess", family: i, guess: bits[i] & 1 ? "someone-else" : "only-us" }); });
    focusNext.current = "[data-open]";
  };
  const open = async () => {
    const at = state.month;
    act({ type: "check" });
    try {
      const a = await loadAnswers(at);
      const hashMatches = await matchesCommitment(season.months[at], a);
      setAnswers((all) => ({ ...all, [at]: a }));
      if (onScreen.current === at) focusNext.current = "[data-result]";
      act({ type: "opened", month: at, right: score(now.guesses, a), hashMatches });
    } catch {
      if (onScreen.current === at) focusNext.current = "[data-open]";
      act({ type: "failed", month: at });
    }
  };

  return (
    <div className="bench">
      <div className="bench__bar">
        <Segmented label="Month" value={state.month} onChange={goTo}
          options={season.months.map((m, i) => ({ value: i, label: `Month ${m.month}` }))} />
        <Segmented label="Way of working" value={list ? "list" : "sealed"} onChange={setView} describedBy="list-why"
          options={[{ value: "sealed", label: "With Evencup" }, { value: "list", label: "On a shared list", disabled: !known }]} />
      </div>

      <div className="bench__main">
        <ul className="tiles" aria-label={`The clinic's twelve cards in month ${month.month}`}>
          {month.asked.map((card, i) => {
            const guess = now.guesses[i];
            const hit = right && guess === right[i];
            const paid = right ? (right[i] === "someone-else" ? 200 : 100) : undefined;
            return (
              <li key={card}>
                <button type="button" className={`tile ${hit && !list ? "is-right" : ""}`} disabled={!state.poured || !!right || now.phase === "checking"}
                  aria-current={state.poured && !right && i === family} onClick={() => setFamily(i)} style={{ "--i": i } as CSSProperties}>
                  <Cup marked={state.poured} open={!!right} units={paid === 200 ? 2 : paid === 100 ? 1 : 0} index={i} />
                  <span className="tile__n fig"><span className="visually-hidden">Card </span>{card}</span>
                  <span className="tile__pick">{list ? paid : <>{right && <Sign ok={!!hit} />}{guess ? NAME[guess] : <span className="visually-hidden">no answer yet</span>}</>}</span>
                  {right && !list && <span className="visually-hidden">{hit ? "right" : "not right"}, paid {paid}</span>}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="side" ref={side}>
          {!state.poured ? (
            <Pour onPoured={() => { act({ type: "pour" }); focusNext.current = "[data-guess]"; }} />
          ) : list ? (
            <>
              <h3 data-list tabIndex={-1}>What a shared list tells everyone on it</h3>
              <table className="shared">
                <thead><tr><th scope="col">Card</th><th scope="col">Food bank</th><th scope="col">Refugee project</th></tr></thead>
                <tbody>{month.asked.map((card) => (
                  <tr key={card}><th scope="row" className="fig">{card}</th><Helps yes={known.foodBank.includes(card)} /><Helps yes={known.refugeeProject.includes(card)} /></tr>
                ))}</tbody>
              </table>
              <p className="side__check">Nothing to guess: 12 of 12, for every charity that can read it.</p>
            </>
          ) : known ? (
            <>
              <p className="score" data-result tabIndex={-1}>{now.right} of 12</p>
              <p>{verdict(now.right!)}</p>
              <Curve right={now.right!} />
              <p className="side__check">
                {now.hashMatches ? "Your browser checked the hash: these answers were fixed before you chose." : "The hash does not match. Do not trust this result."}
              </p>
              <Overall state={state} />
              <div className="side__end">
                {state.months.some((m) => m.phase !== "opened") && (
                  <button className="btn btn--ink" type="button" onClick={() => { goTo(state.months.findIndex((m) => m.phase !== "opened")); focusNext.current = "[data-guess]"; }}>
                    Try month {state.months.findIndex((m) => m.phase !== "opened") + 1}
                  </button>
                )}
                <button className="btn btn--stock" type="button" onClick={() => { setView("list"); focusNext.current = "[data-list]"; }}>See the shared list</button>
              </div>
            </>
          ) : (
            <>
              <h3 id="card">Card {month.asked[family]}</h3>
              <dl className="side__facts">
                <div><dt>You gave</dt><dd className="fig">100</dd></div>
                <div><dt>Limit</dt><dd className="fig">200</dd></div>
                <div><dt>Your list</dt><dd>accepted</dd></div>
                <div><dt>Amount paid</dt><dd className="fig is-sealed" title={month.sealedAmounts[month.asked[family]]}>{short(month.sealedAmounts[month.asked[family]], 12, 0)}</dd></div>
              </dl>
              <p className="side__ask" id="ask">Who helped this family?</p>
              <div className="choices" role="group" aria-labelledby="card ask">
                {(["only-us", "someone-else"] as const).map((g) => (
                  <button key={g} className="btn btn--stock" type="button" data-guess={g} aria-pressed={now.guesses[family] === g}
                    disabled={now.phase === "checking"} onClick={() => choose(g)}>{g === "only-us" ? "Only us" : "Someone else too"}</button>
                ))}
              </div>
              <div className="side__next">
                {ready(now) ? (
                  <button className="btn btn--ink btn--wide" type="button" data-open onClick={open} disabled={now.phase === "checking"}>
                    {now.phase === "checking" ? "Checking the hash" : "Open the cups"}
                  </button>
                ) : (
                  <><span><span className="fig">{guessed(now)}</span> of <span className="fig">12</span> answered</span>
                    <button className="link" type="button" onClick={fill}>Fill the rest at random</button></>
                )}
              </div>
              {now.phase === "failed" && <p className="side__error" role="alert">The answers could not be loaded. Check your connection, then open the cups again.</p>}
            </>
          )}
        </div>
      </div>

      <p className="visually-hidden" role="status">
        {now.phase === "opened" ? `Month ${month.month} is open: ${now.right} of 12 right.` : state.poured ? `${guessed(now)} of 12 answered.${ready(now) ? "" : ` Card ${month.asked[family]}.`}` : ""}
      </p>

      <div className="bench__foot">
        <p><span>Answers fixed before you start, SHA-256</span> <code className="fig" title={month.commitment}>{short(month.commitment, 14, 14)}</code></p>
        <details className="public">
          <summary>This month’s public record</summary>
          <div className="public__scroll">
          <table>
            <thead className="visually-hidden"><tr><th scope="col">Step</th><th scope="col">Sent by</th><th scope="col">Gas</th></tr></thead>
            <tbody>
              {season.record.filter((r) => r.month === month.month).map((r, i) => (
                <tr key={i}><th scope="row">{r.title}</th><td>{r.from}</td><td className="fig r">{figure(r.gas)} gas</td></tr>
              ))}
              <tr><th scope="row">Amount withdrawn</th><td>Public</td><td className="fig r">{figure(season.withdrawal)}</td></tr>
            </tbody>
          </table>
          </div>
          <p className="caption">{month.month < season.months.length
            ? "Months 1 and 2 have different lists and close at exactly the same gas. Only the first lists of a season cost more to send."
            : `The last month costs ${figure(closing[2] - closing[0])} more gas to close, because the contract also stores that the season is finished. That follows from the month, not from the lists.`}</p>
        </details>
        <p className="bench__note">
          <span id="list-why">{known ? "" : "The shared list opens after your answers, because it gives them away. "}</span>
          Three months recorded on a local copy of BNB Smart Chain testnet, with invented families. A fair coin per family set each answer, which a real month would not do. Sealed values cannot be opened on this copy, so “accepted” and the opened amounts are worked out from the invented lists.
        </p>
      </div>
    </div>
  );
}

function Pour({ onPoured }: { onPoured: () => void }) {
  const { phase, tilt, handlers } = usePour(onPoured);
  return (
    <>
      <h3>Pour your 100 into each cup</h3>
      <p>You can pour. You cannot see the level.</p>
      <button className="pour" type="button" data-phase={phase} aria-label="Pour your 100 into all twelve cups" style={{ "--pull": tilt } as CSSProperties} {...handlers}>
        <Cup lid={false} className="pour__cup" />
        <span className="pour__stream" />
        <svg className="pour__measure" viewBox="0 0 46 60" aria-hidden="true">
          <path className="m-tea" d="M5.4 20 9 52Q9.6 56 14 56H32Q36.4 56 37 52L40.6 20Z" />
          <path className="m-glass" d="M3 4 9 52Q9.6 56 14 56H32Q36.4 56 37 52L43 4Z" />
        </svg>
      </button>
      <p className="side__hint">Drag the measure over the cup, or press it.</p>
    </>
  );
}

const Sign = ({ ok }: { ok: boolean }) => (
  <svg viewBox="0 0 16 16" aria-hidden="true"><path d={ok ? "M3 8.5 6.5 12 13 4.5" : "M4 4 12 12M12 4 4 12"} /></svg>
);
const Helps = ({ yes }: { yes: boolean }) => <td className={yes ? "is-yes" : ""}>{yes ? "helps" : "no"}</td>;

function Overall({ state }: { state: ReturnType<typeof newPlay> }) {
  const sum = overall(state);
  if (sum.months < 2) return null;
  const around = sum.of / 2;
  const band = sum.of === 36 ? 6 : 5;
  return (
    <p className="side__check">
      {sum.months} months together: {sum.right} of {sum.of}. Guessing lands between {around - band} and {around + band} about{" "}
      {Math.round(guessingGives(around - band, around + band, sum.of) * 100)}% of the time.
    </p>
  );
}

/** How often pure guessing gives each score. The bars are computed, not drawn by hand. */
function Curve({ right }: { right: number }) {
  const chance = Array.from({ length: 13 }, (_, k) => guessingGives(k, k));
  const top = Math.max(...chance);
  return (
    <svg className="curve" viewBox="0 0 338 112" role="img" aria-label={`How often pure guessing gives each score from 0 to 12. Most often 6. You had ${right}.`}>
      {chance.map((p, k) => {
        const h = Math.max(2, (p / top) * 86), x = k * 26, you = k === right;
        return (
          <g key={k} className={you ? "is-you" : k > 2 && k < 10 ? "is-mid" : ""}>
            <rect x={x} y={88 - h} width="24" height={h} rx="3" /><text x={x + 12} y="106" textAnchor="middle">{k}</text>
          </g>
        );
      })}
    </svg>
  );
}
