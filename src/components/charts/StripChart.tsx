import React, { useEffect, useMemo, useRef, useState } from "react";
import uPlot from "uplot";
import type { BinarySeriesPayload, ThemeMode, XAxisMode } from "../../types/telemetry";

interface StripChartProps {
  title: string;
  unit: string;
  kind: "delta" | "overlay";
  xAxisMode: XAxisMode;
  theme: ThemeMode;
  refData: BinarySeriesPayload | null;
  compData: BinarySeriesPayload | null;
  seriesLabel?: string;
  cursorX: number | null;
  zoomRange: [number, number] | null;
  height?: number;
  onCursorChange: (x: number | null) => void;
  onZoomChange: (range: [number, number] | null) => void;
}

function getCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

function sampleAtX(xArr: Float64Array | undefined, yArr: Float64Array | undefined, targetX: number): number | null {
  if (!xArr || !yArr || xArr.length === 0 || yArr.length === 0) return null;
  let lo = 0;
  let hi = xArr.length - 1;
  if (targetX <= xArr[0]) return yArr[0];
  if (targetX >= xArr[hi]) return yArr[hi];
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (xArr[mid] <= targetX) lo = mid;
    else hi = mid;
  }
  const dx = xArr[hi] - xArr[lo];
  if (dx <= 1e-12) return yArr[lo];
  const t = (targetX - xArr[lo]) / dx;
  return yArr[lo] + t * (yArr[hi] - yArr[lo]);
}

function alignToRefGrid(
  refX: Float64Array,
  compX: Float64Array,
  compY: Float64Array,
): Float64Array {
  const out = new Float64Array(refX.length);
  for (let i = 0; i < refX.length; i++) {
    out[i] = sampleAtX(compX, compY, refX[i]) ?? NaN;
  }
  return out;
}

function resolveTraceColor(title: string, fallback: string): string {
  const low = title.toLowerCase();
  if (low.includes("throttle")) return getCssVar("--trace-throttle", "#22c55e");
  if (low.includes("brake")) return getCssVar("--trace-brake", "#ef4444");
  if (low.includes("steer") || low.includes("lean")) return getCssVar("--trace-steer", "#f59e0b");
  if (low.includes("rpm")) return getCssVar("--trace-rpm", "#a78bfa");
  return getCssVar("--trace-speed", fallback);
}

export const StripChart: React.FC<StripChartProps> = ({
  title,
  unit,
  kind,
  xAxisMode,
  theme,
  refData,
  compData,
  cursorX,
  zoomRange,
  height = 148,
  onCursorChange,
  onZoomChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const syncingCursorRef = useRef(false);
  const [size, setSize] = useState({ width: 800, height });

  // Observe container width for responsive 60 FPS Canvas resizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, Math.floor(entry.contentRect.width));
        setSize((prev) => (prev.width === w ? prev : { width: w, height }));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [height]);

  const alignedData = useMemo((): uPlot.AlignedData => {
    if (!refData || refData.x.length === 0) {
      return [new Float64Array(0), new Float64Array(0)];
    }

    if (kind === "delta") {
      // refData contains [distance_m, delta_time_s, delta_speed_kmh]
      const dt = refData.series[0] ?? new Float64Array(refData.x.length);
      const zero = new Float64Array(refData.x.length);
      return [refData.x, dt, zero];
    }

    const refY = refData.series[0] ?? new Float64Array(refData.x.length);
    if (compData && compData.x.length > 0 && compData.series[0]) {
      const alignedComp = alignToRefGrid(refData.x, compData.x, compData.series[0]);
      return [refData.x, refY, alignedComp];
    }
    return [refData.x, refY];
  }, [refData, compData, kind]);

  // Create / rebuild uPlot instance when data, theme, or dimensions change
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (plotRef.current) {
      plotRef.current.destroy();
      plotRef.current = null;
    }

    if (alignedData[0].length === 0) return;

    const refColor = resolveTraceColor(title, getCssVar("--ref-color", "#38bdf8"));
    const compColor = getCssVar("--comp-color", "#f97316");
    const deltaGain = getCssVar("--delta-gain", "#22c55e");
    const gridColor = getCssVar("--chart-grid", "rgba(148,163,184,0.12)");
    const axisColor = getCssVar("--chart-axis", "#8b9bb4");
    const lineWidth = parseFloat(getCssVar("--chart-line-width", "1.75")) || 1.75;

    const hasSecondSeries = alignedData.length > 2;

    const seriesConfigs: uPlot.Series[] = [
      { label: xAxisMode === "distance" ? "Distance (m)" : "Time (s)" },
      kind === "delta"
        ? {
            label: "Delta Time (s)",
            stroke: deltaGain,
            width: lineWidth,
            points: { show: false },
          }
        : {
            label: "Reference",
            stroke: refColor,
            width: lineWidth,
            points: { show: false },
          },
    ];

    if (hasSecondSeries) {
      seriesConfigs.push(
        kind === "delta"
          ? {
              label: "Zero Baseline",
              stroke: axisColor,
              width: 1,
              dash: [4, 4],
              points: { show: false },
            }
          : {
              label: "Comparison",
              stroke: compColor,
              width: lineWidth,
              dash: [6, 3],
              points: { show: false },
            },
      );
    }

    const opts: uPlot.Options = {
      width: size.width,
      height: height - 24,
      pxAlign: 0,
      legend: { show: false },
      cursor: {
        drag: { x: true, y: false, setScale: false },
        points: { show: false },
      },
      scales: {
        x: {
          time: false,
          min: zoomRange ? zoomRange[0] : undefined,
          max: zoomRange ? zoomRange[1] : undefined,
        },
        y: { auto: true },
      },
      axes: [
        {
          stroke: axisColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: gridColor, width: 1 },
          font: "10px JetBrains Mono, Consolas, monospace",
          size: 20,
          values: (_u, vals) =>
            vals.map((v) => (xAxisMode === "distance" ? `${Math.round(v)}m` : `${v.toFixed(1)}s`)),
        },
        {
          stroke: axisColor,
          grid: { stroke: gridColor, width: 1 },
          ticks: { stroke: gridColor, width: 1 },
          font: "10px JetBrains Mono, Consolas, monospace",
          size: 54,
          values: (_u, vals) =>
            vals.map((v) => {
              if (Math.abs(v) >= 100) return v.toFixed(0);
              if (Math.abs(v) >= 10) return v.toFixed(1);
              return v.toFixed(2);
            }),
        },
      ],
      series: seriesConfigs,
      hooks: {
        setCursor: [
          (u) => {
            if (syncingCursorRef.current) return;
            const idx = u.cursor.idx;
            if (idx != null && idx >= 0 && idx < u.data[0].length) {
              onCursorChange(u.data[0][idx]);
            }
          },
        ],
        setSelect: [
          (u) => {
            if (u.select.width > 8) {
              const min = u.posToVal(u.select.left, "x");
              const max = u.posToVal(u.select.left + u.select.width, "x");
              if (Number.isFinite(min) && Number.isFinite(max) && max - min > 1) {
                onZoomChange([min, max]);
              }
              u.setSelect({ left: 0, width: 0, top: 0, height: 0 }, false);
            }
          },
        ],
      },
    };

    plotRef.current = new uPlot(opts, alignedData, el);

    return () => {
      if (plotRef.current) {
        plotRef.current.destroy();
        plotRef.current = null;
      }
    };
  }, [alignedData, size.width, height, theme, xAxisMode, kind, zoomRange, onCursorChange, onZoomChange]);

  // Synchronize external cursorX across all StripCharts without rebuilding uPlot
  useEffect(() => {
    const plot = plotRef.current;
    if (!plot || cursorX == null) return;
    const xData = plot.data[0];
    if (!xData || xData.length === 0) return;

    const left = plot.valToPos(cursorX, "x");
    if (!Number.isFinite(left)) return;
    syncingCursorRef.current = true;
    plot.setCursor({ left, top: 10 }, false);
    syncingCursorRef.current = false;
  }, [cursorX]);

  // Compute live readout values at cursorX
  const readout = useMemo(() => {
    const x = cursorX;
    if (x == null || !refData || refData.x.length === 0) {
      return { refVal: null, compVal: null, diff: null };
    }
    const refVal = sampleAtX(refData.x, refData.series[0], x);
    if (kind === "delta") {
      return { refVal, compVal: null, diff: null };
    }
    const compVal =
      compData && compData.x.length > 0 ? sampleAtX(compData.x, compData.series[0], x) : null;
    const diff = refVal != null && compVal != null ? compVal - refVal : null;
    return { refVal, compVal, diff };
  }, [cursorX, refData, compData, kind]);

  const formatVal = (v: number | null) => {
    if (v == null || !Number.isFinite(v)) return "--";
    if (Math.abs(v) >= 1000) return v.toFixed(0);
    if (Math.abs(v) >= 100) return v.toFixed(1);
    return v.toFixed(2);
  };

  return (
    <div
      onDoubleClick={() => onZoomChange(null)}
      title="Drag horizontally to zoom • Double-click to reset zoom"
      style={{
        background: "var(--bg-panel)",
        border: "1px solid var(--border-subtle)",
        borderRadius: 2,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          height: 22,
          padding: "0 8px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "var(--bg-panel-elevated)",
          borderBottom: "1px solid var(--border-subtle)",
          fontSize: 11,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
          <span>{title}</span>
          <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>[{unit}]</span>
        </div>
        <div className="mono" style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 11 }}>
          {kind === "delta" ? (
            <span
              style={{
                color:
                  readout.refVal == null
                    ? "var(--text-secondary)"
                    : readout.refVal <= 0
                      ? "var(--delta-gain)"
                      : "var(--delta-loss)",
                fontWeight: 600,
              }}
            >
              Δt: {readout.refVal == null ? "--" : `${readout.refVal >= 0 ? "+" : ""}${readout.refVal.toFixed(3)} s`}
            </span>
          ) : (
            <>
              <span style={{ color: "var(--ref-color)", fontWeight: 600 }}>
                REF: {formatVal(readout.refVal)}
              </span>
              {compData && (
                <span style={{ color: "var(--comp-color)", fontWeight: 600 }}>
                  CMP: {formatVal(readout.compVal)}
                </span>
              )}
              {readout.diff != null && (
                <span style={{ color: "var(--text-secondary)" }}>
                  Δ: {readout.diff >= 0 ? "+" : ""}
                  {formatVal(readout.diff)}
                </span>
              )}
            </>
          )}
        </div>
      </div>
      <div ref={containerRef} style={{ width: "100%", height: height - 24 }} />
    </div>
  );
};
