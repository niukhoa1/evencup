import { memo, useRef, useState, type PointerEvent } from "react";
import { figure } from "../ui/format.ts";
import { ago, AMOUNTS, CARDS, count, limitOf, MONTHS, QUESTIONS, readers, units, type Reading } from "./facts.ts";
import { Tag } from "./tag.tsx";

const CELL = 8, STEP = 10;
/** One path for all cells that pass the test, so that 1,152 cells are a few dozen elements. */
const squares = (columns: number, is: (card: number) => boolean) => Array.from({ length: CARDS }, (_, c) => (is(c) ? `M${(c % columns) * STEP} ${Math.floor(c / columns) * STEP}h${CELL}v${CELL}h-${CELL}z` : "")).join("");

/** One reader and one month. Drawn twice, with 32 cells in a line and with 16, and the style sheet shows one of them. */
const Block = memo(function Block({ month, may, stamp, order, pick }: { month: number; may?: boolean[]; stamp: number; order: number; pick: number }) {
  return (
    <div className="cells" aria-hidden="true">
      {[32, 16].map((columns) => {
        const size = `0 0 ${columns * STEP - 2} ${(CARDS / columns) * STEP - 2}`;
        return (
          <div key={columns} className={`cells__of cells__of--${columns}`} data-month={month} data-columns={columns}>
            <svg viewBox={size}><use href={`#blank-${columns}`} /></svg>
            {may && <svg key={stamp} className="cells__answers" viewBox={size} style={{ animationDelay: `${order * 45}ms` }}>
              <path className="cells__sealed" d={squares(columns, (c) => !may[c])} /><path className="cells__open" d={squares(columns, (c) => may[c])} />
            </svg>}
            {pick >= 0 && <svg className="cells__pick" viewBox={size}>{["cells__gap", "cells__ring"].map((name) => <rect key={name} className={name} x={(pick % columns) * STEP - 2} y={Math.floor(pick / columns) * STEP - 2} width={CELL + 4} height={CELL + 4} rx="2" />)}</svg>}
          </div>
        );
      })}
    </div>
  );
});

interface Props { reading: Reading | null; state: "reading" | "ready" | "failed"; now: number; onRead: () => void }

/** Six readers, 192 amounts, one answer for each pair. Coral means the same as everywhere on the site: open to view. */
export function Board({ reading, state, now, onRead }: Props) {
  const [pick, setPick] = useState({ month: 0, card: 40 });
  /** A click or a list keeps the amount, so that the mouse can travel to its value. A click on the same square lets go. */
  const held = useRef(false);
  const shown = state === "reading" ? null : reading, at = pick.month * CARDS + pick.card;
  const allowed = shown && readers.filter((_, i) => shown.may[i][at]).map((r) => r.name);

  const choose = (next: typeof pick) => { held.current = true; setPick(next); };
  const point = (e: PointerEvent, press: boolean) => {
    if (held.current && !press) return;
    const block = (e.target as Element).closest<HTMLElement>("[data-month]");
    if (!block) return;
    const box = block.getBoundingClientRect(), columns = Number(block.dataset.columns), lines = CARDS / columns;
    const inside = (n: number, of: number) => Math.min(of - 1, Math.max(0, Math.floor(n * of)));
    const next = { month: Number(block.dataset.month), card: inside((e.clientY - box.top) / box.height, lines) * columns + inside((e.clientX - box.left) / box.width, columns) };
    const same = next.month === pick.month && next.card === pick.card;
    if (press) held.current = !(held.current && same);
    if (!same) setPick(next);
  };

  return (
    <section className={`board ${state === "failed" ? "is-old" : ""}`} aria-labelledby="rights" aria-busy={state === "reading"}>
      <svg className="defs" aria-hidden="true" width="0" height="0"><defs>{[32, 16].map((columns) => <path key={columns} id={`blank-${columns}`} className="cells__unknown" d={squares(columns, () => true)} />)}</defs></svg>
      <div className="board__bar">
        <h2 id="rights">Who can open the amounts? <Tag live off={state === "failed"} /></h2>
        <p className="board__state">
          {state === "reading" ? `Asking ${figure(QUESTIONS)} questions…`
            : !reading ? "The public nodes did not answer."
            : <>{state === "failed" ? "No new answer. Still" : "Read at"} block <span className="fig">{figure(reading.block)}</span>, {ago((now - reading.at) / 1000)}</>}
        </p>
        <button className="btn btn--stock btn--small" type="button" aria-disabled={state === "reading"} onClick={onRead}>{state === "failed" ? "Try again" : "Read again"}</button>
      </div>
      <p className="visually-hidden" role="status">{state === "ready" ? `The chain answered. ${readers.map((r, i) => `${r.name}: ${count(reading!.may[i])} of ${AMOUNTS}`).join(". ")}.` : state === "failed" ? `The public nodes did not answer. ${reading ? `The board still shows block ${figure(reading.block)}.` : "Try again in a moment."}` : ""}</p>

      <table className="board__grid" onPointerMove={(e) => e.pointerType === "mouse" && point(e, false)} onPointerDown={(e) => point(e, true)}>
        <thead><tr><th scope="col">Reader</th>{Array.from({ length: MONTHS }, (_, m) => <th key={m} scope="col">Month {m + 1}</th>)}<th scope="col" className="r">May open</th></tr></thead>
        <tbody>
          {readers.map((r, i) => {
            const all = shown ? count(shown.may[i]) : 0;
            return (
              <tr key={r.name} className={all ? "is-open" : ""}>
                <th scope="row">{r.name}</th>
                {Array.from({ length: MONTHS }, (_, m) => {
                  const may = shown?.may[i].slice(m * CARDS, (m + 1) * CARDS);
                  return (
                    <td key={m}>
                      <span className="visually-hidden">{may ? `${count(may)} of ${CARDS}` : "not read yet"}</span>
                      <Block month={m} may={may} stamp={shown?.at ?? 0} order={i * 2 + m * 3} pick={pick.month === m ? pick.card : -1} />
                    </td>
                  );
                })}
                <td className="board__count r"><strong>{shown ? all : "…"}</strong> of {AMOUNTS}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="board__one">
        <div className="board__picks">
          <label>Month<select aria-label="Month" value={pick.month} onChange={(e) => choose({ ...pick, month: Number(e.target.value) })}>{Array.from({ length: MONTHS }, (_, m) => <option key={m} value={m}>{m + 1}</option>)}</select></label>
          <label>Card<select aria-label="Card" value={pick.card} onChange={(e) => choose({ ...pick, card: Number(e.target.value) })}>{Array.from({ length: CARDS }, (_, c) => <option key={c} value={c}>{c}</option>)}</select></label>
        </div>
        <dl>
          <div className="board__value"><dt>Handle of the sealed amount</dt><dd className="fig">{shown ? shown.sealed[at] : "…"}</dd></div>
          <div><dt>May open it</dt><dd>{allowed ? allowed.join(", ") || "Nobody" : "…"}</dd></div>
          <div><dt>What the operator opened</dt><dd>{units[pick.month][pick.card] * 100} <span>of at most {limitOf(pick.card)} test dollars, recorded</span></dd></div>
        </dl>
      </div>
      <ul className="board__key" aria-hidden="true"><li className="is-open">may open</li><li>may not</li><li className="board__hint">Click a square to keep it</li></ul>
    </section>
  );
}
