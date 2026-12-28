import React, { useMemo, useState } from "react";
import { Flag, Search, Layers } from "lucide-react";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import type { LapType } from "../../types/telemetry";

function formatLapTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}:${rem < 10 ? "0" : ""}${rem.toFixed(3)}`;
}

function lapBadgeStyle(lapType: LapType): React.CSSProperties {
  if (lapType === "FlyingLap") {
    return { background: "var(--badge-fly-bg)", color: "var(--badge-fly-fg)" };
  }
  if (lapType === "OutLap") {
    return { background: "var(--badge-out-bg)", color: "var(--badge-out-fg)" };
  }
  return { background: "var(--badge-in-bg)", color: "var(--badge-in-fg)" };
}

function lapShortLabel(lapType: LapType): string {
  if (lapType === "FlyingLap") return "FLY";
  if (lapType === "OutLap") return "OUT";
  return "IN";
}

export const LapSidebar: React.FC = () => {
  const {
    sessions,
    activeSessionId,
    refLap,
    compLap,
    customChannels,
    setActiveSession,
    setRefLap,
    setCompLap,
    toggleCustomChannel,
  } = useTelemetryStore();

  const [channelQuery, setChannelQuery] = useState("");
  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  const bestTime = useMemo(() => {
    if (!activeSession || activeSession.best_lap_number == null) return null;
    return activeSession.laps.find((l) => l.lap_number === activeSession.best_lap_number)?.lap_time_s ?? null;
  }, [activeSession]);

  const filteredChannels = useMemo(() => {
    if (!activeSession) return [];
    const q = channelQuery.trim().toLowerCase();
    if (!q) return activeSession.channels;
    return activeSession.channels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q),
    );
  }, [activeSession, channelQuery]);

  return (
    <aside
      style={{
        width: 278,
        minWidth: 250,
        background: "var(--bg-panel)",
        borderRight: "1px solid var(--border-subtle)",
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* Session Selector */}
      <div style={{ padding: "10px 10px 8px", borderBottom: "1px solid var(--border-subtle)" }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)", letterSpacing: 0.6, marginBottom: 6 }}>
          ACTIVE SESSION
        </div>
        <select
          value={activeSessionId ?? ""}
          onChange={(e) => setActiveSession(e.target.value)}
          style={{
            width: "100%",
            background: "var(--bg-input)",
            color: "var(--text-primary)",
            border: "1px solid var(--border-strong)",
            borderRadius: 5,
            padding: "5px 8px",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {activeSession && (
          <div style={{ marginTop: 6, fontSize: 10, color: "var(--text-muted)", display: "flex", justifyContent: "space-between" }}>
            <span>{activeSession.vehicle_profile}</span>
            <span>{activeSession.source_format}</span>
          </div>
        )}
      </div>

      {/* Lap List */}
      <div style={{ flex: "0 0 auto", maxHeight: "44%", display: "flex", flexDirection: "column", borderBottom: "1px solid var(--border-subtle)" }}>
        <div
          style={{
            padding: "7px 10px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "var(--bg-panel-elevated)",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 10, letterSpacing: 0.5 }}>
            <Flag size={12} /> LAPS ({activeSession?.laps.length ?? 0})
          </span>
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>R = Ref · C = Comp</span>
        </div>

        <div style={{ overflowY: "auto", padding: 6, display: "flex", flexDirection: "column", gap: 4 }}>
          {activeSession?.laps.map((lap) => {
            const isRef = lap.lap_number === refLap;
            const isComp = lap.lap_number === compLap;
            const gap = bestTime != null && lap.lap_type === "FlyingLap" ? lap.lap_time_s - bestTime : null;

            return (
              <div
                key={lap.lap_number}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "4px 6px",
                  borderRadius: 2,
                  background: isRef || isComp ? "var(--bg-panel-elevated)" : "transparent",
                  border: `1px solid ${
                    isRef ? "var(--ref-color)" : isComp ? "var(--comp-color)" : "var(--border-subtle)"
                  }`,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className="mono" style={{ fontWeight: 700, width: 22 }}>
                    L{lap.lap_number}
                  </span>
                  <span
                    style={{
                      ...lapBadgeStyle(lap.lap_type),
                      fontSize: 9,
                      fontWeight: 700,
                      padding: "1px 5px",
                      borderRadius: 3,
                    }}
                  >
                    {lapShortLabel(lap.lap_type)}
                  </span>
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    <span className="mono" style={{ fontWeight: 600, fontSize: 11 }}>
                      {formatLapTime(lap.lap_time_s)}
                    </span>
                    <span className="mono" style={{ fontSize: 9, color: "var(--text-muted)" }}>
                      {gap == null ? `${Math.round(lap.max_speed_kmh)} km/h` : gap === 0 ? "SESSION BEST" : `+${gap.toFixed(3)}s`}
                    </span>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    onClick={() => setRefLap(lap.lap_number)}
                    title="Set as Reference Lap"
                    style={{
                      padding: "2px 6px",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 700,
                      border: "1px solid var(--ref-color)",
                      background: isRef ? "var(--ref-color)" : "transparent",
                      color: isRef ? "#061018" : "var(--ref-color)",
                    }}
                  >
                    R
                  </button>
                  <button
                    onClick={() => setCompLap(isComp ? null : lap.lap_number)}
                    title="Toggle Comparison Lap"
                    style={{
                      padding: "2px 6px",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 700,
                      border: "1px solid var(--comp-color)",
                      background: isComp ? "var(--comp-color)" : "transparent",
                      color: isComp ? "#ffffff" : "var(--comp-color)",
                    }}
                  >
                    C
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Canonical Channel Browser */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div
          style={{
            padding: "7px 10px",
            background: "var(--bg-panel-elevated)",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 10, letterSpacing: 0.5 }}>
            <Layers size={12} /> CHANNELS ({filteredChannels.length})
          </span>
          {customChannels.length > 0 && (
            <span style={{ fontSize: 10, color: "var(--accent)", fontWeight: 600 }}>
              +{customChannels.length} pinned
            </span>
          )}
        </div>

        <div style={{ padding: 6, borderBottom: "1px solid var(--border-subtle)" }}>
          <div style={{ position: "relative" }}>
            <Search
              size={12}
              style={{ position: "absolute", left: 8, top: 7, color: "var(--text-muted)" }}
            />
            <input
              type="text"
              placeholder="Filter channels (speed, damper, lean...)"
              value={channelQuery}
              onChange={(e) => setChannelQuery(e.target.value)}
              style={{
                width: "100%",
                padding: "5px 8px 5px 25px",
                background: "var(--bg-input)",
                color: "var(--text-primary)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 5,
                fontSize: 11,
                outline: "none",
              }}
            />
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: 6, display: "flex", flexDirection: "column", gap: 3 }}>
          {filteredChannels.map((ch) => {
            const pinned = customChannels.includes(ch.id);
            return (
              <button
                key={ch.id}
                onClick={() => toggleCustomChannel(ch.id)}
                title="Click to pin/unpin channel chart in Analyze"
                style={{
                  textAlign: "left",
                  padding: "5px 7px",
                  borderRadius: 4,
                  background: pinned ? "var(--accent-muted)" : "transparent",
                  border: `1px solid ${pinned ? "var(--accent)" : "transparent"}`,
                  color: "var(--text-primary)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div style={{ overflow: "hidden" }}>
                  <div style={{ fontWeight: 600, fontSize: 11, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {ch.name}
                  </div>
                  <div style={{ fontSize: 9, color: "var(--text-muted)" }}>
                    {ch.category} · {ch.sample_rate_hz} Hz
                  </div>
                </div>
                <span className="mono" style={{ fontSize: 10, color: "var(--text-secondary)", marginLeft: 6 }}>
                  {ch.unit}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
