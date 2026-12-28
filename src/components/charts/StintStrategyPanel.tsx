import React, { useEffect, useMemo, useRef, useState } from "react";
import { Fuel, TrendingUp } from "lucide-react";
import { computeStintFuelStrategy } from "../../lib/stintStrategy";
import type { LapSummary, ThemeMode } from "../../types/telemetry";

interface StintStrategyPanelProps {
  laps: LapSummary[];
  theme: ThemeMode;
}

function getCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

function fmtLap(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = sec - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(3)}`;
}

export const StintStrategyPanel: React.FC<StintStrategyPanelProps> = ({ laps, theme }) => {
  const [fuelStartKg, setFuelStartKg] = useState(55);
  const [burnPerLapKg, setBurnPerLapKg] = useState(2.35);
  const [raceLaps, setRaceLaps] = useState(28);
  const [reserveKg, setReserveKg] = useState(3.0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const result = useMemo(
    () =>
      computeStintFuelStrategy({
        laps,
        fuelStartKg,
        burnPerLapKg,
        raceLaps,
        reserveKg,
      }),
    [laps, fuelStartKg, burnPerLapKg, raceLaps, reserveKg],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(280, Math.floor(rect.width));
    const h = 230;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const bg = getCssVar("--bg-panel", "#11161f");
    const grid = getCssVar("--chart-grid", "rgba(148,163,184,0.16)");
    const axis = getCssVar("--chart-axis", "#8b9bb4");
    const refColor = getCssVar("--ref-color", "#00d4ff");
    const warnColor = getCssVar("--warn", "#f59e0b");
    const gainColor = getCssVar("--delta-gain", "#22c55e");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (result.flyingLaps.length === 0) {
      ctx.fillStyle = axis;
      ctx.font = "12px Inter, Segoe UI, sans-serif";
      ctx.fillText("Load a session with flying laps to plot stint pace degradation.", 16, h / 2);
      return;
    }

    const padL = 62;
    const padR = 20;
    const padT = 18;
    const padB = 30;
    const drawW = w - padL - padR;
    const drawH = h - padT - padB;

    const minLap = Math.min(...result.flyingLaps.map((l) => l.lap_number));
    const maxLap = Math.max(...result.flyingLaps.map((l) => l.lap_number));
    const lapSpan = Math.max(1, maxLap - minLap);

    const minT = Math.min(...result.flyingLaps.map((l) => l.lap_time_s)) - 0.5;
    const maxT = Math.max(...result.flyingLaps.map((l) => l.lap_time_s)) + 0.5;
    const tSpan = Math.max(0.5, maxT - minT);

    const xOf = (lapNum: number) => padL + ((lapNum - minLap) / lapSpan) * drawW;
    const yOf = (t: number) => padT + drawH - ((t - minT) / tSpan) * drawH;

    // Horizontal grid
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.font = "10px JetBrains Mono, Consolas, monospace";
    ctx.fillStyle = axis;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (drawH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + drawW, y);
      ctx.stroke();
      const val = maxT - (tSpan * i) / 4;
      ctx.fillText(fmtLap(val), 6, y + 3);
    }

    // Linear regression trendline
    if (result.flyingLaps.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(xOf(minLap), yOf(result.slopeInterceptS + result.degradationSecPerLap * minLap));
      ctx.lineTo(xOf(maxLap), yOf(result.slopeInterceptS + result.degradationSecPerLap * maxLap));
      ctx.strokeStyle = warnColor;
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Pace curve
    ctx.beginPath();
    result.flyingLaps.forEach((l, idx) => {
      const px = xOf(l.lap_number);
      const py = yOf(l.lap_time_s);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = refColor;
    ctx.lineWidth = theme === "sunlight-light" ? 2.6 : 2.1;
    ctx.stroke();

    // Points + X labels
    result.flyingLaps.forEach((l) => {
      const px = xOf(l.lap_number);
      const py = yOf(l.lap_time_s);
      const isBest = Math.abs(l.lap_time_s - result.bestLapTimeS) < 1e-4;
      ctx.beginPath();
      ctx.arc(px, py, isBest ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = isBest ? gainColor : refColor;
      ctx.fill();
      ctx.fillStyle = axis;
      ctx.fillText(`L${l.lap_number}`, px - 7, h - 10);
    });
  }, [result, theme]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Live Strategy KPI Row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
        {[
          { label: "Max Stint Laps (w/ Reserve)", val: `${result.maxStintLaps} laps`, color: "var(--accent)" },
          { label: "Recommended Pit Window", val: `Lap ${result.pitWindowLap}`, color: "var(--warn)" },
          {
            label: "Race Fuel Margin",
            val: `${result.fuelDeltaKg >= 0 ? "+" : ""}${result.fuelDeltaKg.toFixed(1)} kg`,
            color: result.fuelDeltaKg >= 0 ? "var(--delta-gain)" : "var(--delta-loss)",
          },
          {
            label: "Target Fuel-Save Rate",
            val: `${result.fuelSaveTargetKgPerLap.toFixed(2)} kg/lap`,
            color: "var(--text-primary)",
          },
        ].map((k) => (
          <div key={k.label} style={cardStyle}>
            <div style={{ padding: "10px 12px" }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)" }}>{k.label.toUpperCase()}</div>
              <div className="mono" style={{ fontSize: 16, fontWeight: 800, color: k.color, marginTop: 3 }}>
                {k.val}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Fuel Calculator Controls */}
      <section style={cardStyle}>
        <div style={cardHeaderStyle}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Fuel size={14} style={{ color: "var(--accent)" }} /> FIA Fuel &amp; Energy Strategy Calculator
          </span>
          <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
            Total Required: {result.totalFuelRequiredKg.toFixed(1)} kg (incl. {reserveKg.toFixed(1)} kg reserve)
          </span>
        </div>
        <div style={{ padding: 12, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
          <NumField label="Start Fuel Load [kg]" value={fuelStartKg} step={1} onChange={setFuelStartKg} />
          <NumField label="Burn Rate [kg/lap]" value={burnPerLapKg} step={0.05} onChange={setBurnPerLapKg} />
          <NumField label="Race Distance [laps]" value={raceLaps} step={1} onChange={setRaceLaps} />
          <NumField label="FIA Sample Reserve [kg]" value={reserveKg} step={0.5} onChange={setReserveKg} />
        </div>
      </section>

      {/* Stint Degradation Trend */}
      <section style={cardStyle}>
        <div style={cardHeaderStyle}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <TrendingUp size={14} style={{ color: "var(--accent)" }} /> Stint Pace Progression &amp; Degradation Trend
          </span>
          <span className="mono" style={{ fontSize: 10, color: "var(--warn)" }}>
            Trend: {result.degradationSecPerLap >= 0 ? "+" : ""}
            {result.degradationSecPerLap.toFixed(3)} s/lap · Avg: {fmtLap(result.avgLapTimeS)}
          </span>
        </div>
        <canvas ref={canvasRef} style={{ width: "100%", height: 230, display: "block" }} />
      </section>
    </div>
  );
};

const NumField: React.FC<{
  label: string;
  value: number;
  step: number;
  onChange: (v: number) => void;
}> = ({ label, value, step, onChange }) => (
  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11 }}>
    <span style={{ color: "var(--text-secondary)", fontWeight: 600 }}>{label}</span>
    <input
      className="mono"
      type="number"
      step={step}
      value={value}
      onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      style={{
        padding: "6px 8px",
        background: "var(--bg-input)",
        color: "var(--text-primary)",
        border: "1px solid var(--border-strong)",
        borderRadius: 5,
        fontSize: 12,
      }}
    />
  </label>
);

const cardStyle: React.CSSProperties = {
  background: "var(--bg-panel)",
  border: "1px solid var(--border-subtle)",
  borderRadius: 8,
  overflow: "hidden",
};

const cardHeaderStyle: React.CSSProperties = {
  padding: "8px 12px",
  background: "var(--bg-panel-elevated)",
  borderBottom: "1px solid var(--border-subtle)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  fontSize: 11,
  fontWeight: 700,
};
