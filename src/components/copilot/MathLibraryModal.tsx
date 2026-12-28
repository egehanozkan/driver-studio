import React, { useState } from "react";
import { Calculator, Play, X } from "lucide-react";
import { createMathChannel } from "../../lib/tauriApi";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import type { MathChannelSpec } from "../../types/telemetry";

interface MathLibraryModalProps {
  open: boolean;
  onClose: () => void;
}

const PRESETS: MathChannelSpec[] = [
  { id: "math.combined_g", name: "Combined G-Force", unit: "g", expression: "sqrt(imu.lat_g^2 + imu.long_g^2)", description: "Resultant tyre grip magnitude" },
  { id: "math.damper_vel_fl", name: "Damper Velocity FL", unit: "mm/s", expression: "deriv(susp.pos_fl)", description: "Front-left bump/rebound velocity" },
  { id: "math.damper_vel_fr", name: "Damper Velocity FR", unit: "mm/s", expression: "deriv(susp.pos_fr)", description: "Front-right bump/rebound velocity" },
  { id: "math.brake_throttle_overlap", name: "Brake/Throttle Overlap", unit: "%", expression: "if(driver.brake_pressure_front > 5, driver.throttle, 0)", description: "Flags simultaneous brake & throttle" },
  { id: "math.brake_lp", name: "Brake Pressure (4 Hz LP)", unit: "bar", expression: "lowpass(driver.brake_pressure_front, 4)", description: "Low-pass smoothed braking trace" },
  { id: "math.speed_high_throttle", name: "Speed @ Throttle > 80%", unit: "km/h", expression: "if(driver.throttle > 80, vehicle.speed, 0)", description: "Full-power acceleration segments" },
  { id: "math.braking_power_idx", name: "Braking Power Index", unit: "bar·km/h", expression: "driver.brake_pressure_front * vehicle.speed", description: "Thermal brake load proxy" },
  { id: "math.aero_rake", name: "Aero Rake (Rear − Front)", unit: "mm", expression: "aero.ride_height_r - aero.ride_height_f", description: "Dynamic chassis rake angle proxy" },
];

export const MathLibraryModal: React.FC<MathLibraryModalProps> = ({ open, onClose }) => {
  const { activeSessionId, applyUpdatedSession, pinChannel } = useTelemetryStore();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("-");
  const [expression, setExpression] = useState("abs(imu.lat_g) * vehicle.speed / 100");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const applySpec = async (spec: MathChannelSpec) => {
    if (!activeSessionId) return;
    setBusy(true);
    setStatus(null);
    try {
      const updated = await createMathChannel(activeSessionId, spec);
      applyUpdatedSession(updated);
      pinChannel(spec.id);
      setStatus(`Applied & pinned "${spec.name}" [${spec.unit}].`);
    } catch (err) {
      setStatus(`Error: ${String(err)}`);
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
        background: "rgba(0,0,0,0.58)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 65,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 680,
          maxWidth: "94vw",
          maxHeight: "88vh",
          overflowY: "auto",
          background: "var(--bg-panel)",
          border: "1px solid var(--accent)",
          borderRadius: 10,
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 13, color: "var(--accent)" }}>
            <Calculator size={15} /> Math Channel Library &amp; Formula Builder
          </span>
          <button onClick={onClose} style={{ border: "none", background: "transparent", color: "var(--text-muted)" }}>
            <X size={16} />
          </button>
        </div>

        {/* One-Click Motorsport Presets */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              disabled={busy || !activeSessionId}
              onClick={() => applySpec(p)}
              style={{
                textAlign: "left",
                padding: "8px 10px",
                background: "var(--bg-panel-elevated)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                color: "var(--text-primary)",
                display: "flex",
                flexDirection: "column",
                gap: 3,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 700 }}>
                <span>{p.name}</span>
                <span className="mono" style={{ color: "var(--accent)" }}>{p.unit}</span>
              </div>
              <div className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>{p.expression}</div>
              <div style={{ fontSize: 10, color: "var(--text-secondary)" }}>{p.description}</div>
            </button>
          ))}
        </div>

        {/* Custom Formula Builder */}
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            background: "var(--bg-panel-elevated)",
            border: "1px solid var(--border-strong)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700 }}>Custom Deterministic Formula</div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="text"
              placeholder="Channel Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ ...inputStyle, flex: 1 }}
            />
            <input
              type="text"
              placeholder="Unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              style={{ ...inputStyle, width: 80 }}
            />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="mono"
              type="text"
              value={expression}
              onChange={(e) => setExpression(e.target.value)}
              style={{ ...inputStyle, flex: 1, color: "var(--accent)" }}
            />
            <button
              disabled={busy || !activeSessionId || !expression.trim()}
              onClick={() =>
                applySpec({
                  id: `math.custom_${Date.now()}`,
                  name: name.trim() || "Custom Math Channel",
                  unit: unit.trim() || "-",
                  expression: expression.trim(),
                  description: "Engineer-defined formula",
                })
              }
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "0 14px",
                borderRadius: 5,
                border: "none",
                background: "var(--accent)",
                color: "#061018",
                fontWeight: 700,
                fontSize: 11,
              }}
            >
              <Play size={12} /> Apply &amp; Pin
            </button>
          </div>
        </div>

        {status && (
          <div style={{ fontSize: 11, fontWeight: 600, color: status.startsWith("Error") ? "var(--delta-loss)" : "var(--delta-gain)" }}>
            {status}
          </div>
        )}
      </div>
    </div>
  );
};

const inputStyle: React.CSSProperties = {
  padding: "6px 8px",
  background: "var(--bg-input)",
  color: "var(--text-primary)",
  border: "1px solid var(--border-subtle)",
  borderRadius: 5,
  fontSize: 11,
};
