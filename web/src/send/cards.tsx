import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Cup } from "../ui/cup.tsx";

const MOVES: Record<string, (at: number, columns: number) => number> = {
  ArrowRight: (at) => at + 1, ArrowLeft: (at) => at - 1, ArrowDown: (at, c) => at + c, ArrowUp: (at, c) => at - c,
  Home: (at, c) => at - (at % c), End: (at, c) => at - (at % c) + c - 1,
};

/** All cards of the season. One stop for the Tab key; the arrow keys move inside. Sealed, every card looks the same. */
export function Cards({ ticks, sealed, locked, onTick }: { ticks: boolean[]; sealed: boolean; locked: boolean; onTick: (card: number) => void }) {
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const move = (e: KeyboardEvent) => {
    const to = MOVES[e.key]?.(at, getComputedStyle(list.current!).gridTemplateColumns.split(" ").length);
    if (to === undefined) return;
    e.preventDefault();
    if (to < 0 || to >= ticks.length) return;
    setAt(to);
    list.current!.querySelectorAll<HTMLElement>("[role=checkbox]")[to].focus();
  };
  return (
    <ul className="cards" ref={list} onKeyDown={move} aria-label={sealed ? "64 sealed cards" : "64 cards to choose from. Use the arrow keys to move."}>
      {ticks.map((ticked, card) => (
        <li key={card}>
          {sealed ? (
            <div className="card"><Cup index={(card >> 3) + (card & 7)} /><span className="card__n fig"><span className="visually-hidden">Card </span>{card}</span></div>
          ) : (
            <button type="button" className="card" role="checkbox" aria-checked={ticked} aria-label={`Card ${card}`} aria-disabled={locked || undefined}
              tabIndex={card === at ? 0 : -1} onFocus={() => setAt(card)} onClick={() => locked || onTick(card)} style={{ "--i": card } as CSSProperties}>
              <Cup marked={ticked} /><span className="card__n fig">{card}</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
