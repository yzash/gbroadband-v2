"use client";

import type { ZoneTile } from "@/lib/queries";

// Sequential propensity color: light → saturated accent.
function propensityColor(p: number): string {
  const t = Math.min(1, Math.max(0, p));
  // interpolate between paper-2 and accent
  const from = [242, 242, 239];
  const to = [30, 111, 255];
  const c = from.map((f, i) => Math.round(f + (to[i] - f) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export function ZoneGrid({
  tiles,
  selectedId,
  onSelect,
}: {
  tiles: ZoneTile[];
  selectedId: number | null;
  onSelect: (t: ZoneTile) => void;
}) {
  const cols = 8;
  const cell = 62;
  const gap = 8;
  const rows = Math.ceil(tiles.length / cols);
  const width = cols * (cell + gap) + gap;
  const height = rows * (cell + gap) + gap;

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ minWidth: 560, maxWidth: width }}
      >
        <defs>
          <pattern
            id="hatch"
            width="6"
            height="6"
            patternTransform="rotate(45)"
            patternUnits="userSpaceOnUse"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke="#C0392B" strokeWidth="1.5" strokeOpacity="0.5" />
          </pattern>
        </defs>
        {tiles.map((t, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = gap + col * (cell + gap);
          const y = gap + row * (cell + gap);
          const isUnserved = t.kind === "unserved";
          const fill = isUnserved ? propensityColor(t.build_propensity) : "#F7F7F5";
          const selected = t.id === selectedId;
          const clickable = isUnserved && t.suppressed !== 1;
          const textColor =
            isUnserved && t.build_propensity > 0.5 ? "#fff" : "var(--ink)";
          return (
            <g
              key={t.id}
              onClick={() => isUnserved && onSelect(t)}
              style={{ cursor: clickable ? "pointer" : isUnserved ? "not-allowed" : "default" }}
            >
              <rect
                x={x}
                y={y}
                width={cell}
                height={cell}
                fill={fill}
                stroke={selected ? "var(--ink)" : "var(--rule)"}
                strokeWidth={selected ? 2 : 1}
              />
              {t.suppressed === 1 && (
                <rect x={x} y={y} width={cell} height={cell} fill="url(#hatch)" stroke="none" />
              )}
              <text
                x={x + 5}
                y={y + 14}
                fontSize="8.5"
                fill={t.kind === "unserved" ? textColor : "var(--muted)"}
                fontFamily="var(--font-jetbrains)"
              >
                {t.code.replace("Z-", "")}
              </text>
              {isUnserved && (
                <text
                  x={x + 5}
                  y={y + cell - 8}
                  fontSize="11"
                  fill={textColor}
                  fontFamily="var(--font-jetbrains)"
                  fontWeight="600"
                >
                  {(t.build_propensity * 100).toFixed(0)}
                </text>
              )}
              {t.suppressed === 1 && (
                <circle cx={x + cell - 8} cy={y + 8} r="4" fill="#C0392B" />
              )}
              <title>
                {t.kind === "unserved"
                  ? t.suppressed === 1
                    ? `${t.code} · ${t.district} — suppressed from sales targeting — active outage`
                    : `${t.code} · ${t.district} — propensity ${(t.build_propensity * 100).toFixed(0)}, rank #${t.rank}`
                  : `${t.code} · ${t.district} — served`}
              </title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
