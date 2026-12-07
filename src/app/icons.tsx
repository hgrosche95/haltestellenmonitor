/**
 * Eine gemeinsame Symbolsprache für Wand und Küche:
 * Linien-Symbole, 24er-Raster, 2 px Strich, runde Enden.
 */

type P = { className?: string };

function Svg({ className, children, w = 2 }: P & { children: React.ReactNode; w?: number }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={w}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function PendantIcon(p: P) {
  return (
    <Svg {...p}>
      <path d="M12 3v5" />
      <path d="M5 15a7 7 0 0 1 14 0z" />
      <path d="M10 18h4" />
    </Svg>
  );
}

export function StripIcon(p: P) {
  return (
    <Svg {...p}>
      <rect x="3" y="9" width="18" height="6" rx="2" />
      <path d="M7 12h.01M12 12h.01M17 12h.01" />
    </Svg>
  );
}

/** Lampe passend zum Namen (LED-Leiste oder Hängelampe) */
export function LampIcon({ name, ...p }: P & { name: string }) {
  return /led|leiste|strip/i.test(name) ? <StripIcon {...p} /> : <PendantIcon {...p} />;
}

export function RadiatorIcon(p: P) {
  return (
    <Svg {...p}>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7.5 6v12M12 6v12M16.5 6v12M5 20v1M19 20v1" />
    </Svg>
  );
}

export function DishIcon(p: P) {
  return (
    <Svg {...p}>
      <rect x="4" y="3" width="16" height="18" rx="2.5" />
      <path d="M4 8h16M7.5 5.5h.01M10.5 5.5h.01" />
      <circle cx="12" cy="14.5" r="3.2" />
    </Svg>
  );
}

export function WindowIcon(p: P) {
  return (
    <Svg {...p}>
      <rect x="5" y="3" width="14" height="18" rx="1.5" />
      <path d="M12 3v18M5 12h14" />
    </Svg>
  );
}

export function DropIcon(p: P) {
  return (
    <Svg {...p}>
      <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
    </Svg>
  );
}

export function PrevIcon(p: P) {
  return (
    <Svg {...p} w={2.4}>
      <path d="M6 5v14M18 6l-9 6 9 6z" />
    </Svg>
  );
}

export function NextIcon(p: P) {
  return (
    <Svg {...p} w={2.4}>
      <path d="M18 5v14M6 6l9 6-9 6z" />
    </Svg>
  );
}

export function ScheduleIcon(p: P) {
  return (
    <Svg {...p}>
      <path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <path d="M4 4v4h4M12 8v4l3 2" />
    </Svg>
  );
}
