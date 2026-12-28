import React, { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Download, FolderOpen, HardDrive, MapPin, RefreshCw, SlidersHorizontal } from "lucide-react";
import { buildSampleTelemetryCsv, downloadTextFile } from "../../lib/debriefExport";
import {
  isTauriRuntime,
  remapChannel,
  scanRemovableDrives,
  updateSectorGates,
} from "../../lib/tauriApi";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import type { DetectedDriveSession } from "../../types/telemetry";

const CANONICAL_TARGETS = [
  { id: "vehicle.speed", label: "Vehicle Speed (km/h)" },
  { id: "driver.throttle", label: "Throttle Position (%)" },
  { id: "driver.brake_pressure_front", label: "Brake Pressure Front (bar)" },
  { id: "driver.steering", label: "Steering Angle (deg)" },
  { id: "engine.rpm", label: "Engine RPM (rpm)" },
  { id: "engine.gear", label: "Gear (-)" },
  { id: "imu.lat_g", label: "Lateral Acceleration (g)" },
  { id: "imu.long_g", label: "Longitudinal Acceleration (g)" },
  { id: "susp.pos_fl", label: "Damper Pos FL (mm)" },
  { id: "susp.pos_fr", label: "Damper Pos FR (mm)" },
  { id: "susp.pos_rl", label: "Damper Pos RL (mm)" },
  { id: "susp.pos_rr", label: "Damper Pos RR (mm)" },
  { id: "bike.lean_angle", label: "Lean Angle (deg)" },
  { id: "bike.fork_travel", label: "Front Fork Travel (mm)" },
  { id: "bike.shock_travel", label: "Rear Shock Travel (mm)" },
];

export const TrackSessionsWorkbench: React.FC = () => {
  const {
    sessions,
    activeSessionId,
    applyUpdatedSession,
    importCsv,
    importCsvContent,
    importMotec,
    importIbt,
    loadCircuitDemo,
  } = useTelemetryStore();

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const lapLength = Math.max(300, activeSession?.laps[0]?.length_m ?? 4909);

  const [s1Dist, setS1Dist] = useState(Math.round(lapLength * 0.33));
  const [s2Dist, setS2Dist] = useState(Math.round(lapLength * 0.69));
  const csvFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setS1Dist(Math.round(lapLength * 0.33));
    setS2Dist(Math.round(lapLength * 0.69));
  }, [activeSession?.id, lapLength]);
  const [detected, setDetected] = useState<DetectedDriveSession[]>([]);
  const [scanning, setScanning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleScanDrives = async () => {
    setScanning(true);
    setStatusMsg(null);
    try {
      const files = await scanRemovableDrives();
      setDetected(files);
      setStatusMsg(
        files.length > 0
          ? `Detected ${files.length} telemetry file(s) across secondary drives.`
          : "No .ld, .csv, or .dbc logs found on secondary drives (D:\\–Z:\\).",
      );
    } catch (err) {
      setStatusMsg(`Drive scan failed: ${String(err)}`);
    } finally {
      setScanning(false);
    }
  };

  const handleImportMotec = async () => {
    const file = await open({
      multiple: false,
      title: "Import MoTeC .ld Binary Telemetry Log",
      filters: [{ name: "MoTeC Telemetry", extensions: ["ld"] }],
    });
    if (typeof file === "string") {
      await importMotec(file);
    }
  };

  const handleImportIbt = async () => {
    const file = await open({
      multiple: false,
      title: "Import iRacing .ibt Binary Telemetry Log",
      filters: [{ name: "iRacing Telemetry", extensions: ["ibt"] }],
    });
    if (typeof file === "string") {
      await importIbt(file);
    }
  };

  const handleImportCsv = async () => {
    if (!isTauriRuntime()) {
      csvFileRef.current?.click();
      return;
    }
    const file = await open({
      multiple: false,
      title: "Import Universal Telemetry CSV / TSV",
      filters: [{ name: "Telemetry CSV", extensions: ["csv", "tsv", "txt"] }],
    });
    if (typeof file === "string") {
      await importCsv(file);
    }
  };

  const handleApplySectorGates = async () => {
    if (!activeSession) return;
    try {
      const updated = await updateSectorGates(activeSession.id, s1Dist, s2Dist);
      applyUpdatedSession(updated);
      setStatusMsg(`Updated FIA sector gates: S1 at ${s1Dist} m, S2 at ${s2Dist} m.`);
    } catch (err) {
      setStatusMsg(String(err));
    }
  };

  const handleRemap = async (sourceId: string, targetId: string) => {
    if (!activeSession || !targetId) return;
    try {
      const updated = await remapChannel(activeSession.id, sourceId, targetId);
      applyUpdatedSession(updated);
      setStatusMsg(`Mapped "${sourceId}" → "${targetId}".`);
    } catch (err) {
      setStatusMsg(String(err));
    }
  };

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
      <input
        ref={csvFileRef}
        type="file"
        accept=".csv,.tsv,.txt"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            await importCsvContent(await f.text(), f.name.replace(/\.(csv|tsv|txt)$/i, ""));
            setStatusMsg(`Imported "${f.name}" into browser session.`);
          }
          e.target.value = "";
        }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Track Manager &amp; Universal Ingestion</h2>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            Hardware-agnostic importer for MoTeC .ld/.ldx, Universal CSV, removable SD/USB loggers, and sector gate editor
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={handleImportMotec} style={btnStyle(true)}>
            <FolderOpen size={13} /> Import MoTeC .ld
          </button>
          <button onClick={handleImportIbt} style={btnStyle(false)}>
            <FolderOpen size={13} /> Import iRacing .ibt
          </button>
          <button onClick={handleImportCsv} style={btnStyle(false)}>
            <FolderOpen size={13} /> Import CSV / TSV
          </button>
          <button
            onClick={() => downloadTextFile("driver-studio-sample-3lap.csv", buildSampleTelemetryCsv())}
            style={btnStyle(false)}
          >
            <Download size={13} /> Sample CSV
          </button>
          <button onClick={() => loadCircuitDemo("imola", "Formula")} style={btnStyle(false)}>
            Imola F1
          </button>
          <button onClick={() => loadCircuitDemo("monza", "GT3")} style={btnStyle(false)}>
            Monza GT3
          </button>
          <button onClick={() => loadCircuitDemo("spa", "GT3")} style={btnStyle(false)}>
            Spa GT3
          </button>
          <button onClick={() => loadCircuitDemo("istanbul", "Formula")} style={btnStyle(false)}>
            Istanbul Park F1
          </button>
          <button onClick={() => loadCircuitDemo("monaco", "Formula")} style={btnStyle(false)}>
            Monaco F1
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          style={{
            padding: "7px 12px",
            borderRadius: 6,
            background: "var(--accent-muted)",
            border: "1px solid var(--accent)",
            color: "var(--text-primary)",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          {statusMsg}
        </div>
      )}

      {/* SD Card / USB Drive Auto-Detect */}
      <section style={cardStyle}>
        <div style={cardHeaderStyle}>
          <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700 }}>
            <HardDrive size={14} style={{ color: "var(--accent)" }} /> Removable Drive / SD Card Auto-Detect
          </span>
          <button onClick={handleScanDrives} disabled={scanning} style={btnStyle(false)}>
            <RefreshCw size={12} /> {scanning ? "Scanning..." : "Scan SD / USB Drives"}
          </button>
        </div>
        <div style={{ padding: 12 }}>
          {detected.length === 0 ? (
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              Insert an SD card or USB stick from your MoTeC / AiM / Bosch / Marelli logger and click Scan.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {detected.map((f) => (
                <div
                  key={f.file_path}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    borderRadius: 5,
                    background: "var(--bg-panel-elevated)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: 11,
                  }}
                >
                  <div>
                    <strong className="mono">{f.drive_letter}</strong> {f.file_name}{" "}
                    <span style={{ color: "var(--text-muted)" }}>({f.format})</span>
                  </div>
                  {(f.format === "MoTeC .ld" || f.format === "iRacing .ibt" || f.format === "CSV / TSV") && (
                    <button
                      onClick={() =>
                        f.format === "MoTeC .ld"
                          ? importMotec(f.file_path)
                          : f.format === "iRacing .ibt"
                            ? importIbt(f.file_path)
                            : importCsv(f.file_path)
                      }
                      style={btnStyle(true)}
                    >
                      Import Session
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Track & Sector Gate Editor */}
      <section style={cardStyle}>
        <div style={cardHeaderStyle}>
          <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700 }}>
            <MapPin size={14} style={{ color: "var(--accent)" }} /> FIA Sector Gate Editor —{" "}
            {activeSession?.track_name ?? "No session"}
          </span>
          <button onClick={handleApplySectorGates} disabled={!activeSession} style={btnStyle(true)}>
            Apply Sector Gates
          </button>
        </div>
        <div style={{ padding: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
              <strong>Sector 1 End Gate</strong>
              <span className="mono">{s1Dist} m</span>
            </div>
            <input
              type="range"
              min={300}
              max={Math.max(400, s2Dist - 200)}
              value={s1Dist}
              onChange={(e) => setS1Dist(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </div>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
              <strong>Sector 2 End Gate</strong>
              <span className="mono">{s2Dist} m</span>
            </div>
            <input
              type="range"
              min={Math.min(lapLength - 300, s1Dist + 200)}
              max={Math.max(800, Math.round(lapLength - 200))}
              value={s2Dist}
              onChange={(e) => setS2Dist(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </div>
        </div>
      </section>

      {/* Universal Auto Channel Mapper */}
      <section style={cardStyle}>
        <div style={cardHeaderStyle}>
          <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700 }}>
            <SlidersHorizontal size={14} style={{ color: "var(--accent)" }} /> Auto Channel Mapper (
            {activeSession?.channels.length ?? 0} Channels)
          </span>
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
            Standardize heterogeneous logger names to canonical FIA schema
          </span>
        </div>
        <div style={{ overflowY: "auto", maxHeight: 320 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ background: "var(--bg-panel-elevated)", color: "var(--text-muted)", textAlign: "left" }}>
                <th style={thStyle}>Channel ID</th>
                <th style={thStyle}>Display Name</th>
                <th style={thStyle}>Category</th>
                <th style={thStyle}>Rate</th>
                <th style={thStyle}>Unit</th>
                <th style={thStyle}>Remap To Canonical</th>
              </tr>
            </thead>
            <tbody>
              {activeSession?.channels.map((ch) => (
                <tr key={ch.id} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  <td className="mono" style={tdStyle}>{ch.id}</td>
                  <td style={{ ...tdStyle, fontWeight: 600 }}>{ch.name}</td>
                  <td style={{ ...tdStyle, color: "var(--text-secondary)" }}>{ch.category}</td>
                  <td className="mono" style={tdStyle}>{ch.sample_rate_hz} Hz</td>
                  <td className="mono" style={tdStyle}>{ch.unit}</td>
                  <td style={tdStyle}>
                    <select
                      defaultValue=""
                      onChange={(e) => handleRemap(ch.id, e.target.value)}
                      style={{
                        background: "var(--bg-input)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border-subtle)",
                        borderRadius: 4,
                        padding: "2px 6px",
                        fontSize: 10,
                      }}
                    >
                      <option value="">Keep current</option>
                      {CANONICAL_TARGETS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
  padding: "9px 12px",
  background: "var(--bg-panel-elevated)",
  borderBottom: "1px solid var(--border-subtle)",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  fontSize: 12,
};

const thStyle: React.CSSProperties = {
  padding: "6px 10px",
  fontSize: 10,
  fontWeight: 700,
  borderBottom: "1px solid var(--border-subtle)",
};

const tdStyle: React.CSSProperties = { padding: "6px 10px" };

function btnStyle(primary: boolean): React.CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    gap: 5,
    padding: "5px 10px",
    borderRadius: 5,
    border: `1px solid ${primary ? "var(--accent)" : "var(--border-strong)"}`,
    background: primary ? "var(--accent-muted)" : "var(--bg-panel-elevated)",
    color: primary ? "var(--accent)" : "var(--text-primary)",
    fontSize: 11,
    fontWeight: 600,
  };
}
