import React from "react";
import { Keyboard, X } from "lucide-react";

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: "Ctrl + K", action: "Open Offline AI Race Engineer Copilot" },
  { keys: "?", action: "Show / Hide Keyboard Shortcuts Reference" },
  { keys: "Alt + 1", action: "Switch to Analyze Workbench" },
  { keys: "Alt + 2", action: "Switch to Reports & Debrief Workbench" },
  { keys: "Alt + 3", action: "Switch to Track & Sessions Workbench" },
  { keys: "Alt + 4", action: "Switch to CAN & Diagnostics Workbench" },
  { keys: "Shift + T", action: "Toggle Pit-Wall Dark ↔ Trackside Sunlight" },
  { keys: "Shift + X", action: "Toggle X-Axis Distance (m) ↔ Time (s)" },
  { keys: "Drag on Chart", action: "Zoom Horizontally into Track Zone" },
  { keys: "Double-Click Chart", action: "Reset Zoom to Full Lap" },
  { keys: "Esc", action: "Close Active Modal" },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.58)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 70,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 480,
          maxWidth: "92vw",
          background: "var(--bg-panel)",
          border: "1px solid var(--accent)",
          borderRadius: 10,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 13, color: "var(--accent)" }}>
            <Keyboard size={15} /> Keyboard Shortcuts
          </span>
          <button onClick={onClose} style={{ border: "none", background: "transparent", color: "var(--text-muted)" }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "6px 10px",
                background: "var(--bg-panel-elevated)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 5,
                fontSize: 11,
              }}
            >
              <span style={{ color: "var(--text-secondary)" }}>{s.action}</span>
              <kbd
                className="mono"
                style={{
                  padding: "2px 7px",
                  borderRadius: 4,
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-strong)",
                  color: "var(--accent)",
                  fontSize: 10,
                  fontWeight: 700,
                }}
              >
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
