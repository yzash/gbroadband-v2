"use client";

import { useEffect, useState } from "react";
import type { CabinetDetail } from "@/lib/queries";
import { Drawer } from "./Drawer";
import { StatusPill, Skeleton, SectionLabel } from "./ui";
import { FixTypeChip } from "./FixTypeChip";
import { num } from "@/lib/format";

export function CabinetDrawer({
  cabinetId,
  onClose,
  onSelectLine,
  onPropose,
}: {
  cabinetId: number;
  onClose: () => void;
  onSelectLine: (lineId: number) => void;
  onPropose: (cabinetId: number) => void;
}) {
  const [detail, setDetail] = useState<CabinetDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(`/api/cabinet/${cabinetId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (alive) {
          setDetail(d);
          setLoading(false);
        }
      })
      .catch(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [cabinetId]);

  return (
    <Drawer
      title={detail ? `Cabinet ${detail.code}` : "Cabinet"}
      subtitle={detail ? `${detail.zone_code} · ${detail.district}` : undefined}
      onClose={onClose}
      width="max-w-2xl"
    >
      {loading || !detail ? (
        <div className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-x-6 border hairline bg-paper p-4">
            <Stat label="Active lines" value={num(detail.active_lines)} />
            <Stat label="Capacity" value={num(detail.capacity)} />
            <Stat
              label="Degraded now"
              value={num(detail.degraded_count)}
              tone={detail.degraded_count > 0 ? "warn" : undefined}
            />
          </div>

          {/* SVG zone mini-grid */}
          <div>
            <SectionLabel>ZONE CABINET GRID · {detail.zone_code}</SectionLabel>
            <div className="border hairline bg-white p-4">
              <ZoneMiniGrid cabinets={detail.zoneCabinets} />
              <div className="mono mt-3 flex gap-4 text-[10px] text-muted">
                <Legend color="var(--ok)" label="healthy" />
                <Legend color="var(--warn)" label="degraded" />
                <Legend color="var(--accent)" label="selected" outline />
              </div>
            </div>
          </div>

          {/* Grouped lines */}
          <div>
            <SectionLabel>LINES ON THIS CABINET · {num(detail.lines.length)}</SectionLabel>
            <div className="max-h-72 overflow-y-auto border hairline">
              <table className="w-full text-xs">
                <tbody>
                  {detail.lines.map((l, i) => (
                    <tr
                      key={l.line_id}
                      className={`cursor-pointer border-b hairline hover:bg-paper ${i % 2 ? "bg-[#fcfcfb]" : "bg-white"}`}
                      onClick={() => onSelectLine(l.line_id)}
                    >
                      <td className="px-3 py-2 mono tnum">{l.account_masked}</td>
                      <td className="px-3 py-2">
                        {l.vip === 1 && <StatusPill label="VIP" tone="ok" />}
                      </td>
                      <td className="px-3 py-2 mono tnum">{l.composite.toFixed(2)}</td>
                      <td className="px-3 py-2">
                        {l.degraded ? <FixTypeChip fixType={l.fix_type_pred} /> : <span className="text-muted">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {detail.degraded_count > 0 && (
            <div className="sticky bottom-0 -mx-6 border-t hairline bg-white px-6 py-3">
              <button
                onClick={() => onPropose(detail.cabinet_id)}
                className="w-full bg-ink py-2.5 text-sm font-medium text-white hover:bg-black"
              >
                Propose cabinet dispatch →
              </button>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}

function ZoneMiniGrid({ cabinets }: { cabinets: CabinetDetail["zoneCabinets"] }) {
  const cell = 34;
  const gap = 6;
  const cols = Math.max(...cabinets.map((c) => c.lat_grid), 1);
  const rows = Math.max(...cabinets.map((c) => c.lng_grid), 1);
  // Re-pack into a compact grid by index to avoid sparse layouts.
  const width = Math.min(8, cabinets.length) * (cell + gap) + gap;
  const packedRows = Math.ceil(cabinets.length / 8);
  const height = packedRows * (cell + gap) + gap;

  return (
    <svg width="100%" viewBox={`0 0 ${Math.max(width, 60)} ${Math.max(height, 40)}`} className="max-w-full">
      {cabinets.map((c, i) => {
        const col = i % 8;
        const row = Math.floor(i / 8);
        const x = gap + col * (cell + gap);
        const y = gap + row * (cell + gap);
        const fill = c.degraded > 0 ? "var(--warn)" : "var(--ok)";
        return (
          <g key={c.id}>
            <rect
              x={x}
              y={y}
              width={cell}
              height={cell}
              fill={fill}
              fillOpacity={c.degraded > 0 ? 0.18 : 0.1}
              stroke={c.isTarget ? "var(--accent)" : fill}
              strokeWidth={c.isTarget ? 2 : 1}
            >
              <title>{`${c.code} · ${c.degraded} degraded`}</title>
            </rect>
            {c.degraded > 0 && (
              <text
                x={x + cell / 2}
                y={y + cell / 2 + 3}
                textAnchor="middle"
                fontSize="10"
                fill="var(--warn)"
                fontFamily="var(--font-jetbrains)"
              >
                {c.degraded}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function Legend({ color, label, outline }: { color: string; label: string; outline?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="inline-block h-2.5 w-2.5"
        style={outline ? { border: `2px solid ${color}` } : { background: color, opacity: 0.4 }}
      />
      {label}
    </span>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <div>
      <div className="mono text-[10px] tracking-wide text-muted">{label.toUpperCase()}</div>
      <div className="mt-0.5 text-sm mono tnum" style={tone === "warn" ? { color: "var(--warn)" } : undefined}>
        {value}
      </div>
    </div>
  );
}
