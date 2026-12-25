import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { rules } from "../content/evidence.ts";
import code from "../data/tests.json";
import { CopyButton } from "../ui/copy-button.tsx";

const sources = code as Record<string, string>;

function Code({ text }: { text: string }) {
  return <>{text.split(/(\/\/.*$|\btest_\w+)/m).flatMap((part, i) => {
    // A split with one group and the m flag alternates plain text and matches.
    if (i % 2 === 0) return part;
    return <span key={i} className={part.startsWith("//") ? "c" : "f"}>{part}</span>;
  })}</>;
}

export function Tests() {
  const [at, setAt] = useState(0);
  const rule = rules[at];
  const step = (e: KeyboardEvent) => {
    const d = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (!d) return;
    e.preventDefault();
    const next = (at + d + rules.length) % rules.length;
    setAt(next);
    document.getElementById(`rule-${next}`)?.focus();
  };
  return (
    <div className="rules__grid">
      <div className="rules__list" role="tablist" aria-orientation="vertical" aria-label="Promises" onKeyDown={step} style={{ "--i": at, "--n": rules.length } as CSSProperties}>
        <span className="rules__pill" aria-hidden="true" />
        {rules.map((r, i) => (
          <button key={r.title} type="button" role="tab" id={`rule-${i}`} aria-controls="rule-panel" aria-selected={i === at} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}>{r.title}</button>
        ))}
      </div>
      <div className="proof" role="tabpanel" id="rule-panel" aria-labelledby={`rule-${at}`}>
        <p className="proof__line">{rule.text}</p>
        <pre className="proof__code" tabIndex={0} aria-label={`Test ${rule.tests[0]}`}><code><Code text={sources[rule.tests[0]]} /></code></pre>
        <div className="proof__foot"><span className="fig">{rule.file}</span><CopyButton key={at} text={`FOUNDRY_PROFILE=dev forge test --match-test ${rule.tests[0]}`}>Copy command</CopyButton></div>
      </div>
    </div>
  );
}
