import React from "react";
import { AlertTriangle } from "lucide-react";
import type { SoftEventHit } from "../../types/telemetry";

interface SoftEventsPanelProps {
  events: SoftEventHit[];
  onJumpToEvent: (startDistM: number, endDistM: number) => void;
}

export const SoftEventsPanel: React.FC<SoftEventsPanelProps> = ({ events, onJumpToEvent }) => {
  return (
    <div
      style={{
        background: "var(--bg-panel)",
        border: "1px solid var(--border-subtle)",
        borderRadius: 6,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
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
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <AlertTriangle size={13} style={{ color: "var(--warn)" }} />
          Detected Soft Events ({events.length})
        </span>
        <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Click row to zoom & inspect</span>
      </div>

      {events.length === 0 ? (
        <div style={{ padding: 16, color: "var(--text-muted)", fontSize: 12 }}>
          No Soft Events triggered on this lap.
        </div>
      ) : (
        <div style={{ overflowY: "auto", maxHeight: 280 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ background: "var(--bg-panel-elevated)", color: "var(--text-muted)", textAlign: "left" }}>
                <th style={thStyle}>Event</th>
                <th style={thStyle}>Category</th>
                <th style={thStyle}>Track Zone</th>
                <th style={thStyle}>Duration</th>
                <th style={{ ...thStyle, textAlign: "right" }}>Peak</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev, idx) => (
                <tr
                  key={`${ev.rule_name}-${idx}`}
                  onClick={() => onJumpToEvent(ev.start_distance_m, ev.end_distance_m)}
                  style={{ cursor: "pointer", borderBottom: "1px solid var(--border-subtle)" }}
                >
                  <td style={{ ...tdStyle, fontWeight: 600 }}>{ev.rule_name}</td>
                  <td style={{ ...tdStyle, color: "var(--text-secondary)" }}>{ev.category}</td>
                  <td className="mono" style={tdStyle}>
                    {Math.round(ev.start_distance_m)}–{Math.round(ev.end_distance_m)} m
                  </td>
                  <td className="mono" style={tdStyle}>
                    {ev.duration_s.toFixed(2)} s
                  </td>
                  <td className="mono" style={{ ...tdStyle, textAlign: "right", fontWeight: 700, color: "var(--accent)" }}>
                    {ev.peak_value.toFixed(1)} {ev.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const thStyle: React.CSSProperties = {
  padding: "6px 10px",
  fontSize: 10,
  fontWeight: 700,
  borderBottom: "1px solid var(--border-subtle)",
};

const tdStyle: React.CSSProperties = {
  padding: "6px 10px",
};
