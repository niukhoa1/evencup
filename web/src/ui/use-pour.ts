import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

/** Full tilt after this many pixels of dragging, in any direction away from the start. */
const TRAVEL = 120;
const ENOUGH = 0.8;

export type PourPhase = "ready" | "tilting" | "pouring" | "done";

/**
 * The pour: drag the jug until it is tilted far enough and let go, or press it, or use Enter or Space.
 * Letting go too early puts the jug back. `tilt` is 0 to 1 and only drives the drawing.
 */
export function usePour(onPoured: () => void, pourMs = 900) {
  const [phase, setPhase] = useState<PourPhase>("ready");
  const [tilt, showTilt] = useState(0);
  /** The same value, up to date even when the last move has not been drawn yet. */
  const latest = useRef(0);
  const setTilt = useCallback((t: number) => { latest.current = t; showTilt(t); }, []);
  const start = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  const moved = useRef(false);
  const running = useRef(false);

  const pour = useCallback(() => {
    if (running.current) return;
    running.current = true;
    setTilt(1);
    setPhase("pouring");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      setPhase("done");
      setTilt(0);
      onPoured();
    }, calm ? 120 : pourMs);
  }, [onPoured, pourMs, setTilt]);

  const release = (e: PointerEvent<HTMLElement>) => {
    if (start.current?.id !== e.pointerId) return;
    start.current = undefined;
    if (running.current) return;
    if (latest.current >= ENOUGH) return pour();
    setTilt(0);
    setPhase("ready");
  };

  return {
    phase,
    tilt,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0 || running.current) return;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        moved.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (start.current?.id !== e.pointerId || running.current) return;
        const distance = Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y);
        if (distance < 6 && !moved.current) return;
        moved.current = true;
        setPhase("tilting");
        setTilt(Math.min(1, distance / TRAVEL));
      },
      onPointerUp: release,
      onPointerCancel: (e: PointerEvent<HTMLElement>) => {
        if (start.current?.id !== e.pointerId) return;
        start.current = undefined;
        moved.current = false;
        if (!running.current) { setTilt(0); setPhase("ready"); }
      },
      // A drag ends in a click too. Only a press without a drag, a key or assistive technology pours here.
      onClick: (e: MouseEvent<HTMLElement>) => {
        const dragged = moved.current && e.detail !== 0;
        moved.current = false;
        if (dragged) return;
        pour();
      },
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (e.key === "Escape") { setTilt(0); setPhase((p) => (p === "tilting" ? "ready" : p)); } },
    },
  };
}
