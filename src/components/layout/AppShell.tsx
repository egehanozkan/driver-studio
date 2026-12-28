import React, { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Activity,
  BookOpen,
  Cpu,
  Download,
  FileBarChart2,
  FolderOpen,
  HelpCircle,
  MapPin,
  Moon,
  Sun,
  Terminal,
} from "lucide-react";
import { inferCircuitSlug, inferVehicleClass } from "../../lib/sessionStateSync";
import { isTauriRuntime } from "../../lib/tauriApi";
import { checkForAppUpdate, type AvailableAppUpdate } from "../../lib/updater";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import type { WorkbenchId } from "../../types/telemetry";
import { LapSidebar } from "./LapSidebar";
import { AnalyzeWorkbench } from "../workbenches/AnalyzeWorkbench";
import { TrackSessionsWorkbench } from "../workbenches/TrackSessionsWorkbench";
import { CanDiagnosticsWorkbench } from "../workbenches/CanDiagnosticsWorkbench";
import { ReportsDebriefWorkbench } from "../workbenches/ReportsDebriefWorkbench";
import { CommandBar } from "../copilot/CommandBar";
import { KeyboardShortcutsModal } from "./KeyboardShortcutsModal";
import { OnboardingTourModal } from "./OnboardingTourModal";

const ONBOARDING_KEY = "driver-studio.onboarding-v1";

const WORKBENCHES: { id: WorkbenchId; label: string; icon: React.ReactNode }[] = [
  { id: "analyze", label: "Analyze", icon: <Activity size={15} /> },
  { id: "reports", label: "Reports & Debrief", icon: <FileBarChart2 size={15} /> },
  { id: "tracks", label: "Track & Sessions", icon: <MapPin size={15} /> },
  { id: "can", label: "CAN & Diagnostics", icon: <Cpu size={15} /> },
];

export const AppShell: React.FC = () => {
  const {
    theme,
    toggleTheme,
    activeWorkbench,
    setActiveWorkbench,
    xAxisMode,
    setXAxisMode,
    sessions,
    activeSessionId,
    loadCircuitDemo,
    importCsv,
    importCsvContent,
    importMotec,
    importIbt,
    loading,
    error,
  } = useTelemetryStore();

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const activeCircuit = inferCircuitSlug(activeSession);
  const activeClass = inferVehicleClass(activeSession);

  const [copilotOpen, setCopilotOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(() => {
    try {
      return window.localStorage.getItem(ONBOARDING_KEY) !== "seen";
    } catch {
      return true;
    }
  });
  const [dragOver, setDragOver] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<AvailableAppUpdate | null>(null);
  const [updatingPct, setUpdatingPct] = useState<number | null>(null);
  const browserFileRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      checkForAppUpdate().then((u) => {
        if (u) setAvailableUpdate(u);
      });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, []);

  const handleInstallUpdate = async () => {
    if (!availableUpdate || updatingPct !== null) return;
    setUpdatingPct(0);
    try {
      await availableUpdate.install((pct) => setUpdatingPct(pct ?? 0));
    } catch {
      setUpdatingPct(null);
    }
  };

  const dismissTour = () => {
    try {
      window.localStorage.setItem(ONBOARDING_KEY, "seen");
    } catch {
      // ignore storage issues
    }
    setTourOpen(false);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCopilotOpen((v) => !v);
        setShortcutsOpen(false);
      } else if (e.key === "Escape") {
        setCopilotOpen(false);
        setShortcutsOpen(false);
        dismissTour();
      } else if (inField) {
        return;
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (e.altKey && e.key === "1") {
        e.preventDefault(); setActiveWorkbench("analyze");
      } else if (e.altKey && e.key === "2") {
        e.preventDefault(); setActiveWorkbench("reports");
      } else if (e.altKey && e.key === "3") {
        e.preventDefault(); setActiveWorkbench("tracks");
      } else if (e.altKey && e.key === "4") {
        e.preventDefault(); setActiveWorkbench("can");
      } else if (e.shiftKey && e.key.toLowerCase() === "t") {
        e.preventDefault(); toggleTheme();
      } else if (e.shiftKey && e.key.toLowerCase() === "x") {
        e.preventDefault(); setXAxisMode(xAxisMode === "distance" ? "time" : "distance");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setActiveWorkbench, toggleTheme, setXAxisMode, xAxisMode]);

  const handleImportFile = async () => {
    if (!isTauriRuntime()) {
      browserFileRef.current?.click();
      return;
    }
    try {
      const selected = await open({
        multiple: false,
        title: "Import Telemetry (.ld / .ibt / .csv / .tsv)",
        filters: [{ name: "Telemetry Logs", extensions: ["ld", "ibt", "csv", "tsv", "txt"] }],
      });
      if (typeof selected === "string") {
        const lower = selected.toLowerCase();
        if (lower.endsWith(".ld")) {
          await importMotec(selected);
        } else if (lower.endsWith(".ibt")) {
          await importIbt(selected);
        } else {
          await importCsv(selected);
        }
      }
    } catch (err) {
      console.error("Import cancelled or failed:", err);
    }
  };

  const handleBrowserFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const baseName = file.name.replace(/\.(csv|tsv|txt)$/i, "");
    await importCsvContent(text, baseName);
  };

  const switchCircuit = (track: string, cls: "Formula" | "GT3" | "MotoGP") => {
    loadCircuitDemo(track, cls);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && /\.(csv|tsv|txt)$/i.test(file.name)) {
          await handleBrowserFile(file);
        }
      }}
      style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", position: "relative" }}
    >
      <input
        ref={browserFileRef}
        type="file"
        accept=".csv,.tsv,.txt"
        hidden
        onChange={async (e) => {
          await handleBrowserFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {dragOver && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(56, 189, 248, 0.12)",
            border: "2px dashed var(--accent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 80,
            pointerEvents: "none",
            fontSize: 16,
            fontWeight: 700,
            color: "var(--accent)",
          }}
        >
          Drop Telemetry CSV / TSV to Import
        </div>
      )}

      {/* Compact Pit-Wall Instrument Top Bar */}
      <header
        style={{
          height: 36,
          padding: "0 10px",
          background: "var(--bg-panel)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 3, height: 14, background: "var(--accent)", display: "inline-block" }} />
            <span className="mono" style={{ fontWeight: 800, fontSize: 12, letterSpacing: 0.7 }}>
              DRIVER STUDIO
            </span>
          </div>

          <div style={{ height: 16, width: 1, background: "var(--border-strong)" }} />

          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <select
              value={activeCircuit}
              onChange={(e) => {
                if (e.target.value !== "custom") {
                  switchCircuit(e.target.value, activeClass ?? "GT3");
                }
              }}
              style={{
                background: "var(--bg-input)",
                color: "var(--text-primary)",
                border: "1px solid var(--border-strong)",
                borderRadius: 2,
                padding: "3px 6px",
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              {activeCircuit === "custom" && activeSession && (
                <option value="custom" disabled>
                  {(activeSession.track_name || activeSession.name) + " (Custom)"}
                </option>
              )}
              <option value="imola">Imola (4.91 km)</option>
              <option value="monza">Monza (5.79 km)</option>
              <option value="spa">Spa-Francorchamps (7.00 km)</option>
              <option value="istanbul">Istanbul Park (5.34 km)</option>
              <option value="monaco">Monaco (3.34 km)</option>
            </select>

            {(
              [
                { id: "Formula", label: "F1" },
                { id: "GT3", label: "GT3" },
                { id: "MotoGP", label: "MotoGP" },
              ] as const
            ).map((cls) => (
              <button
                key={cls.id}
                disabled={loading}
                onClick={() => switchCircuit(activeCircuit === "custom" ? "imola" : activeCircuit, cls.id)}
                style={toolbarBtnStyle(activeClass === cls.id)}
              >
                {cls.label}
              </button>
            ))}

            <button onClick={handleImportFile} disabled={loading} style={toolbarBtnStyle(false)}>
              <FolderOpen size={12} /> Open Log
            </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {availableUpdate && (
            <button
              onClick={handleInstallUpdate}
              disabled={updatingPct !== null}
              title={`Download and install Driver Studio v${availableUpdate.version}`}
              style={{
                ...toolbarBtnStyle(true),
                borderColor: "var(--delta-gain)",
                color: "var(--delta-gain)",
              }}
            >
              <Download size={12} />
              {updatingPct !== null
                ? `Updating ${updatingPct}%`
                : `Update v${availableUpdate.version}`}
            </button>
          )}

          <div
            style={{
              display: "flex",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 2,
              padding: 1,
            }}
          >
            <button onClick={() => setXAxisMode("distance")} style={axisSegmentStyle(xAxisMode === "distance")}>
              Dist [m]
            </button>
            <button onClick={() => setXAxisMode("time")} style={axisSegmentStyle(xAxisMode === "time")}>
              Time [s]
            </button>
          </div>

          <button
            onClick={() => setCopilotOpen(true)}
            style={{
              ...toolbarBtnStyle(false),
              borderColor: "var(--accent)",
              color: "var(--accent)",
            }}
          >
            <Terminal size={12} /> Math Copilot <span className="mono" style={{ opacity: 0.7 }}>Ctrl+K</span>
          </button>

          <button onClick={toggleTheme} title="Toggle Pit-Wall Dark / Trackside Sunlight (Shift+T)" style={toolbarBtnStyle(false)}>
            {theme === "pitwall-dark" ? <Sun size={12} /> : <Moon size={12} />}
            {theme === "pitwall-dark" ? "Sunlight" : "Dark"}
          </button>

          <button onClick={() => setTourOpen(true)} title="Quick Start Guide" style={toolbarBtnStyle(false)}>
            <BookOpen size={12} /> Guide
          </button>

          <button onClick={() => setShortcutsOpen(true)} title="Keyboard Shortcuts (?)" style={toolbarBtnStyle(false)}>
            <HelpCircle size={12} />
          </button>
        </div>
      </header>

      {error && (
        <div
          style={{
            background: "rgba(239, 68, 68, 0.14)",
            borderBottom: "1px solid var(--delta-loss)",
            color: "var(--delta-loss)",
            padding: "3px 10px",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          Engine Error: {error}
        </div>
      )}

      {/* Main Workspace */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
        <nav
          style={{
            width: 52,
            background: "var(--bg-panel-elevated)",
            borderRight: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "6px 3px",
            gap: 4,
          }}
        >
          {WORKBENCHES.map((wb) => {
            const active = wb.id === activeWorkbench;
            return (
              <button
                key={wb.id}
                onClick={() => setActiveWorkbench(wb.id)}
                title={wb.label}
                style={{
                  width: 44,
                  padding: "7px 2px",
                  borderRadius: 2,
                  border: `1px solid ${active ? "var(--accent)" : "transparent"}`,
                  background: active ? "var(--accent-muted)" : "transparent",
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 3,
                  fontSize: 9,
                  fontWeight: 700,
                  textAlign: "center",
                }}
              >
                {wb.icon}
                <span style={{ lineHeight: 1.1 }}>{wb.label.split(" ")[0]}</span>
              </button>
            );
          })}
        </nav>

        <LapSidebar />

        <main style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          {activeWorkbench === "analyze" && <AnalyzeWorkbench />}
          {activeWorkbench === "tracks" && <TrackSessionsWorkbench />}
          {activeWorkbench === "can" && <CanDiagnosticsWorkbench />}
          {activeWorkbench === "reports" && <ReportsDebriefWorkbench />}
        </main>
      </div>

      {/* Bottom Engineering Status Bar */}
      <footer
        className="mono"
        style={{
          height: 22,
          padding: "0 10px",
          background: "var(--bg-panel)",
          borderTop: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 10,
          color: "var(--text-muted)",
        }}
      >
        <span>
          {isTauriRuntime() ? "ENGINE: RUST NATIVE" : "ENGINE: WEB PREVIEW"} ·{" "}
          {activeSession ? `${activeSession.track_name} · ${activeSession.vehicle_profile}` : "NO SESSION"}
        </span>
        <span>
          {activeSession ? `${activeSession.channels.length} CH · ${activeSession.laps.length} LAPS · ${activeSession.source_format}` : "READY"} · SHORTCUTS: ?
        </span>
      </footer>

      <CommandBar open={copilotOpen} onClose={() => setCopilotOpen(false)} />
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <OnboardingTourModal open={tourOpen} onClose={dismissTour} />
    </div>
  );
};

function toolbarBtnStyle(active: boolean): React.CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    gap: 4,
    padding: "3px 8px",
    borderRadius: 2,
    border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
    background: active ? "var(--accent-muted)" : "var(--bg-panel-elevated)",
    color: active ? "var(--accent)" : "var(--text-primary)",
    fontSize: 11,
    fontWeight: 600,
  };
}

function axisSegmentStyle(active: boolean): React.CSSProperties {
  return {
    padding: "2px 8px",
    borderRadius: 2,
    border: "none",
    background: active ? "var(--accent)" : "transparent",
    color: active ? "#061018" : "var(--text-secondary)",
    fontSize: 11,
    fontWeight: 700,
  };
}
