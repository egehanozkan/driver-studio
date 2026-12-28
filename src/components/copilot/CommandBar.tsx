import React, { useEffect, useState } from "react";
import { Cpu, Play, Terminal, CheckCircle2, Edit3 } from "lucide-react";
import {
  createMathChannel,
  getLlamaStatus,
  runOfflineCopilot,
} from "../../lib/tauriApi";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import type { CopilotResponse, LlamaStatus } from "../../types/telemetry";

interface CommandBarProps {
  open: boolean;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  "Compute combined G force and plot it",
  "Calculate damper velocity for front left",
  "Apply lowpass filter to brake pressure",
  "Detect brake throttle overlap",
  "Show speed when throttle > 80%",
  "Open FFT vibration spectrum",
  "Detect heavy braking soft events",
];

export const CommandBar: React.FC<CommandBarProps> = ({ open, onClose }) => {
  const {
    activeSessionId,
    refLap,
    applyUpdatedSession,
    pinChannel,
    setActiveWorkbench,
    setActiveWorksheet,
  } = useTelemetryStore();

  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<CopilotResponse | null>(null);
  const [editableFormula, setEditableFormula] = useState("");
  const [editableName, setEditableName] = useState("");
  const [llamaStatus, setLlamaStatus] = useState<LlamaStatus | null>(null);

  useEffect(() => {
    if (!open) return;
    getLlamaStatus()
      .then(setLlamaStatus)
      .catch(() => setLlamaStatus(null));
  }, [open]);

  if (!open) return null;

  const executePrompt = async (text: string) => {
    if (!text.trim() || !activeSessionId || refLap == null) return;
    setBusy(true);
    setError(null);
    try {
      const [res, updatedSession] = await runOfflineCopilot(activeSessionId, refLap, text);
      setResponse(res);
      setEditableFormula(res.formula ?? "");
      setEditableName(res.channel_name ?? "Custom Math Channel");

      if (updatedSession) {
        applyUpdatedSession(updatedSession);
      }
      if (res.created_channel_id) {
        pinChannel(res.created_channel_id);
        setActiveWorkbench("analyze");
      }
      if (res.target_worksheet === "fft-events") {
        setActiveWorkbench("analyze");
        setActiveWorksheet("fft-events");
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const reapplyEditedFormula = async () => {
    if (!activeSessionId || !editableFormula.trim() || !response) return;
    setBusy(true);
    setError(null);
    try {
      const chId = response.created_channel_id ?? `math.edited_${Date.now()}`;
      const updated = await createMathChannel(activeSessionId, {
        id: chId,
        name: editableName.trim() || "Custom Math Channel",
        unit: response.unit ?? "-",
        expression: editableFormula.trim(),
        description: "Engineer-edited offline Math Channel formula",
      });
      applyUpdatedSession(updated);
      pinChannel(chId);
      setActiveWorkbench("analyze");
      setResponse({
        ...response,
        formula: editableFormula.trim(),
        channel_name: editableName.trim() || "Custom Math Channel",
        summary: `Re-evaluated formula "${editableFormula.trim()}" across all laps.`,
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0, 0, 0, 0.58)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        paddingTop: 72,
        zIndex: 60,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 640,
          maxWidth: "92vw",
          background: "var(--bg-panel)",
          border: "1px solid var(--border-strong)",
          borderTop: "2px solid var(--accent)",
          borderRadius: 2,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 12, color: "var(--accent)", letterSpacing: 0.4 }}>
            <Terminal size={14} /> OFFLINE MATH COPILOT
          </span>
          <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
            100% LOCAL · ZERO CLOUD · ESC to close
          </span>
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            executePrompt(prompt);
          }}
          style={{ display: "flex", gap: 8 }}
        >
          <input
            autoFocus
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder='Ask e.g. "Compute combined G force" or "formula: abs(imu.lat_g) * 10"'
            style={{
              flex: 1,
              padding: "9px 12px",
              background: "var(--bg-input)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-strong)",
              borderRadius: 6,
              fontSize: 12,
              outline: "none",
            }}
          />
          <button
            type="submit"
            disabled={busy || !activeSessionId}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "0 14px",
              borderRadius: 6,
              border: "none",
              background: "var(--accent)",
              color: "#061018",
              fontWeight: 700,
              fontSize: 12,
            }}
          >
            <Play size={13} /> {busy ? "Running..." : "Execute"}
          </button>
        </form>

        {/* Quick Chips */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip}
              onClick={() => {
                setPrompt(chip);
                executePrompt(chip);
              }}
              style={{
                padding: "4px 9px",
                borderRadius: 99,
                border: "1px solid var(--border-strong)",
                background: "var(--bg-panel-elevated)",
                color: "var(--text-secondary)",
                fontSize: 11,
                fontWeight: 500,
              }}
            >
              {chip}
            </button>
          ))}
        </div>

        {error && (
          <div style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid var(--delta-loss)", color: "var(--delta-loss)", fontSize: 11 }}>
            {error}
          </div>
        )}

        {/* Transparent Formula Inspector */}
        {response && (
          <div
            style={{
              background: "var(--bg-panel-elevated)",
              border: "1px solid var(--border-strong)",
              borderRadius: 8,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: "var(--delta-gain)", fontSize: 11 }}>
                <CheckCircle2 size={14} /> {response.intent}
              </span>
              <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
                {response.tier}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-primary)" }}>{response.summary}</div>

            {response.formula != null && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
                  <Edit3 size={11} /> TRANSPARENT FORMULA INSPECTOR (EDITABLE RUST AST)
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    value={editableName}
                    onChange={(e) => setEditableName(e.target.value)}
                    placeholder="Channel Name"
                    style={{
                      width: 190,
                      padding: "6px 8px",
                      background: "var(--bg-input)",
                      color: "var(--text-primary)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 5,
                      fontSize: 11,
                    }}
                  />
                  <input
                    className="mono"
                    type="text"
                    value={editableFormula}
                    onChange={(e) => setEditableFormula(e.target.value)}
                    style={{
                      flex: 1,
                      padding: "6px 8px",
                      background: "var(--bg-input)",
                      color: "var(--accent)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 5,
                      fontSize: 11,
                    }}
                  />
                  <button
                    onClick={reapplyEditedFormula}
                    disabled={busy}
                    style={{
                      padding: "0 12px",
                      borderRadius: 5,
                      border: "1px solid var(--accent)",
                      background: "var(--accent-muted)",
                      color: "var(--accent)",
                      fontWeight: 700,
                      fontSize: 11,
                    }}
                  >
                    Re-Apply
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Offline Engine Status Footer */}
        <div
          style={{
            paddingTop: 8,
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 10,
            color: "var(--text-muted)",
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <Cpu size={12} />
            Tier 1 Instant NLP: Active · Tier 2 Local GGUF:{" "}
            {llamaStatus?.available ? "Ready" : "Optional (Not installed)"}
          </span>
          <span>Zero data leaves your laptop</span>
        </div>
      </div>
    </div>
  );
};
