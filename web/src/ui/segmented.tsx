import { useRef, type CSSProperties, type KeyboardEvent } from "react";

interface Option<T> { value: T; label: string; disabled?: boolean }
interface Props<T> { label: string; options: Option<T>[]; value: T; onChange: (value: T) => void; describedBy?: string }

/** A radio group with one pill that moves to the chosen option. */
export function Segmented<T extends string | number>({ label, options, value, onChange, describedBy }: Props<T>) {
  const group = useRef<HTMLDivElement>(null);
  const at = options.findIndex((o) => o.value === value);
  const step = (e: KeyboardEvent) => {
    const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    if (!d) return;
    e.preventDefault();
    let next = at;
    do next = (next + d + options.length) % options.length; while (options[next].disabled);
    onChange(options[next].value);
    group.current?.querySelectorAll("button")[next].focus();
  };
  return (
    <div ref={group} className="seg" role="radiogroup" aria-label={label} aria-describedby={describedBy} onKeyDown={step}
      style={{ "--n": options.length, "--i": at } as CSSProperties}>
      <span className="seg__pill" aria-hidden="true" />
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={i === at} tabIndex={i === at ? 0 : -1} disabled={o.disabled} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
