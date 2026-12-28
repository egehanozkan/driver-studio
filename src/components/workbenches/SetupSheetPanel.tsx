import React, { useEffect, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import type { SetupSheet } from "../../types/telemetry";

const STORAGE_KEY = "driver-studio.setup-sheets";

const DEFAULT_SHEETS: SetupSheet[] = [
  {
    id: "run-1-baseline",
    sessionName: "Imola Official Test — GT3",
    runLabel: "Run 1 — Baseline",
    timestamp: "09:30",
    trackTempC: 24,
    ambientTempC: 17,
    fuelLoadKg: 42,
    frontWingDeg: 4.0,
    rearWingDeg: 8.0,
    frontSpringNmm: 185,
    rearSpringNmm: 170,
    frontArb: "P3 (Soft)",
    rearArb: "P4 (Med)",
    camberF: -3.6,
    camberR: -2.8,
    coldPressFl: 1.62,
    coldPressFr: 1.64,
    coldPressRl: 1.66,
    coldPressRr: 1.67,
    hotPressFl: 1.93,
    hotPressFr: 1.97,
    hotPressRl: 1.91,
    hotPressRr: 1.92,
    driverFeedback: "Slight mid-corner push at Tosa; good rear stability through Acque Minerali.",
  },
  {
    id: "run-2-wing-arb",
    sessionName: "Imola Official Test — GT3",
    runLabel: "Run 2 — +1° FW / Stiffer Rear",
    timestamp: "11:10",
    trackTempC: 31,
    ambientTempC: 21,
    fuelLoadKg: 35,
    frontWingDeg: 5.0,
    rearWingDeg: 8.0,
    frontSpringNmm: 185,
    rearSpringNmm: 175,
    frontArb: "P3 (Soft)",
    rearArb: "P5 (Med-Stiff)",
    camberF: -3.8,
    camberR: -2.8,
    coldPressFl: 1.58,
    coldPressFr: 1.60,
    coldPressRl: 1.64,
    coldPressRr: 1.65,
    hotPressFl: 1.95,
    hotPressFr: 1.98,
    hotPressRl: 1.93,
    hotPressRr: 1.94,
    driverFeedback: "Sharper turn-in at Tamburello & Variante Alta; −0.38s gained in Sector 2.",
  },
];

function loadSheets(): SetupSheet[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SHEETS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_SHEETS;
  } catch {
    return DEFAULT_SHEETS;
  }
}

interface SetupSheetPanelProps {
  sessionName: string;
  onActiveSheetChange?: (sheet: SetupSheet | null) => void;
}

const COMPARE_ROWS: Array<{ key: keyof SetupSheet; label: string; unit?: string }> = [
  { key: "trackTempC", label: "Track Temp", unit: "°C" },
  { key: "ambientTempC", label: "Ambient Temp", unit: "°C" },
  { key: "fuelLoadKg", label: "Fuel Load", unit: "kg" },
  { key: "frontWingDeg", label: "Front Wing / Splitter", unit: "deg" },
  { key: "rearWingDeg", label: "Rear Wing", unit: "deg" },
  { key: "frontSpringNmm", label: "Front Spring", unit: "N/mm" },
  { key: "rearSpringNmm", label: "Rear Spring", unit: "N/mm" },
  { key: "frontArb", label: "Front ARB" },
  { key: "rearArb", label: "Rear ARB" },
  { key: "camberF", label: "Front Camber", unit: "deg" },
  { key: "camberR", label: "Rear Camber", unit: "deg" },
  { key: "coldPressFl", label: "Cold Press FL", unit: "bar" },
  { key: "coldPressFr", label: "Cold Press FR", unit: "bar" },
  { key: "coldPressRl", label: "Cold Press RL", unit: "bar" },
  { key: "coldPressRr", label: "Cold Press RR", unit: "bar" },
  { key: "hotPressFl", label: "Hot Press FL", unit: "bar" },
  { key: "hotPressFr", label: "Hot Press FR", unit: "bar" },
  { key: "hotPressRl", label: "Hot Press RL", unit: "bar" },
  { key: "hotPressRr", label: "Hot Press RR", unit: "bar" },
];

export const SetupSheetPanel: React.FC<SetupSheetPanelProps> = ({ sessionName, onActiveSheetChange }) => {
  const [sheets, setSheets] = useState<SetupSheet[]>(loadSheets);
  const [activeId, setActiveId] = useState<string>(() => loadSheets()[0]?.id ?? "");

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sheets));
    } catch {
      // ignore storage errors
    }
    const cur = sheets.find((s) => s.id === activeId) ?? sheets[0] ?? null;
    onActiveSheetChange?.(cur);
  }, [sheets, activeId, onActiveSheetChange]);

  const active = sheets.find((s) => s.id === activeId) ?? sheets[0];
  const baseline = sheets[0];

  const cloneRun = () => {
    if (!active) return;
    const nextNum = sheets.length + 1;
    const copy: SetupSheet = {
      ...active,
      id: `run-${Date.now()}`,
      sessionName,
      runLabel: `Run ${nextNum} — Copy`,
      timestamp: new Date().toTimeString().slice(0, 5),
      driverFeedback: "",
    };
    setSheets((prev) => [...prev, copy]);
    setActiveId(copy.id);
  };

  const updateField = <K extends keyof SetupSheet>(key: K, val: SetupSheet[K]) => {
    setSheets((prev) => prev.map((s) => (s.id === active.id ? { ...s, [key]: val } : s)));
  };

  const removeRun = (id: string) => {
    if (sheets.length <= 1) return;
    const next = sheets.filter((s) => s.id !== id);
    setSheets(next);
    setActiveId(next[0].id);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Run Selector Strip */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {sheets.map((s) => {
            const sel = s.id === active?.id;
            return (
              <span key={s.id} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                <button
                  onClick={() => setActiveId(s.id)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 5,
                    border: `1px solid ${sel ? "var(--accent)" : "var(--border-strong)"}`,
                    background: sel ? "var(--accent-muted)" : "var(--bg-panel-elevated)",
                    color: sel ? "var(--accent)" : "var(--text-primary)",
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {s.runLabel} <span className="mono" style={{ opacity: 0.65 }}>{s.timestamp}</span>
                </button>
                {sheets.length > 1 && (
                  <button
                    onClick={() => removeRun(s.id)}
                    title="Delete run"
                    style={{ border: "none", background: "transparent", color: "var(--text-muted)", padding: "0 3px" }}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </span>
            );
          })}
        </div>
        <button
          onClick={cloneRun}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 5,
            padding: "5px 10px",
            borderRadius: 5,
            border: "1px solid var(--accent)",
            background: "var(--accent-muted)",
            color: "var(--accent)",
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          <Plus size={13} /> <Copy size={12} /> Clone Run
        </button>
      </div>

      {/* Side-by-Side Comparison Table */}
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
            padding: "8px 12px",
            background: "var(--bg-panel-elevated)",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            justifyContent: "space-between",
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          <span>Setup Sheet &amp; Run Log Comparison (Changed Values Highlighted)</span>
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Saved locally in browser / app</span>
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead>
            <tr style={{ background: "var(--bg-panel)", color: "var(--text-muted)", textAlign: "left" }}>
              <th style={thStyle}>Parameter</th>
              {sheets.map((s) => (
                <th key={s.id} style={thStyle}>
                  {s.runLabel}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARE_ROWS.map((row) => (
              <tr key={row.key} style={{ borderTop: "1px solid var(--border-subtle)" }}>
                <td style={{ ...tdStyle, fontWeight: 600 }}>
                  {row.label} {row.unit && <span style={{ color: "var(--text-muted)" }}>[{row.unit}]</span>}
                </td>
                {sheets.map((s) => {
                  const val = s[row.key];
                  const baseVal = baseline?.[row.key];
                  const changed = baseline && s.id !== baseline.id && String(val) !== String(baseVal);
                  const isActive = s.id === active?.id;
                  return (
                    <td
                      key={s.id}
                      className="mono"
                      style={{
                        ...tdStyle,
                        background: changed ? "var(--accent-muted)" : undefined,
                        color: changed ? "var(--accent)" : "var(--text-primary)",
                        fontWeight: changed ? 700 : 500,
                      }}
                    >
                      {isActive ? (
                        <input
                          type={typeof val === "number" ? "number" : "text"}
                          step={typeof val === "number" ? "0.01" : undefined}
                          value={val}
                          onChange={(e) => {
                            const nextVal = typeof val === "number" ? Number(e.target.value) : e.target.value;
                            updateField(row.key, nextVal as never);
                          }}
                          style={{
                            width: 110,
                            padding: "2px 6px",
                            background: "var(--bg-input)",
                            color: "inherit",
                            border: "1px solid var(--border-strong)",
                            borderRadius: 4,
                            fontSize: 11,
                          }}
                        />
                      ) : (
                        String(val)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        {active && (
          <div style={{ padding: 10, borderTop: "1px solid var(--border-subtle)" }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)", marginBottom: 4 }}>
              ACTIVE RUN — DRIVER FEEDBACK &amp; BALANCE NOTES ({active.runLabel})
            </div>
            <input
              type="text"
              value={active.runLabel}
              onChange={(e) => updateField("runLabel", e.target.value)}
              style={{
                width: 280,
                padding: "4px 8px",
                marginBottom: 6,
                background: "var(--bg-input)",
                color: "var(--text-primary)",
                border: "1px solid var(--border-strong)",
                borderRadius: 4,
                fontSize: 11,
                fontWeight: 600,
              }}
            />
            <textarea
              rows={2}
              value={active.driverFeedback}
              onChange={(e) => updateField("driverFeedback", e.target.value)}
              placeholder="Document entry/mid/exit balance, kerb absorption, traction..."
              style={{
                width: "100%",
                padding: 7,
                background: "var(--bg-input)",
                color: "var(--text-primary)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 5,
                fontSize: 11,
                fontFamily: "inherit",
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};

const thStyle: React.CSSProperties = { padding: "6px 10px", fontSize: 10, fontWeight: 700 };
const tdStyle: React.CSSProperties = { padding: "5px 10px" };
