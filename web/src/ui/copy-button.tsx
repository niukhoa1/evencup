import { useState } from "react";

export function CopyButton({ text, children }: { text: string; children: string }) {
  const [said, setSaid] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setSaid("Copied"); } catch { setSaid("Select and copy"); }
    setTimeout(() => setSaid(""), 2500);
  };
  return <button className="btn btn--stock btn--small copy" type="button" onClick={copy}><span aria-live="polite">{said || children}</span></button>;
}
