import React, { useEffect, useMemo, useRef } from "react";
import type { ThemeMode, TrackMapData } from "../../types/telemetry";

interface TrackMapProps {
  trackMap: TrackMapData | null;
  cursorDistanceM: number | null;
  theme: ThemeMode;
  onSelectDistance: (distanceM: number) => void;
}

function getCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export const TrackMap: React.FC<TrackMapProps> = ({
  trackMap,
  cursorDistanceM,
  theme,
  onSelectDistance,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const bounds = useMemo(() => {
    if (!trackMap || trackMap.lat.length === 0) return null;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minSpd = Infinity;
    let maxSpd = -Infinity;

    for (let i = 0; i < trackMap.lat.length; i++) {
      const lat = trackMap.lat[i];
      const lon = trackMap.lon[i];
      const spd = trackMap.speed_kmh[i] ?? 0;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (spd < minSpd) minSpd = spd;
      if (spd > maxSpd) maxSpd = spd;
    }

    return { minLat, maxLat, minLon, maxLon, minSpd, maxSpd };
  }, [trackMap]);

  const projectedPoints = useMemo(() => {
    if (!trackMap || !bounds) return [];
    const latSpan = Math.max(1e-6, bounds.maxLat - bounds.minLat);
    const lonSpan = Math.max(1e-6, bounds.maxLon - bounds.minLon);
    // Aspect-preserving normalized coordinates [0, 1]
    const cosLat = Math.cos(((bounds.minLat + bounds.maxLat) * 0.5 * Math.PI) / 180);
    const worldW = lonSpan * cosLat;
    const worldH = latSpan;
    const scale = Math.max(worldW, worldH);

    const offsetX = (1 - worldW / scale) * 0.5;
    const offsetY = (1 - worldH / scale) * 0.5;

    return trackMap.lat.map((lat, i) => ({
      nx: offsetX + ((trackMap.lon[i] - bounds.minLon) * cosLat) / scale,
      ny: 1 - (offsetY + (lat - bounds.minLat) / scale),
      dist: trackMap.distance_m[i],
      speed: trackMap.speed_kmh[i] ?? 0,
    }));
  }, [trackMap, bounds]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(100, Math.floor(rect.width));
    const h = Math.max(100, Math.floor(rect.height));
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const bg = getCssVar("--track-bg", "#080b10");
    const outline = getCssVar("--track-outline", "#2d384c");
    const refColor = getCssVar("--ref-color", "#00d4ff");
    const textPrimary = getCssVar("--text-primary", "#eef2f8");
    const textMuted = getCssVar("--text-muted", "#67748b");
    const warnColor = getCssVar("--warn", "#f59e0b");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (!trackMap || !bounds || projectedPoints.length === 0) {
      ctx.fillStyle = textMuted;
      ctx.font = "600 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No GPS channels in this session", w / 2, h / 2 - 4);
      ctx.font = "10px Inter, Segoe UI, sans-serif";
      ctx.fillText("Telemetry plots remain fully active", w / 2, h / 2 + 14);
      return;
    }

    const pad = 24;
    const drawW = w - pad * 2;
    const drawH = h - pad * 2;
    const toPx = (nx: number, ny: number) => ({
      x: pad + nx * drawW,
      y: pad + ny * drawH,
    });

    // Draw outer track silhouette
    ctx.beginPath();
    projectedPoints.forEach((p, i) => {
      const pt = toPx(p.nx, p.ny);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.strokeStyle = outline;
    ctx.lineWidth = theme === "sunlight-light" ? 9 : 8;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();

    // Draw speed-colored racing line segments
    const spdSpan = Math.max(1, bounds.maxSpd - bounds.minSpd);
    for (let i = 1; i < projectedPoints.length; i++) {
      const p0 = toPx(projectedPoints[i - 1].nx, projectedPoints[i - 1].ny);
      const p1 = toPx(projectedPoints[i].nx, projectedPoints[i].ny);
      const ratio = (projectedPoints[i].speed - bounds.minSpd) / spdSpan;
      // Red/orange slow corners -> yellow mid -> green/cyan fast straights
      const hue = Math.round(ratio * 145);
      const light = theme === "sunlight-light" ? 42 : 55;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = `hsl(${hue}, 90%, ${light}%)`;
      ctx.lineWidth = theme === "sunlight-light" ? 3.2 : 2.6;
      ctx.stroke();
    }

    // Draw Start/Finish & Sector 1 / Sector 2 markers
    const drawMarker = (distTarget: number, label: string, color: string) => {
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < projectedPoints.length; i++) {
        const diff = Math.abs(projectedPoints[i].dist - distTarget);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      const pt = toPx(projectedPoints[bestIdx].nx, projectedPoints[bestIdx].ny);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "600 10px JetBrains Mono, Consolas, monospace";
      ctx.fillStyle = textPrimary;
      ctx.fillText(label, pt.x + 7, pt.y + 3);
    };

    drawMarker(0, "S/F", textPrimary);
    drawMarker(trackMap.sector_splits_m[0], "S1", warnColor);
    drawMarker(trackMap.sector_splits_m[1], "S2", warnColor);

    // Draw live telemetry cursor vehicle dot
    if (cursorDistanceM != null) {
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < projectedPoints.length; i++) {
        const diff = Math.abs(projectedPoints[i].dist - cursorDistanceM);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      const pt = toPx(projectedPoints[bestIdx].nx, projectedPoints[bestIdx].ny);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 212, 255, 0.25)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = refColor;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }, [trackMap, bounds, projectedPoints, cursorDistanceM, theme]);

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || projectedPoints.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const pad = 24;
    const drawW = rect.width - pad * 2;
    const drawH = rect.height - pad * 2;

    let bestDist = projectedPoints[0].dist;
    let bestD2 = Infinity;
    for (const p of projectedPoints) {
      const x = pad + p.nx * drawW;
      const y = pad + p.ny * drawH;
      const d2 = (x - px) ** 2 + (y - py) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestDist = p.dist;
      }
    }
    onSelectDistance(bestDist);
  };

  return (
    <div
      style={{
        background: "var(--bg-panel)",
        border: "1px solid var(--border-subtle)",
        borderRadius: 2,
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          height: 28,
          padding: "0 10px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "var(--bg-panel-elevated)",
          borderBottom: "1px solid var(--border-subtle)",
          fontSize: 11,
          fontWeight: 600,
        }}
      >
        <span>GPS Track Map</span>
        <span className="mono" style={{ color: "var(--text-muted)", fontWeight: 500 }}>
          {cursorDistanceM != null ? `${Math.round(cursorDistanceM)} m` : "Click map to scrub"}
        </span>
      </div>
      <div style={{ position: "relative", flex: 1, minHeight: 220 }}>
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            draggingRef.current = true;
            handlePointer(e);
          }}
          onPointerMove={(e) => {
            if (draggingRef.current) handlePointer(e);
          }}
          onPointerUp={() => {
            draggingRef.current = false;
          }}
          onPointerLeave={() => {
            draggingRef.current = false;
          }}
          style={{ width: "100%", height: "100%", display: "block", cursor: "crosshair" }}
        />
      </div>
      <div
        style={{
          padding: "6px 10px",
          borderTop: "1px solid var(--border-subtle)",
          display: "flex",
          justifyContent: "space-between",
          fontSize: 10,
          color: "var(--text-muted)",
        }}
      >
        <span>{trackMap?.track_name ?? "No track loaded"}</span>
        <span>Speed Gradient: Low → High</span>
      </div>
    </div>
  );
};
