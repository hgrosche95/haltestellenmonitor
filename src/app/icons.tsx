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

/** Wetter nach WMO-Code (Open-Meteo): Sonne, Wolke mit Sonne, Wolke, Nebel, Regen, Schnee, Gewitter */
export function WeatherIcon({ code, ...p }: P & { code: number }) {
  const cloud = <path d="M7 18h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 11.5 3.25 3.25 0 0 0 7 18z" />;
  const cls = `w-wx ${p.className ?? ""}`;
  if (code === 0)
    return (
      <Svg className={`${cls} sun`}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </Svg>
    );
  if (code <= 2)
    return (
      <Svg className={`${cls} part`}>
        <path className="w-wx-sun" d="M8 3v1.2M3.6 4.8l.9.9M2 9.2h1.2M10.3 6.4a3.2 3.2 0 0 0-5 3.4" />
        <path d="M8.5 19h9a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 8.4 13 3 3 0 0 0 8.5 19z" />
      </Svg>
    );
  if (code === 45 || code === 48)
    return (
      <Svg className={cls}>
        <path d="M4 9h16M3 13h18M5 17h14" />
      </Svg>
    );
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return (
      <Svg className={cls}>
        <path d="M7 15h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 8.5 3.25 3.25 0 0 0 7 15z" />
        <path d="M8 19h.01M12 20h.01M16 19h.01M10 22h.01M14 22h.01" strokeWidth={3} />
      </Svg>
    );
  if (code >= 51)
    return (
      <Svg className={`${cls} wet`}>
        <path d="M7 15h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 8.5 3.25 3.25 0 0 0 7 15z" />
        <path className="w-wx-drops" d={code >= 95 ? "M12 16l-2 4h3l-2 3" : "M8 18l-1 3M12 18l-1 3M16 18l-1 3"} />
      </Svg>
    );
  return <Svg className={cls}>{cloud}</Svg>;
}
