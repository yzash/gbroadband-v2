"use client";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Line,
  ComposedChart,
  ReferenceArea,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import type { TelemetryPoint } from "@/lib/queries";
import { clockTime } from "@/lib/format";

export function TelemetrySparkline({
  telemetry,
  baselineLatency,
  baselineLoss,
}: {
  telemetry: TelemetryPoint[];
  baselineLatency: number;
  baselineLoss: number;
}) {
  // Downsample to ~120 points for a crisp sparkline over 14 days.
  const step = Math.max(1, Math.floor(telemetry.length / 168));
  const data = telemetry
    .filter((_, i) => i % step === 0)
    .map((t) => ({
      ts: t.ts,
      latency: t.latency_ms,
      loss: t.packet_loss_pct,
      label: clockTime(t.ts),
    }));

  const latBandLow = baselineLatency * 0.85;
  const latBandHigh = baselineLatency * 1.35;
  const maxLat = Math.max(...data.map((d) => d.latency), latBandHigh) * 1.05;
  const maxLoss = Math.max(...data.map((d) => d.loss), baselineLoss + 2) * 1.1;

  return (
    <div className="space-y-3">
      <div>
        <div className="mono mb-1 flex items-center justify-between text-[10px] text-muted">
          <span>LATENCY (ms) · 14 DAYS</span>
          <span>baseline {baselineLatency.toFixed(0)} ms</span>
        </div>
        <div className="h-24 w-full border hairline bg-paper px-1 py-1">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <ReferenceArea
                y1={latBandLow}
                y2={latBandHigh}
                fill="#0A7C53"
                fillOpacity={0.08}
                strokeOpacity={0}
              />
              <XAxis dataKey="ts" hide />
              <YAxis domain={[0, maxLat]} hide />
              <Tooltip content={<TelemetryTooltip unit="ms" />} />
              <Line
                type="monotone"
                dataKey="latency"
                stroke="#1E6FFF"
                strokeWidth={1.4}
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div>
        <div className="mono mb-1 flex items-center justify-between text-[10px] text-muted">
          <span>PACKET LOSS (%)</span>
          <span>baseline {baselineLoss.toFixed(1)}%</span>
        </div>
        <div className="h-16 w-full border hairline bg-paper px-1 py-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <XAxis dataKey="ts" hide />
              <YAxis domain={[0, maxLoss]} hide />
              <Tooltip content={<TelemetryTooltip unit="%" />} />
              <Area
                type="monotone"
                dataKey="loss"
                stroke="#C0392B"
                strokeWidth={1.2}
                fill="#C0392B"
                fillOpacity={0.1}
                dot={false}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function TelemetryTooltip({
  active,
  payload,
  unit,
}: {
  active?: boolean;
  payload?: { value: number; payload: { ts: string } }[];
  unit: string;
}) {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0];
  return (
    <div className="mono border hairline bg-white px-2 py-1 text-[10px]">
      <div className="text-muted">
        {new Date(p.payload.ts).toLocaleString("en-PH", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </div>
      <div className="tnum">
        {p.value.toFixed(1)} {unit}
      </div>
    </div>
  );
}
