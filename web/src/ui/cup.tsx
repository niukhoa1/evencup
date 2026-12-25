import type { CSSProperties } from "react";

const VESSEL = "M7 15 10 47Q12 66 28 66H36Q52 66 54 47L57 15Z";
const EAR = "M56 23H60Q72 23 72 35Q72 49 58 49H53.6L54.3 43.6H58Q66.4 43.6 66.4 35Q66.4 28.4 60 28.4H55.6Z";

interface Props {
  /** Glass when open, covered when not. The level is only drawn in a glass cup. */
  open?: boolean;
  units?: 0 | 1 | 2;
  /** The clinic's own mark on the rim: "I poured here". */
  marked?: boolean;
  /** Without a lid the cup can be poured into. */
  lid?: boolean;
  /** Position in a group, for a short stagger. */
  index?: number;
  label?: string;
  className?: string;
}

/** The one drawing of the site. Every state of a card is a state of this cup. */
export function Cup({ open = false, units = 0, marked = false, lid = true, index = 0, label, className = "" }: Props) {
  return (
    <svg
      className={`cup ${open ? "is-open" : ""} ${marked ? "is-marked" : ""} ${lid ? "" : "is-lidless"} ${className}`}
      viewBox="0 0 76 70"
      data-units={open ? units : undefined}
      style={{ "--i": index } as CSSProperties}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path className="cup__glass" d={EAR} />
      <g clipPath="url(#vessel)">
        <rect className="cup__u cup__u--1" x="6" y="46" width="52" height="21" />
        <rect className="cup__u cup__u--2" x="6" y="27" width="52" height="19" />
      </g>
      <path className="cup__glass" d={VESSEL} />
      <path className="cup__shine" d="M13.4 30 14.6 41" />
      <g className="cup__cover">
        <path className="cup__body" d={EAR} />
        <path className="cup__body" d={VESSEL} />
      </g>
      <path className="cup__line" d="M8.4 27H55.6" />
      <rect className="cup__mark" x="15" y="13" width="6" height="10" rx="1.6" />
      <rect className="cup__lid cup__top" x="2" y="9" width="60" height="6" rx="3" />
    </svg>
  );
}

/** Shapes that every cup refers to. Rendered once. */
export const CupDefs = () => (
  <svg className="defs" aria-hidden="true" width="0" height="0">
    <defs>
      <clipPath id="vessel"><path d={VESSEL} /></clipPath>
      <linearGradient id="cover" x1="0" x2="1">
        <stop offset="0" className="stop-lit" /><stop offset=".45" className="stop-mid" /><stop offset="1" className="stop-shade" />
      </linearGradient>
    </defs>
  </svg>
);

export const Mark = () => (
  <svg viewBox="4 10 72 60" width="30" height="25" aria-hidden="true">
    <path className="brand__cup" d={EAR + VESSEL} />
    <path className="brand__line" d="M9 29H55" />
  </svg>
);
