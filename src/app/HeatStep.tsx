import { useEffect, useRef } from "react";

/** Kurzer Tipp oder fortlaufende Schritte bis zum Loslassen. */
export function HeatStep({ step, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { step: () => void }) {
  const latest = useRef(step);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const repeated = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => { latest.current = step; }, [step]);
  useEffect(() => {
    window.addEventListener("blur", stop);
    return () => { stop(); window.removeEventListener("blur", stop); };
  }, []);
  return <button {...props} type="button" style={{touchAction:"none", userSelect:"none"}}
    onContextMenu={e => e.preventDefault()}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 0) return;
      const button = e.currentTarget;
      button.setPointerCapture(e.pointerId);
      repeated.current = false;
      stop();
      const repeat = () => {
        if (button.disabled || !button.hasPointerCapture(e.pointerId)) return;
        repeated.current = true;
        latest.current();
        timer.current = setTimeout(repeat, 155);
      };
      timer.current = setTimeout(repeat, 380);
    }}
    onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onClick={e => { if (!repeated.current || e.detail === 0) step(); }}
  />;
}
