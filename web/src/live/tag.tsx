/** Says where the figures beside it come from: asked just now, or written down earlier. Hidden, but still in its place, when the chain did not answer. */
export const Tag = ({ live = false, off = false }: { live?: boolean; off?: boolean }) => <span className={`tag ${live ? "tag--live" : ""} ${off ? "tag--off" : ""}`}>{live ? "Live" : "Recorded"}</span>;
