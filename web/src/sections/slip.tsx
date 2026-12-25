import { useState } from "react";
import { Cup } from "../ui/cup.tsx";

const CHARITIES = ["Clinic", "Food bank", "Refugee project"];

/** The one example on the page that opens the cup from the start: it is the family's own. */
export function Slip() {
  const [on, setOn] = useState([true, true, true]);
  const offers = on.filter(Boolean).length;
  const paid = Math.min(offers, 2) as 0 | 1 | 2;
  return (
    <div className="slip">
      <fieldset className="slip__taps">
        <legend>Who offers 100 this month?</legend>
        {CHARITIES.map((name, i) => (
          <button key={name} type="button" role="switch" aria-checked={on[i]} className="tap" onClick={() => setOn(on.map((v, k) => (k === i ? !v : v)))}>
            <span>{name}</span><span className="tap__track" aria-hidden="true"><span /></span>
          </button>
        ))}
      </fieldset>
      <div className="slip__cup">
        <svg className="spouts" viewBox="0 0 76 30" aria-hidden="true">
          {on.map((v, i) => (
            <g key={i} className={v ? "is-on" : ""} transform={`translate(${14 + i * 15} 0)`}>
              <rect x="2.6" y="8" width="1.8" height="32" /><path d="M0 0h7v6.5a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 0 6.5Z" />
            </g>
          ))}
        </svg>
        <Cup open units={paid} lid={false} label={`A glass cup with ${paid * 100} of 200`} />
        <p role="status">{offers === 3 ? "Three offers. The cup still stops at its line." : offers === 0 ? "No offers. Nothing is paid." : `${offers === 1 ? "One offer" : "Two offers"}, ${paid * 100} paid.`}</p>
      </div>
      <div className="paper">
        <p className="paper__head"><span>Payout slip</span><span className="fig">Card 41</span></p>
        <p className="paper__sum"><span className="fig">{paid * 100}</span> test dollars</p>
        <dl>
          <div><dt>Month</dt><dd>January, example</dd></div>
          <div><dt>Most this card can get</dt><dd className="fig">200</dd></div>
          <div><dt>Charities told about each other</dt><dd>none</dd></div>
        </dl>
        <p className="paper__foot">You decide who sees this slip. A charity that reads the amount can sometimes tell whether another one helped.</p>
      </div>
    </div>
  );
}
