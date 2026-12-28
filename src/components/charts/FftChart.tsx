import React, { useEffect, useRef } from "react";
import type { FftSpectrumData, ThemeMode } from "../../types/telemetry";

interface FftChartProps {
  spectrum: FftSpectrumData | null;
  theme: ThemeMode;
  height?: number;
}

function getCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export const FftChart: React.FC<FftChartProps> = ({ spectrum, theme, height = 220 }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const bg = getCssVar("--bg-panel", "#11161f");
    const grid = getCssVar("--chart-grid", "rgba(148,163,184,0.12)");
    const axis = getCssVar("--chart-axis", "#8b9bb4");
    const accent = getCssVar("--accent", "#00d4ff");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (!spectrum || spectrum.freq_hz.length === 0) {
      ctx.fillStyle = axis;
      ctx.font = "12px Inter, Segoe UI, sans-serif";
      ctx.fillText("Select a channel to compute Hann-windowed FFT spectrum.", 16, h / 2);
      return;
    }

    const padL = 48;
    const padR = 16;
    const padT = 16;
    const padB = 28;
    const drawW = w - padL - padR;
    const drawH = h - padT - padB;

    const maxFreq = Math.min(50, spectrum.freq_hz[spectrum.freq_hz.length - 1] || 50);
    const maxMag = Math.max(1e-6, ...spectrum.magnitude);

    // Draw grid lines
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.font = "10px JetBrains Mono, Consolas, monospace";
    ctx.fillStyle = axis;

    for (let i = 0; i <= 5; i++) {
      const f = (maxFreq * i) / 5;
      const x = padL + (f / maxFreq) * drawW;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + drawH);
      ctx.stroke();
      ctx.fillText(`${f.toFixed(0)} Hz`, x - 12, padT + drawH + 16);
    }

    for (let i = 0; i <= 4; i++) {
      const y = padT + (drawH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + drawW, y);
      ctx.stroke();
      const val = maxMag * (1 - i / 4);
      ctx.fillText(val.toFixed(2), 6, y + 3);
    }

    // Draw FFT spectrum fill + curve
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < spectrum.freq_hz.length; i++) {
      const f = spectrum.freq_hz[i];
      if (f > maxFreq) break;
      const x = padL + (f / maxFreq) * drawW;
      const y = padT + drawH - (spectrum.magnitude[i] / maxMag) * drawH;
      if (!started) {
        ctx.moveTo(x, padT + drawH);
        ctx.lineTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.lineTo(padL + drawW, padT + drawH);
    ctx.closePath();
    ctx.fillStyle = theme === "sunlight-light" ? "rgba(0, 85, 204, 0.16)" : "rgba(0, 212, 255, 0.16)";
    ctx.fill();

    ctx.beginPath();
    started = false;
    for (let i = 0; i < spectrum.freq_hz.length; i++) {
      const f = spectrum.freq_hz[i];
      if (f > maxFreq) break;
      const x = padL + (f / maxFreq) * drawW;
      const y = padT + drawH - (spectrum.magnitude[i] / maxMag) * drawH;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = theme === "sunlight-light" ? 2.2 : 1.75;
    ctx.stroke();
  }, [spectrum, theme, height]);

  return (
    <div
      style={{
        background: "var(--bg-panel)",
        border: "1px solid var(--border-subtle)",
        borderRadius: 6,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          height: 28,
          padding: "0 10px",
          background: "var(--bg-panel-elevated)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 11,
          fontWeight: 600,
        }}
      >
        <span>Frequency Spectrum (FFT — Hann Window)</span>
        <span className="mono" style={{ color: "var(--accent)" }}>
          {spectrum ? `Dominant: ${spectrum.dominant_hz.toFixed(2)} Hz · ${spectrum.sample_rate_hz} Hz Fs` : "--"}
        </span>
      </div>
      <canvas ref={canvasRef} style={{ width: "100%", height, display: "block" }} />
    </div>
  );
};
