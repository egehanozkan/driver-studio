import React, { useEffect, useMemo, useState } from "react";
import { Calculator, RotateCcw } from "lucide-react";
import { MathLibraryModal } from "../copilot/MathLibraryModal";
import {
  fetchDeltaBinary,
  fetchFftSpectrum,
  fetchLapSeriesBinary,
  fetchSoftEvents,
  fetchTrackMap,
} from "../../lib/tauriApi";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import type {
  BinarySeriesPayload,
  ChartPanelSpec,
  FftSpectrumData,
  SoftEventHit,
  TrackMapData,
  WorksheetId,
} from "../../types/telemetry";
import { StripChart } from "../charts/StripChart";
import { TrackMap } from "../charts/TrackMap";
import { FftChart } from "../charts/FftChart";
import { TyreAeroPanel } from "../charts/TyreAeroPanel";
import { SoftEventsPanel } from "../analysis/SoftEventsPanel";

const WORKSHEET_TABS: { id: WorksheetId; label: string }[] = [
  { id: "driver-inputs", label: "Driver Inputs & Delta" },
  { id: "chassis-susp", label: "Suspension & Chassis" },
  { id: "vehicle-dynamics", label: "Vehicle Dynamics" },
  { id: "tyres-aero", label: "Tyres (I-M-O) & Aero" },
  { id: "fft-events", label: "Frequency (FFT) & Events" },
];

export const AnalyzeWorkbench: React.FC = () => {
  const {
    theme,
    sessions,
    activeSessionId,
    refLap,
    compLap,
    xAxisMode,
    cursorX,
    zoomRange,
    activeWorksheet,
    customChannels,
    customWorksheets,
    setActiveWorksheet,
    setCursorX,
    setZoomRange,
    addCustomWorksheet,
    deleteCustomWorksheet,
  } = useTelemetryStore();

  const [newWsOpen, setNewWsOpen] = useState(false);
  const [mathLibOpen, setMathLibOpen] = useState(false);
  const [newWsName, setNewWsName] = useState("");
  const [newWsChannels, setNewWsChannels] = useState<string[]>(["vehicle.speed", "driver.throttle"]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  const isMoto = activeSession?.vehicle_profile === "MotoGP";

  const [fftChannel, setFftChannel] = useState<string>("susp.pos_fl");
  const [fftSpectrum, setFftSpectrum] = useState<FftSpectrumData | null>(null);
  const [softEvents, setSoftEvents] = useState<SoftEventHit[]>([]);

  // Ensure default FFT channel exists in current session
  useEffect(() => {
    if (!activeSession) return;
    if (!activeSession.channels.some((c) => c.id === fftChannel)) {
      const preferred =
        activeSession.channels.find((c) => c.id === "susp.pos_fl") ??
        activeSession.channels.find((c) => c.id === "bike.fork_travel") ??
        activeSession.channels[0];
      if (preferred) setFftChannel(preferred.id);
    }
  }, [activeSession, fftChannel]);

  // Fetch FFT spectrum & Soft Events when fft-events tab is active
  useEffect(() => {
    let cancelled = false;
    if (activeWorksheet !== "fft-events" || !activeSessionId || refLap == null) return;

    fetchFftSpectrum(activeSessionId, refLap, fftChannel)
      .then((res) => {
        if (!cancelled) setFftSpectrum(res);
      })
      .catch(() => {
        if (!cancelled) setFftSpectrum(null);
      });

    fetchSoftEvents(activeSessionId, refLap)
      .then((hits) => {
        if (!cancelled) setSoftEvents(hits);
      })
      .catch(() => {
        if (!cancelled) setSoftEvents([]);
      });

    return () => {
      cancelled = true;
    };
  }, [activeWorksheet, activeSessionId, refLap, fftChannel]);

  // Define worksheet chart panels based on active tab + vehicle profile + user pinned channels
  const panels: ChartPanelSpec[] = useMemo(() => {
    if (!activeSession || activeWorksheet === "fft-events") return [];
    const available = new Set(activeSession.channels.map((c) => c.id));
    const base: ChartPanelSpec[] = [];

    if (compLap != null && refLap != null && xAxisMode === "distance") {
      base.push({
        id: "delta-time",
        title: "Delta Time (Comparison − Reference)",
        kind: "delta",
        channelIds: [],
        unit: "s",
        height: 128,
      });
    }

    if (activeWorksheet === "driver-inputs") {
      if (available.has("vehicle.speed")) {
        base.push({ id: "speed", title: "Vehicle Speed", kind: "overlay", channelIds: ["vehicle.speed"], unit: "km/h", height: 154 });
      }
      if (available.has("driver.throttle")) {
        base.push({ id: "throttle", title: "Throttle Position", kind: "overlay", channelIds: ["driver.throttle"], unit: "%", height: 126 });
      }
      if (available.has("driver.brake_pressure_front")) {
        base.push({ id: "brake", title: "Brake Pressure Front", kind: "overlay", channelIds: ["driver.brake_pressure_front"], unit: "bar", height: 126 });
      }
      if (isMoto && available.has("bike.lean_angle")) {
        base.push({ id: "lean", title: "Lean Angle", kind: "overlay", channelIds: ["bike.lean_angle"], unit: "deg", height: 130 });
      } else if (available.has("driver.steering")) {
        base.push({ id: "steering", title: "Steering Angle", kind: "overlay", channelIds: ["driver.steering"], unit: "deg", height: 130 });
      }
      if (available.has("engine.rpm")) {
        base.push({ id: "rpm", title: "Engine RPM", kind: "overlay", channelIds: ["engine.rpm"], unit: "rpm", height: 120 });
      }
    } else if (activeWorksheet === "chassis-susp") {
      if (isMoto) {
        if (available.has("bike.fork_travel")) {
          base.push({ id: "fork", title: "Front Fork Travel", kind: "overlay", channelIds: ["bike.fork_travel"], unit: "mm", height: 150 });
        }
        if (available.has("bike.shock_travel")) {
          base.push({ id: "shock", title: "Rear Shock Travel", kind: "overlay", channelIds: ["bike.shock_travel"], unit: "mm", height: 150 });
        }
        if (available.has("bike.tc_intervention")) {
          base.push({ id: "tc", title: "TC Intervention", kind: "overlay", channelIds: ["bike.tc_intervention"], unit: "%", height: 130 });
        }
      } else {
        for (const [cid, label] of [
          ["susp.pos_fl", "Damper Pos FL"],
          ["susp.pos_fr", "Damper Pos FR"],
          ["susp.pos_rl", "Damper Pos RL"],
          ["susp.pos_rr", "Damper Pos RR"],
        ] as const) {
          if (available.has(cid)) {
            base.push({ id: cid, title: label, kind: "overlay", channelIds: [cid], unit: "mm", height: 132 });
          }
        }
      }
    } else if (activeWorksheet === "tyres-aero") {
      for (const cid of [
        "tyre.temp_fl_in", "tyre.temp_fl_mid", "tyre.temp_fl_out",
        "tyre.temp_fr_in", "tyre.temp_fr_mid", "tyre.temp_fr_out",
        "tyre.temp_rl_in", "tyre.temp_rl_mid", "tyre.temp_rl_out",
        "tyre.temp_rr_in", "tyre.temp_rr_mid", "tyre.temp_rr_out",
        "tyre.press_fl", "tyre.press_fr", "tyre.press_rl", "tyre.press_rr",
        "aero.ride_height_f", "aero.ride_height_r", "aero.balance_pct",
      ]) {
        if (available.has(cid)) {
          const meta = activeSession.channels.find((c) => c.id === cid);
          base.push({ id: cid, title: meta?.name ?? cid, kind: "overlay", channelIds: [cid], unit: meta?.unit ?? "-", height: 118 });
        }
      }
    } else if (activeWorksheet === "vehicle-dynamics") {
      if (available.has("imu.lat_g")) {
        base.push({ id: "latg", title: "Lateral Acceleration", kind: "overlay", channelIds: ["imu.lat_g"], unit: "g", height: 140 });
      }
      if (available.has("imu.long_g")) {
        base.push({ id: "longg", title: "Longitudinal Acceleration", kind: "overlay", channelIds: ["imu.long_g"], unit: "g", height: 140 });
      }
    } else {
      const custom = customWorksheets.find((w) => w.id === activeWorksheet);
      if (custom) {
        for (const cid of custom.channelIds) {
          const meta = activeSession.channels.find((c) => c.id === cid);
          if (meta) {
            base.push({ id: `cw-${cid}`, title: meta.name, kind: "overlay", channelIds: [cid], unit: meta.unit, height: 136 });
          }
        }
      }
    }

    // Append any pinned / AI-created Math Channels from sidebar
    const shown = new Set(base.flatMap((p) => p.channelIds));
    for (const cid of customChannels) {
      if (!shown.has(cid)) {
        const meta = activeSession.channels.find((c) => c.id === cid);
        if (meta) {
          base.push({
            id: `pinned-${cid}`,
            title: `${meta.name} (${meta.category === "Math Channel" ? "Math" : "Pinned"})`,
            kind: "overlay",
            channelIds: [cid],
            unit: meta.unit,
            height: 132,
          });
        }
      }
    }

    return base;
  }, [activeSession, activeWorksheet, compLap, refLap, xAxisMode, isMoto, customChannels]);

  const [deltaData, setDeltaData] = useState<BinarySeriesPayload | null>(null);
  const [refSeriesMap, setRefSeriesMap] = useState<Record<string, BinarySeriesPayload>>({});
  const [compSeriesMap, setCompSeriesMap] = useState<Record<string, BinarySeriesPayload>>({});
  const [trackMap, setTrackMap] = useState<TrackMapData | null>(null);

  const uniqueChannelIds = useMemo(() => {
    const s = new Set<string>();
    for (const p of panels) {
      for (const cid of p.channelIds) s.add(cid);
    }
    return Array.from(s);
  }, [panels]);

  // Fetch binary telemetry traces (LTTB-downsampled in Rust for zoomRange)
  useEffect(() => {
    let cancelled = false;
    if (!activeSessionId || refLap == null || activeWorksheet === "fft-events") {
      if (!activeSessionId || refLap == null) {
        setRefSeriesMap({});
        setCompSeriesMap({});
        setDeltaData(null);
      }
      return;
    }

    const loadAll = async () => {
      try {
        const minX = zoomRange ? zoomRange[0] : undefined;
        const maxX = zoomRange ? zoomRange[1] : undefined;

        const refReq =
          uniqueChannelIds.length > 0
            ? fetchLapSeriesBinary({
                sessionId: activeSessionId,
                lapNumber: refLap,
                channelIds: uniqueChannelIds,
                axis: xAxisMode,
                minX,
                maxX,
                maxPoints: 1800,
              })
            : Promise.resolve(null);

        const compReq =
          compLap != null && uniqueChannelIds.length > 0
            ? fetchLapSeriesBinary({
                sessionId: activeSessionId,
                lapNumber: compLap,
                channelIds: uniqueChannelIds,
                axis: xAxisMode,
                minX,
                maxX,
                maxPoints: 1800,
              })
            : Promise.resolve(null);

        const deltaReq =
          compLap != null && xAxisMode === "distance"
            ? fetchDeltaBinary({
                sessionId: activeSessionId,
                refLap,
                compLap,
                maxPoints: 1800,
              })
            : Promise.resolve(null);

        const [refRes, compRes, deltaRes] = await Promise.all([refReq, compReq, deltaReq]);
        if (cancelled) return;

        if (refRes) {
          const map: Record<string, BinarySeriesPayload> = {};
          uniqueChannelIds.forEach((cid, i) => {
            map[cid] = { x: refRes.x, series: [refRes.series[i] ?? new Float64Array(0)] };
          });
          setRefSeriesMap(map);
        } else {
          setRefSeriesMap({});
        }

        if (compRes) {
          const map: Record<string, BinarySeriesPayload> = {};
          uniqueChannelIds.forEach((cid, i) => {
            map[cid] = { x: compRes.x, series: [compRes.series[i] ?? new Float64Array(0)] };
          });
          setCompSeriesMap(map);
        } else {
          setCompSeriesMap({});
        }

        setDeltaData(deltaRes);
      } catch (err) {
        console.error("Failed to fetch binary telemetry:", err);
      }
    };

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [activeSessionId, refLap, compLap, xAxisMode, zoomRange, uniqueChannelIds, activeWorksheet]);

  useEffect(() => {
    let cancelled = false;
    if (!activeSessionId || refLap == null) {
      setTrackMap(null);
      return;
    }
    fetchTrackMap(activeSessionId, refLap)
      .then((tm) => {
        if (!cancelled) setTrackMap(tm);
      })
      .catch(() => {
        if (!cancelled) setTrackMap(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSessionId, activeSession]);

  const refLapSummary = activeSession?.laps.find((l) => l.lap_number === refLap) ?? null;
  const compLapSummary = activeSession?.laps.find((l) => l.lap_number === compLap) ?? null;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      {/* Worksheet Sub-Header */}
      <div
        style={{
          height: 36,
          padding: "0 12px",
          background: "var(--bg-panel)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {WORKSHEET_TABS.map((tab) => {
            const active = tab.id === activeWorksheet;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveWorksheet(tab.id)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 5,
                  border: `1px solid ${active ? "var(--accent)" : "var(--border-subtle)"}`,
                  background: active ? "var(--accent-muted)" : "transparent",
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {tab.label}
              </button>
            );
          })}
          {customWorksheets.map((cw) => {
            const active = cw.id === activeWorksheet;
            return (
              <span key={cw.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                <button
                  onClick={() => setActiveWorksheet(cw.id)}
                  style={{
                    padding: "4px 8px",
                    borderRadius: 5,
                    border: `1px solid ${active ? "var(--accent)" : "var(--border-subtle)"}`,
                    background: active ? "var(--accent-muted)" : "transparent",
                    color: active ? "var(--accent)" : "var(--text-secondary)",
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {cw.name}
                </button>
                <button
                  onClick={() => deleteCustomWorksheet(cw.id)}
                  title="Delete custom worksheet"
                  style={{ border: "none", background: "transparent", color: "var(--text-muted)", fontSize: 11, padding: "0 2px" }}
                >
                  ×
                </button>
              </span>
            );
          })}
          <button
            onClick={() => setNewWsOpen((v) => !v)}
            title="Create and save a custom worksheet layout"
            style={{
              padding: "3px 8px",
              borderRadius: 5,
              border: "1px dashed var(--border-strong)",
              background: "transparent",
              color: "var(--text-secondary)",
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            + Worksheet
          </button>
          <button
            onClick={() => setMathLibOpen(true)}
            title="Open Math Channel Library & Formula Builder"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "3px 8px",
              borderRadius: 5,
              border: "1px solid var(--accent)",
              background: "var(--accent-muted)",
              color: "var(--accent)",
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <Calculator size={12} /> Math Library
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11 }}>
          {zoomRange && (
            <button
              onClick={() => setZoomRange(null)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 8px",
                borderRadius: 4,
                border: "1px solid var(--accent)",
                background: "var(--accent-muted)",
                color: "var(--accent)",
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              <RotateCcw size={11} /> Reset Zoom
            </button>
          )}
          <span className="mono" style={{ color: "var(--ref-color)", fontWeight: 700 }}>
            REF: {refLap != null ? `L${refLap}` : "--"}
          </span>
          <span className="mono" style={{ color: "var(--comp-color)", fontWeight: 700 }}>
            CMP: {compLap != null ? `L${compLap}` : "None"}
          </span>
        </div>
      </div>

      {/* Inline Custom Worksheet Builder */}
      {newWsOpen && (
        <div
          style={{
            padding: "8px 12px",
            background: "var(--bg-panel-elevated)",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            fontSize: 11,
          }}
        >
          <input
            type="text"
            placeholder="Worksheet name (e.g. Braking Balance)"
            value={newWsName}
            onChange={(e) => setNewWsName(e.target.value)}
            style={{
              padding: "4px 8px",
              background: "var(--bg-input)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-strong)",
              borderRadius: 4,
              fontSize: 11,
              width: 210,
            }}
          />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxWidth: 580 }}>
            {activeSession?.channels.slice(0, 12).map((ch) => {
              const sel = newWsChannels.includes(ch.id);
              return (
                <button
                  key={ch.id}
                  onClick={() =>
                    setNewWsChannels((prev) =>
                      sel ? prev.filter((c) => c !== ch.id) : [...prev, ch.id],
                    )
                  }
                  style={{
                    padding: "2px 6px",
                    borderRadius: 4,
                    border: `1px solid ${sel ? "var(--accent)" : "var(--border-subtle)"}`,
                    background: sel ? "var(--accent-muted)" : "transparent",
                    color: sel ? "var(--accent)" : "var(--text-secondary)",
                    fontSize: 10,
                  }}
                >
                  {ch.name}
                </button>
              );
            })}
          </div>
          <button
            onClick={() => {
              if (newWsChannels.length === 0) return;
              addCustomWorksheet(newWsName || "My Worksheet", newWsChannels);
              setNewWsName("");
              setNewWsOpen(false);
            }}
            style={{
              padding: "4px 10px",
              borderRadius: 4,
              border: "none",
              background: "var(--accent)",
              color: "#061018",
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            Save Worksheet
          </button>
        </div>
      )}

      {/* Main Split View */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden", padding: 8, gap: 8 }}>
        {/* Left: Charts OR FFT + Soft Events */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            paddingRight: 2,
          }}
        >
          {activeWorksheet === "fft-events" ? (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 12px",
                  background: "var(--bg-panel)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 6,
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 700 }}>
                  FFT Analysis Channel (Suspension / Chassis Resonance)
                </span>
                <select
                  value={fftChannel}
                  onChange={(e) => setFftChannel(e.target.value)}
                  style={{
                    background: "var(--bg-input)",
                    color: "var(--text-primary)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: 5,
                    padding: "4px 8px",
                    fontSize: 11,
                  }}
                >
                  {activeSession?.channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} [{ch.unit}]
                    </option>
                  ))}
                </select>
              </div>
              <FftChart spectrum={fftSpectrum} theme={theme} height={250} />
              <SoftEventsPanel
                events={softEvents}
                onJumpToEvent={(startD, endD) => {
                  const pad = Math.max(40, (endD - startD) * 0.4);
                  setZoomRange([Math.max(0, startD - pad), endD + pad]);
                  setCursorX((startD + endD) * 0.5);
                  setActiveWorksheet("driver-inputs");
                }}
              />
            </>
          ) : activeWorksheet === "tyres-aero" ? (
            <>
              <TyreAeroPanel refSeriesMap={refSeriesMap} cursorX={xAxisMode === "distance" ? cursorX : null} />
              {panels
                .filter((p) => p.channelIds[0]?.startsWith("aero."))
                .map((panel) => (
                  <StripChart
                    key={panel.id}
                    title={panel.title}
                    unit={panel.unit}
                    kind={panel.kind}
                    xAxisMode={xAxisMode}
                    theme={theme}
                    refData={refSeriesMap[panel.channelIds[0]] ?? null}
                    compData={compSeriesMap[panel.channelIds[0]] ?? null}
                    cursorX={cursorX}
                    zoomRange={zoomRange}
                    height={128}
                    onCursorChange={setCursorX}
                    onZoomChange={setZoomRange}
                  />
                ))}
            </>
          ) : (
            panels.map((panel) => (
              <StripChart
                key={panel.id}
                title={panel.title}
                unit={panel.unit}
                kind={panel.kind}
                xAxisMode={xAxisMode}
                theme={theme}
                refData={panel.kind === "delta" ? deltaData : refSeriesMap[panel.channelIds[0]] ?? null}
                compData={panel.kind === "delta" ? null : compSeriesMap[panel.channelIds[0]] ?? null}
                cursorX={cursorX}
                zoomRange={zoomRange}
                height={panel.height}
                onCursorChange={setCursorX}
                onZoomChange={setZoomRange}
              />
            ))
          )}
        </div>

        {/* Right: GPS Track Map + Sector Breakdown */}
        <div
          style={{
            width: 320,
            minWidth: 280,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ flex: 1, minHeight: 260 }}>
            <TrackMap
              trackMap={trackMap}
              cursorDistanceM={xAxisMode === "distance" ? cursorX : null}
              theme={theme}
              onSelectDistance={(d) => {
                if (xAxisMode === "distance") setCursorX(d);
              }}
            />
          </div>

          <div
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              padding: 10,
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)", letterSpacing: 0.6, marginBottom: 8 }}>
              FIA SECTOR BREAKDOWN
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "48px 1fr 1fr 1fr", gap: 6, fontSize: 11 }}>
              <div style={{ color: "var(--text-muted)", fontWeight: 700 }}>SEC</div>
              <div style={{ color: "var(--ref-color)", fontWeight: 700 }}>REF</div>
              <div style={{ color: "var(--comp-color)", fontWeight: 700 }}>CMP</div>
              <div style={{ color: "var(--text-muted)", fontWeight: 700, textAlign: "right" }}>DELTA</div>

              {[0, 1, 2].map((idx) => {
                const rSec = refLapSummary?.sector_times_s[idx] ?? null;
                const cSec = compLapSummary?.sector_times_s[idx] ?? null;
                const diff = rSec != null && cSec != null ? cSec - rSec : null;
                return (
                  <React.Fragment key={idx}>
                    <div className="mono" style={{ fontWeight: 700 }}>S{idx + 1}</div>
                    <div className="mono">{rSec != null ? `${rSec.toFixed(3)}s` : "--"}</div>
                    <div className="mono">{cSec != null ? `${cSec.toFixed(3)}s` : "--"}</div>
                    <div
                      className="mono"
                      style={{
                        textAlign: "right",
                        fontWeight: 700,
                        color:
                          diff == null
                            ? "var(--text-muted)"
                            : diff <= 0
                              ? "var(--delta-gain)"
                              : "var(--delta-loss)",
                      }}
                    >
                      {diff == null ? "--" : `${diff >= 0 ? "+" : ""}${diff.toFixed(3)}`}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <MathLibraryModal open={mathLibOpen} onClose={() => setMathLibOpen(false)} />
    </div>
  );
};
