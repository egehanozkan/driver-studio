import React, { useEffect, useRef } from "react";
import type { GGDiagramData, ThemeMode } from "../../types/telemetry";

interface GGCircleChartProps {
  data: GGDiagramData | null;
  theme: ThemeMode;
  size?: number;
}

function getCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export const GGCircleChart: React.FC<GGCircleChartProps> = ({ data, theme, size = 340 }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const bg = getCssVar("--bg-panel", "#11161f");
    const grid = getCssVar("--chart-grid", "rgba(148,163,184,0.18)");
    const axis = getCssVar("--chart-axis", "#8b9bb4");
    const refColor = getCssVar("--ref-color", "#00d4ff");
    const compColor = getCssVar("--comp-color", "#ff6b35");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const maxG = 2.5;
    const radius = size / 2 - 28;
    const scale = radius / maxG;

    // Concentric G rings
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.font = "10px JetBrains Mono, Consolas, monospace";
    ctx.fillStyle = axis;
    for (const g of [0.5, 1.0, 1.5, 2.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, g * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(`${g.toFixed(1)}g`, cx + 4, cy - g * scale + 11);
    }

    // Crosshair axes
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    ctx.fillText("ACCEL (+g)", cx - 28, 16);
    ctx.fillText("BRAKE (-g)", cx - 28, size - 8);
    ctx.fillText("L", 8, cy + 3);
    ctx.fillText("R", size - 15, cy + 3);

    if (!data) return;

    const plotPoints = (lat: number[], lng: number[], color: string, alpha: number) => {
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      for (let i = 0; i < lat.length; i++) {
        const px = cx + lat[i] * scale;
        const py = cy - lng[i] * scale;
        ctx.beginPath();
        ctx.arc(px, py, theme === "sunlight-light" ? 2.4 : 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    plotPoints(data.comp_lat_g, data.comp_long_g, compColor, 0.55);
    plotPoints(data.ref_lat_g, data.ref_long_g, refColor, 0.72);
  }, [data, theme, size]);

  return (
    <div
      style={{
        background: "var(--bg-panel)",
        border: "1px solid var(--border-subtle)",
        borderRadius: 8,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      <div
        style={{
          width: "100%",
          padding: "8px 12px",
          background: "var(--bg-panel-elevated)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          justifyContent: "space-between",
          fontSize: 11,
          fontWeight: 700,
        }}
      >
        <span>G-G Friction Circle</span>
        <span className="mono" style={{ display: "flex", gap: 10 }}>
          <span style={{ color: "var(--ref-color)" }}>REF Peak: {data?.ref_peak_g.toFixed(2) ?? "--"}g</span>
          {data && data.comp_peak_g > 0 && (
            <span style={{ color: "var(--comp-color)" }}>CMP Peak: {data.comp_peak_g.toFixed(2)}g</span>
          )}
        </span>
      </div>
      <canvas ref={canvasRef} style={{ width: size, height: size, display: "block" }} />
    </div>
  );
};
