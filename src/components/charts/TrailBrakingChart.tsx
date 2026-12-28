import React, { useEffect, useRef } from "react";
import type { ThemeMode, TrailBrakingData } from "../../types/telemetry";

interface TrailBrakingChartProps {
  data: TrailBrakingData | null;
  theme: ThemeMode;
  width?: number;
  height?: number;
}

function getCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export const TrailBrakingChart: React.FC<TrailBrakingChartProps> = ({
  data,
  theme,
  width = 360,
  height = 290,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const bg = getCssVar("--bg-panel", "#11161f");
    const grid = getCssVar("--chart-grid", "rgba(148,163,184,0.16)");
    const axis = getCssVar("--chart-axis", "#8b9bb4");
    const refColor = getCssVar("--ref-color", "#00d4ff");
    const compColor = getCssVar("--comp-color", "#ff6b35");
    const gainColor = getCssVar("--delta-gain", "#22c55e");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const padL = 44;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const drawW = width - padL - padR;
    const drawH = height - padT - padB;
    const maxLat = 2.4;
    const maxBrk = 120;

    // Ideal trail-braking release guide triangle
    ctx.beginPath();
    ctx.moveTo(padL, padT + drawH * 0.12);
    ctx.lineTo(padL + drawW * 0.85, padT + drawH);
    ctx.strokeStyle = gainColor;
    ctx.globalAlpha = 0.35;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Grid lines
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
      ctx.fillText(`${Math.round(maxBrk * (1 - i / 4))}`, 10, y + 3);
    }

    for (let i = 0; i <= 4; i++) {
      const x = padL + (drawW * i) / 4;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + drawH);
      ctx.stroke();
      ctx.fillText(`${((maxLat * i) / 4).toFixed(1)}g`, x - 10, height - 10);
    }

    ctx.fillText("Brake (bar)", padL + 4, padT + 10);
    ctx.fillText("|Lat G| →", width - 62, height - 10);

    if (!data) return;

    const plot = (lat: number[], brk: number[], color: string, alpha: number) => {
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      for (let i = 0; i < lat.length; i++) {
        const px = padL + Math.min(1, lat[i] / maxLat) * drawW;
        const py = padT + drawH - Math.min(1, brk[i] / maxBrk) * drawH;
        ctx.beginPath();
        ctx.arc(px, py, theme === "sunlight-light" ? 2.6 : 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    plot(data.compAbsLatG, data.compBrakeBar, compColor, 0.55);
    plot(data.refAbsLatG, data.refBrakeBar, refColor, 0.78);
  }, [data, theme, width, height]);

  return (
    <div
      style={{
        background: "var(--bg-panel)",
        border: "1px solid var(--border-subtle)",
        borderRadius: 8,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          padding: "8px 12px",
          background: "var(--bg-panel-elevated)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 11,
          fontWeight: 700,
        }}
      >
        <span>Trail Braking Envelope (Brake vs |Lat G|)</span>
        <span className="mono" style={{ fontSize: 10, color: "var(--ref-color)" }}>
          Peak: {data?.refPeakBrake.toFixed(0) ?? "--"} bar · Overlap: {data?.refOverlapPct.toFixed(1) ?? "--"}%
        </span>
      </div>
      <canvas ref={canvasRef} style={{ width, height, display: "block" }} />
      <div
        style={{
          padding: "6px 12px",
          borderTop: "1px solid var(--border-subtle)",
          fontSize: 10,
          color: "var(--text-muted)",
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <span>Dashed green = ideal progressive release line</span>
        {data && data.compAbsLatG.length > 0 && (
          <span className="mono" style={{ color: "var(--comp-color)" }}>
            CMP Overlap: {data.compOverlapPct.toFixed(1)}%
          </span>
        )}
      </div>
    </div>
  );
};
