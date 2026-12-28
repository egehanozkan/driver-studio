import React, { useEffect, useRef } from "react";
import type { DamperChannelHist, ThemeMode } from "../../types/telemetry";

interface DamperHistogramChartProps {
  hist: DamperChannelHist;
  theme: ThemeMode;
}

function getCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export const DamperHistogramChart: React.FC<DamperHistogramChartProps> = ({ hist, theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = 165;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const bg = getCssVar("--bg-panel", "#11161f");
    const grid = getCssVar("--chart-grid", "rgba(148,163,184,0.14)");
    const axis = getCssVar("--chart-axis", "#8b9bb4");
    const bumpColor = theme === "sunlight-light" ? "#0047b3" : "#00d4ff";
    const rebColor = theme === "sunlight-light" ? "#c83200" : "#ff6b35";

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const padL = 32;
    const padR = 12;
    const padT = 12;
    const padB = 24;
    const drawW = w - padL - padR;
    const drawH = h - padT - padB;
    const maxPct = Math.max(10, ...hist.bin_percents);

    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.font = "9px JetBrains Mono, Consolas, monospace";
    ctx.fillStyle = axis;

    // Horizontal grid
    for (let i = 0; i <= 3; i++) {
      const y = padT + (drawH * i) / 3;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + drawW, y);
      ctx.stroke();
      ctx.fillText(`${(maxPct * (1 - i / 3)).toFixed(0)}%`, 4, y + 3);
    }

    const n = hist.bin_percents.length;
    const barW = drawW / n;
    for (let i = 0; i < n; i++) {
      const pct = hist.bin_percents[i];
      const center = hist.bin_centers[i];
      const bh = (pct / maxPct) * drawH;
      const x = padL + i * barW + 1;
      const y = padT + drawH - bh;
      ctx.fillStyle = center >= 0 ? bumpColor : rebColor;
      ctx.fillRect(x, y, Math.max(2, barW - 2), bh);
    }

    // Center zero line
    ctx.strokeStyle = axis;
    ctx.beginPath();
    ctx.moveTo(padL + drawW / 2, padT);
    ctx.lineTo(padL + drawW / 2, padT + drawH);
    ctx.stroke();

    ctx.fillStyle = axis;
    ctx.fillText("-300 (Reb)", padL, h - 7);
    ctx.fillText("0 mm/s", padL + drawW / 2 - 16, h - 7);
    ctx.fillText("+300 (Bump)", padL + drawW - 58, h - 7);
  }, [hist, theme]);

  return (
    <div
      style={{
        background: "var(--bg-panel)",
        border: "1px solid var(--border-subtle)",
        borderRadius: 8,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "7px 10px",
          background: "var(--bg-panel-elevated)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          justifyContent: "space-between",
          fontSize: 11,
          fontWeight: 700,
        }}
      >
        <span>{hist.label}</span>
        <span className="mono" style={{ fontSize: 10, color: "var(--text-secondary)" }}>
          LS B/R: {hist.ls_bump_pct.toFixed(1)}% / {hist.ls_rebound_pct.toFixed(1)}% · HS B/R:{" "}
          {hist.hs_bump_pct.toFixed(1)}% / {hist.hs_rebound_pct.toFixed(1)}%
        </span>
      </div>
      <canvas ref={canvasRef} style={{ width: "100%", height: 165, display: "block" }} />
    </div>
  );
};
