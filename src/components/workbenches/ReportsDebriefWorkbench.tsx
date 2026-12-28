import React, { useEffect, useState } from "react";
import { Download, Printer, Target, Table2, Activity, Video, BarChart3, Wrench, Fuel } from "lucide-react";
import {
  fetchChannelsReport,
  fetchCornerDetective,
  fetchDamperHistogram,
  fetchGGDiagram,
  fetchSplitReport,
  fetchTrailBraking,
} from "../../lib/tauriApi";
import {
  buildDebriefCsv,
  downloadTextFile,
  openPrintableDebriefPdf,
} from "../../lib/debriefExport";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import type {
  ChannelsReportData,
  CornerDeltaReport,
  DamperChannelHist,
  GGDiagramData,
  SetupSheet,
  SplitReportData,
  TrailBrakingData,
} from "../../types/telemetry";
import { GGCircleChart } from "../charts/GGCircleChart";
import { TrailBrakingChart } from "../charts/TrailBrakingChart";
import { DamperHistogramChart } from "../charts/DamperHistogramChart";
import { SyncedVideoPlayer } from "../video/SyncedVideoPlayer";
import { SetupSheetPanel } from "./SetupSheetPanel";
import { StintStrategyPanel } from "../charts/StintStrategyPanel";

type ReportTab = "corners" | "splits" | "channels" | "dynamics" | "strategy" | "setup" | "video";

function fmtLap(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = sec - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(3)}`;
}

export const ReportsDebriefWorkbench: React.FC = () => {
  const {
    theme,
    sessions,
    activeSessionId,
    refLap,
    compLap,
    setActiveWorkbench,
    setActiveWorksheet,
    setZoomRange,
    setCursorX,
  } = useTelemetryStore();

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  const [tab, setTab] = useState<ReportTab>("corners");
  const [corners, setCorners] = useState<CornerDeltaReport[]>([]);
  const [splits, setSplits] = useState<SplitReportData | null>(null);
  const [channelsReport, setChannelsReport] = useState<ChannelsReportData | null>(null);
  const [hists, setHists] = useState<DamperChannelHist[]>([]);
  const [ggData, setGgData] = useState<GGDiagramData | null>(null);
  const [trailData, setTrailData] = useState<TrailBrakingData | null>(null);
  const [activeSetup, setActiveSetup] = useState<SetupSheet | null>(null);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!activeSessionId || refLap == null) {
      setSplits(null);
      setChannelsReport(null);
      setHists([]);
      setGgData(null);
      setTrailData(null);
      setCorners([]);
      return;
    }
    let cancelled = false;

    fetchSplitReport(activeSessionId)
      .then((res) => { if (!cancelled) setSplits(res); })
      .catch(() => { if (!cancelled) setSplits(null); });

    fetchChannelsReport(activeSessionId)
      .then((res) => { if (!cancelled) setChannelsReport(res); })
      .catch(() => { if (!cancelled) setChannelsReport(null); });

    fetchDamperHistogram(activeSessionId, refLap)
      .then((res) => { if (!cancelled) setHists(res); })
      .catch(() => { if (!cancelled) setHists([]); });

    fetchGGDiagram(activeSessionId, refLap, compLap)
      .then((res) => { if (!cancelled) setGgData(res); })
      .catch(() => { if (!cancelled) setGgData(null); });

    fetchTrailBraking(activeSessionId, refLap, compLap)
      .then((res) => { if (!cancelled) setTrailData(res); })
      .catch(() => { if (!cancelled) setTrailData(null); });

    if (compLap != null) {
      fetchCornerDetective(activeSessionId, refLap, compLap)
        .then((res) => { if (!cancelled) setCorners(res); })
        .catch(() => { if (!cancelled) setCorners([]); });
    } else {
      setCorners([]);
    }

    return () => {
      cancelled = true;
    };
  }, [activeSessionId, activeSession, refLap, compLap]);

  const jumpToCorner = (c: CornerDeltaReport) => {
    const pad = 45;
    setZoomRange([Math.max(0, c.start_dist_m - pad), c.end_dist_m + pad]);
    setCursorX(c.apex_dist_m);
    setActiveWorksheet("driver-inputs");
    setActiveWorkbench("analyze");
  };

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Header & Exports */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Reports &amp; Driver Debrief</h2>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            Corner Time Loss Detective · FIA Split &amp; Theoretical Best · Channels KPI Matrix · G-G &amp; Damper Histograms · Synced Video
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            disabled={!activeSession}
            onClick={() => {
              if (!activeSession) return;
              const csv = buildDebriefCsv(activeSession, splits, corners, activeSetup);
              downloadTextFile(`${activeSession.id}-debrief.csv`, csv);
            }}
            style={btnStyle(false)}
          >
            <Download size={13} /> Export CSV
          </button>
          <button
            disabled={!activeSession}
            onClick={() => {
              if (!activeSession) return;
              openPrintableDebriefPdf(activeSession, splits, corners, notes, activeSetup);
            }}
            style={btnStyle(true)}
          >
            <Printer size={13} /> Pilot Debrief PDF
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {[
          { id: "corners" as const, label: "Corner Time Loss Detective", icon: <Target size={13} /> },
          { id: "splits" as const, label: "Split Times & Theoretical Best", icon: <BarChart3 size={13} /> },
          { id: "channels" as const, label: "Channels KPI Matrix", icon: <Table2 size={13} /> },
          { id: "dynamics" as const, label: "G-G, Trail Braking & Dampers", icon: <Activity size={13} /> },
          { id: "strategy" as const, label: "Stint & Fuel Strategy", icon: <Fuel size={13} /> },
          { id: "setup" as const, label: "Setup Sheet & Run Log", icon: <Wrench size={13} /> },
          { id: "video" as const, label: "Synced Video Debrief", icon: <Video size={13} /> },
        ].map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} style={btnStyle(tab === t.id)}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Corner Time Loss Detective */}
      {tab === "corners" && (
        <section style={cardStyle}>
          <div style={cardHeaderStyle}>
            <span>
              Corner-by-Corner Time Loss Detective (REF L{refLap ?? "--"} vs CMP L{compLap ?? "--"})
            </span>
            <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Click any corner row to zoom in Analyze</span>
          </div>
          {corners.length === 0 ? (
            <div style={{ padding: 20, color: "var(--text-muted)", fontSize: 12 }}>
              Select both a Reference Lap (R) and Comparison Lap (C) in the sidebar to compute corner deltas.
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr style={{ background: "var(--bg-panel-elevated)", color: "var(--text-muted)", textAlign: "left" }}>
                  <th style={thStyle}>Corner</th>
                  <th style={thStyle}>Zone</th>
                  <th style={thStyle}>Ref Apex</th>
                  <th style={thStyle}>Comp Apex</th>
                  <th style={thStyle}>Brake Delta</th>
                  <th style={thStyle}>Time Loss</th>
                  <th style={thStyle}>Engineering Insight</th>
                </tr>
              </thead>
              <tbody>
                {corners.map((c) => (
                  <tr
                    key={c.corner_name}
                    onClick={() => jumpToCorner(c)}
                    style={{ cursor: "pointer", borderTop: "1px solid var(--border-subtle)" }}
                  >
                    <td style={{ ...tdStyle, fontWeight: 700 }}>{c.corner_name}</td>
                    <td className="mono" style={tdStyle}>{Math.round(c.start_dist_m)}–{Math.round(c.end_dist_m)} m</td>
                    <td className="mono" style={tdStyle}>{c.ref_min_speed_kmh.toFixed(1)} km/h</td>
                    <td className="mono" style={tdStyle}>{c.comp_min_speed_kmh.toFixed(1)} km/h</td>
                    <td className="mono" style={tdStyle}>
                      {c.brake_point_delta_m >= 0 ? "+" : ""}{c.brake_point_delta_m.toFixed(0)} m
                    </td>
                    <td
                      className="mono"
                      style={{
                        ...tdStyle,
                        fontWeight: 700,
                        color: c.time_loss_s <= 0 ? "var(--delta-gain)" : "var(--delta-loss)",
                      }}
                    >
                      {c.time_loss_s >= 0 ? "+" : ""}{c.time_loss_s.toFixed(3)} s
                    </td>
                    <td style={{ ...tdStyle, color: "var(--text-secondary)" }}>{c.insight}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {/* Split Times Report & Theoretical Best */}
      {tab === "splits" && splits && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
            {[
              { label: "Actual Best Lap", val: fmtLap(splits.actual_best_s), color: "var(--ref-color)" },
              { label: "Theoretical Best Lap", val: fmtLap(splits.theoretical_best_s), color: "var(--delta-gain)" },
              { label: "Potential Gain", val: `-${splits.potential_gain_s.toFixed(3)} s`, color: "var(--warn)" },
              { label: "Best Sectors (S1/S2/S3)", val: `${splits.best_s1.toFixed(2)} / ${splits.best_s2.toFixed(2)} / ${splits.best_s3.toFixed(2)}`, color: "var(--text-primary)" },
            ].map((kpi) => (
              <div key={kpi.label} style={{ ...cardStyle, padding: 12 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)", marginBottom: 4 }}>
                  {kpi.label.toUpperCase()}
                </div>
                <div className="mono" style={{ fontSize: 16, fontWeight: 800, color: kpi.color }}>
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          <section style={cardStyle}>
            <div style={cardHeaderStyle}><span>FIA Split Times Report</span></div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr style={{ background: "var(--bg-panel-elevated)", color: "var(--text-muted)", textAlign: "left" }}>
                  <th style={thStyle}>Lap</th>
                  <th style={thStyle}>Type</th>
                  <th style={thStyle}>Lap Time</th>
                  <th style={thStyle}>Sector 1</th>
                  <th style={thStyle}>Sector 2</th>
                  <th style={thStyle}>Sector 3</th>
                  <th style={thStyle}>Vmax</th>
                </tr>
              </thead>
              <tbody>
                {splits.laps.map((l) => (
                  <tr key={l.lap_number} style={{ borderTop: "1px solid var(--border-subtle)" }}>
                    <td className="mono" style={{ ...tdStyle, fontWeight: 700 }}>L{l.lap_number}</td>
                    <td style={tdStyle}>{l.lap_type}</td>
                    <td className="mono" style={{ ...tdStyle, fontWeight: 700 }}>{fmtLap(l.lap_time_s)}</td>
                    <td className="mono" style={{ ...tdStyle, color: Math.abs(l.sector_times_s[0] - splits.best_s1) < 1e-4 ? "var(--delta-gain)" : undefined }}>
                      {l.sector_times_s[0].toFixed(3)} s
                    </td>
                    <td className="mono" style={{ ...tdStyle, color: Math.abs(l.sector_times_s[1] - splits.best_s2) < 1e-4 ? "var(--delta-gain)" : undefined }}>
                      {l.sector_times_s[1].toFixed(3)} s
                    </td>
                    <td className="mono" style={{ ...tdStyle, color: Math.abs(l.sector_times_s[2] - splits.best_s3) < 1e-4 ? "var(--delta-gain)" : undefined }}>
                      {l.sector_times_s[2].toFixed(3)} s
                    </td>
                    <td className="mono" style={tdStyle}>{l.max_speed_kmh.toFixed(1)} km/h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      {/* Channels KPI Matrix */}
      {tab === "channels" && channelsReport && (
        <section style={{ ...cardStyle, overflowX: "auto" }}>
          <div style={cardHeaderStyle}>
            <span>Channels KPI Matrix (Min / Max / Mean per Lap)</span>
            <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Driver coaching &amp; powertrain reliability audit</span>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ background: "var(--bg-panel-elevated)", color: "var(--text-muted)", textAlign: "left" }}>
                <th style={thStyle}>Channel</th>
                <th style={thStyle}>Unit</th>
                {channelsReport.lap_numbers.map((num) => (
                  <th key={num} className="mono" style={thStyle}>L{num} (Min / Max / Avg)</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {channelsReport.rows.map((row) => (
                <tr key={row.channel_id} style={{ borderTop: "1px solid var(--border-subtle)" }}>
                  <td style={{ ...tdStyle, fontWeight: 600 }}>{row.channel_name}</td>
                  <td className="mono" style={{ ...tdStyle, color: "var(--text-muted)" }}>{row.unit}</td>
                  {row.laps.map((lv) => (
                    <td key={lv.lap_number} className="mono" style={tdStyle}>
                      {lv.min_val.toFixed(1)} / <strong>{lv.max_val.toFixed(1)}</strong> / {lv.mean_val.toFixed(1)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* G-G Circle, Trail Braking Envelope & Damper Velocity Histograms */}
      {tab === "dynamics" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "start" }}>
            <GGCircleChart data={ggData} theme={theme} size={340} />
            <TrailBrakingChart data={trailData} theme={theme} width={380} height={300} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 10 }}>
            {hists.length === 0 ? (
              <div style={{ ...cardStyle, padding: 20, color: "var(--text-muted)", fontSize: 12 }}>
                No suspension or fork travel channels available for Damper Velocity Histogram.
              </div>
            ) : (
              hists.map((h) => <DamperHistogramChart key={h.channel_id} hist={h} theme={theme} />)
            )}
          </div>
        </div>
      )}

      {/* Stint & Fuel Strategy */}
      {tab === "strategy" && (
        <StintStrategyPanel laps={activeSession?.laps ?? []} theme={theme} />
      )}

      {/* Setup Sheet & Run Log */}
      {tab === "setup" && (
        <SetupSheetPanel
          sessionName={activeSession?.name ?? "Active Session"}
          onActiveSheetChange={setActiveSetup}
        />
      )}

      {/* Synced Video Player */}
      {tab === "video" && <SyncedVideoPlayer />}

      {/* Engineer Debrief Notes */}
      <section style={cardStyle}>
        <div style={cardHeaderStyle}><span>Race Engineer Debrief Notes (Included in PDF Export)</span></div>
        <div style={{ padding: 10 }}>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Record setup changes, tyre pressures (cold/hot), balance feedback, and target braking cues for next outing..."
            style={{
              width: "100%",
              padding: 8,
              background: "var(--bg-input)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 5,
              fontSize: 12,
              fontFamily: "inherit",
              resize: "vertical",
            }}
          />
        </div>
      </section>
    </div>
  );
};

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
  alignItems: "center",
  justifyContent: "space-between",
  fontSize: 11,
  fontWeight: 700,
};

const thStyle: React.CSSProperties = { padding: "6px 10px", fontSize: 10, fontWeight: 700 };
const tdStyle: React.CSSProperties = { padding: "6px 10px" };

function btnStyle(active: boolean): React.CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    gap: 5,
    padding: "5px 10px",
    borderRadius: 5,
    border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
    background: active ? "var(--accent-muted)" : "var(--bg-panel-elevated)",
    color: active ? "var(--accent)" : "var(--text-primary)",
    fontSize: 11,
    fontWeight: 700,
  };
}
