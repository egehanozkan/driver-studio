import React, { useMemo } from "react";
import type { BinarySeriesPayload } from "../../types/telemetry";

interface TyreAeroPanelProps {
  refSeriesMap: Record<string, BinarySeriesPayload>;
  cursorX: number | null;
}

function sampleAt(payload: BinarySeriesPayload | undefined, x: number | null): number | null {
  if (!payload || payload.x.length === 0 || !payload.series[0]) return null;
  const xs = payload.x;
  const ys = payload.series[0];
  if (x == null) {
    let sum = 0;
    for (let i = 0; i < ys.length; i++) sum += ys[i];
    return sum / ys.length;
  }
  let lo = 0;
  let hi = xs.length - 1;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[hi]) return ys[hi];
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  return ys[lo];
}

function tempColor(c: number | null): string {
  if (c == null) return "var(--bg-panel-elevated)";
  if (c < 72) return "#2563eb"; // Cold blue
  if (c < 84) return "#0891b2"; // Warming cyan
  if (c <= 96) return "#16a34a"; // Optimal window green
  if (c <= 104) return "#d97706"; // Hot amber
  return "#dc2626"; // Overheat red
}

interface CornerCardProps {
  label: string;
  tIn: number | null;
  tMid: number | null;
  tOut: number | null;
  pressBar: number | null;
  coldRefBar?: number;
}

const CornerCard: React.FC<CornerCardProps> = ({
  label,
  tIn,
  tMid,
  tOut,
  pressBar,
  coldRefBar = 1.65,
}) => {
  const deltaP = pressBar != null ? pressBar - coldRefBar : null;
  return (
    <div
      style={{
        background: "var(--bg-panel-elevated)",
        border: "1px solid var(--border-strong)",
        borderRadius: 8,
        padding: 10,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, fontWeight: 700 }}>
        <span>{label}</span>
        <span className="mono" style={{ color: "var(--accent)" }}>
          {pressBar != null ? `${pressBar.toFixed(2)} bar` : "--"}
        </span>
      </div>

      {/* Inner / Mid / Outer thermal bars */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4 }}>
        {[
          { k: "IN", v: tIn },
          { k: "MID", v: tMid },
          { k: "OUT", v: tOut },
        ].map((z) => (
          <div
            key={z.k}
            style={{
              background: tempColor(z.v),
              color: "#ffffff",
              borderRadius: 4,
              padding: "6px 4px",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 9, opacity: 0.85, fontWeight: 700 }}>{z.k}</div>
            <div className="mono" style={{ fontSize: 12, fontWeight: 800 }}>
              {z.v != null ? `${z.v.toFixed(0)}°` : "--"}
            </div>
          </div>
        ))}
      </div>

      <div className="mono" style={{ fontSize: 10, color: "var(--text-secondary)", display: "flex", justifyContent: "space-between" }}>
        <span>Cold→Hot ΔP:</span>
        <span>{deltaP != null ? `${deltaP >= 0 ? "+" : ""}${deltaP.toFixed(2)} bar` : "--"}</span>
      </div>
    </div>
  );
};

export const TyreAeroPanel: React.FC<TyreAeroPanelProps> = ({ refSeriesMap, cursorX }) => {
  const vals = useMemo(() => {
    const g = (id: string) => sampleAt(refSeriesMap[id], cursorX);
    const rhF = g("aero.ride_height_f");
    const rhR = g("aero.ride_height_r");
    const rake = rhF != null && rhR != null ? rhR - rhF : null;
    const bal = g("aero.balance_pct");
    return {
      fl: { in: g("tyre.temp_fl_in"), mid: g("tyre.temp_fl_mid"), out: g("tyre.temp_fl_out"), p: g("tyre.press_fl") },
      fr: { in: g("tyre.temp_fr_in"), mid: g("tyre.temp_fr_mid"), out: g("tyre.temp_fr_out"), p: g("tyre.press_fr") },
      rl: { in: g("tyre.temp_rl_in"), mid: g("tyre.temp_rl_mid"), out: g("tyre.temp_rl_out"), p: g("tyre.press_rl") },
      rr: { in: g("tyre.temp_rr_in"), mid: g("tyre.temp_rr_mid"), out: g("tyre.temp_rr_out"), p: g("tyre.press_rr") },
      rhF,
      rhR,
      rake,
      bal,
    };
  }, [refSeriesMap, cursorX]);

  const balClamped = Math.max(0, Math.min(100, vals.bal ?? 44));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          background: "var(--bg-panel)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 8,
          padding: 12,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <strong style={{ fontSize: 12 }}>Tyre Thermal Map (Inner / Mid / Outer) &amp; Pressures</strong>
          <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
            {cursorX != null ? `Snapshot @ ${Math.round(cursorX)} m` : "Lap Average"} · Optimal: 84–96°C
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 1fr", gap: 12, alignItems: "center" }}>
          <CornerCard label="FRONT LEFT (FL)" tIn={vals.fl.in} tMid={vals.fl.mid} tOut={vals.fl.out} pressBar={vals.fl.p} />
          <div style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 10, fontWeight: 700, letterSpacing: 0.6 }}>
            FRONT AXLE
          </div>
          <CornerCard label="FRONT RIGHT (FR)" tIn={vals.fr.in} tMid={vals.fr.mid} tOut={vals.fr.out} pressBar={vals.fr.p} />

          <CornerCard label="REAR LEFT (RL)" tIn={vals.rl.in} tMid={vals.rl.mid} tOut={vals.rl.out} pressBar={vals.rl.p} />
          <div style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 10, fontWeight: 700, letterSpacing: 0.6 }}>
            REAR AXLE
          </div>
          <CornerCard label="REAR RIGHT (RR)" tIn={vals.rr.in} tMid={vals.rr.mid} tOut={vals.rr.out} pressBar={vals.rr.p} />
        </div>
      </div>

      {/* Aero Platform & Rake Bar */}
      <div
        style={{
          background: "var(--bg-panel)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 8,
          padding: 12,
        }}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 10 }}>
          {[
            { label: "FRONT RIDE HEIGHT", val: vals.rhF != null ? `${vals.rhF.toFixed(1)} mm` : "--" },
            { label: "REAR RIDE HEIGHT", val: vals.rhR != null ? `${vals.rhR.toFixed(1)} mm` : "--" },
            { label: "RAKE (REAR − FRONT)", val: vals.rake != null ? `${vals.rake.toFixed(1)} mm` : "--" },
            { label: "AERO BALANCE (FRONT)", val: vals.bal != null ? `${vals.bal.toFixed(1)} %` : "--" },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                background: "var(--bg-panel-elevated)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                padding: "8px 10px",
              }}
            >
              <div style={{ fontSize: 9, fontWeight: 700, color: "var(--text-muted)" }}>{item.label}</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 800, color: "var(--accent)", marginTop: 2 }}>
                {item.val}
              </div>
            </div>
          ))}
        </div>

        <div style={{ fontSize: 10, color: "var(--text-muted)", marginBottom: 4, display: "flex", justifyContent: "space-between" }}>
          <span>Rearward Downforce</span>
          <span>Front Aero Balance ({balClamped.toFixed(1)}% F / {(100 - balClamped).toFixed(1)}% R)</span>
          <span>Forward Downforce</span>
        </div>
        <div style={{ height: 10, background: "var(--bg-panel-elevated)", borderRadius: 99, position: "relative", overflow: "hidden" }}>
          <div style={{ width: `${balClamped}%`, height: "100%", background: "var(--accent)", borderRadius: 99 }} />
        </div>
      </div>
    </div>
  );
};
