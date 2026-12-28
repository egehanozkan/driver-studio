import React, { useMemo, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Cpu, FolderOpen, Search, Radio } from "lucide-react";
import { importDbcFile, importDbcText, isTauriRuntime, loadDemoDbc } from "../../lib/tauriApi";
import type { DbcDatabase } from "../../types/telemetry";

export const CanDiagnosticsWorkbench: React.FC = () => {
  const [databases, setDatabases] = useState<DbcDatabase[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const dbcFileRef = useRef<HTMLInputElement | null>(null);

  const activeDb = databases[activeIdx] ?? null;

  const handleLoadDemo = async () => {
    setError(null);
    try {
      const db = await loadDemoDbc();
      setDatabases((prev) => [db, ...prev.filter((x) => x.name !== db.name)]);
      setActiveIdx(0);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleImportDbc = async () => {
    setError(null);
    if (!isTauriRuntime()) {
      dbcFileRef.current?.click();
      return;
    }
    try {
      const path = await open({
        multiple: false,
        title: "Import Vector CAN .dbc Database",
        filters: [{ name: "CAN Database", extensions: ["dbc"] }],
      });
      if (typeof path === "string") {
        const db = await importDbcFile(path);
        setDatabases((prev) => [db, ...prev.filter((x) => x.name !== db.name)]);
        setActiveIdx(0);
      }
    } catch (err) {
      setError(String(err));
    }
  };

  const filteredMessages = useMemo(() => {
    if (!activeDb) return [];
    const q = query.trim().toLowerCase();
    if (!q) return activeDb.messages;
    return activeDb.messages.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.id_hex.toLowerCase().includes(q) ||
        m.sender.toLowerCase().includes(q) ||
        m.signals.some((s) => s.name.toLowerCase().includes(q)),
    );
  }, [activeDb, query]);

  return (
    <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
      <input
        ref={dbcFileRef}
        type="file"
        accept=".dbc,.txt"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            try {
              const db = await importDbcText(await f.text(), f.name.replace(/\.dbc$/i, ""));
              setDatabases((prev) => [db, ...prev.filter((x) => x.name !== db.name)]);
              setActiveIdx(0);
            } catch (err) {
              setError(String(err));
            }
          }
          e.target.value = "";
        }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>CAN Bus Inspector &amp; Diagnostics</h2>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
            Inspect Vector .dbc message frames, signal bit layouts, scaling factors, and live-ready streaming bus architecture
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={handleLoadDemo} style={btnStyle(true)}>
            <Cpu size={13} /> Load GT3 / Formula Demo DBC
          </button>
          <button onClick={handleImportDbc} style={btnStyle(false)}>
            <FolderOpen size={13} /> Import .dbc File
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: "7px 12px", borderRadius: 6, border: "1px solid var(--delta-loss)", color: "var(--delta-loss)", fontSize: 11 }}>
          {error}
        </div>
      )}

      {/* Live Telemetry Expansion Architecture Card */}
      <div
        style={{
          padding: "10px 14px",
          borderRadius: 7,
          background: "var(--bg-panel)",
          border: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 11,
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Radio size={14} style={{ color: "var(--warn)" }} />
          <strong>Live Pit-Wall Telemetry Stream (UDP / CAN-USB):</strong> Ready as modular plugin slot — currently operating in Post-Session mode.
        </span>
        <span className="mono" style={{ color: "var(--text-muted)" }}>STANDBY</span>
      </div>

      {activeDb ? (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700 }}>
              {activeDb.name} · <span className="mono" style={{ color: "var(--accent)" }}>{activeDb.messages.length} Messages</span>
            </div>
            <div style={{ position: "relative", width: 280 }}>
              <Search size={12} style={{ position: "absolute", left: 8, top: 8, color: "var(--text-muted)" }} />
              <input
                type="text"
                placeholder="Filter by 0xID, message, sender, signal..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{
                  width: "100%",
                  padding: "6px 8px 6px 26px",
                  background: "var(--bg-input)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: 5,
                  fontSize: 11,
                }}
              />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {filteredMessages.map((msg) => (
              <div
                key={msg.id_dec}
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
                    fontSize: 12,
                  }}
                >
                  <span>
                    <strong className="mono" style={{ color: "var(--accent)", marginRight: 8 }}>{msg.id_hex}</strong>
                    <strong>{msg.name}</strong>
                  </span>
                  <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    DLC: {msg.dlc} bytes · TX: {msg.sender}
                  </span>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                  <thead>
                    <tr style={{ color: "var(--text-muted)", textAlign: "left", background: "var(--bg-panel)" }}>
                      <th style={thStyle}>Signal</th>
                      <th style={thStyle}>Start | Len</th>
                      <th style={thStyle}>Order / Sign</th>
                      <th style={thStyle}>Scale / Offset</th>
                      <th style={thStyle}>Range</th>
                      <th style={thStyle}>Unit</th>
                      <th style={thStyle}>Receivers</th>
                    </tr>
                  </thead>
                  <tbody>
                    {msg.signals.map((sig) => (
                      <tr key={sig.name} style={{ borderTop: "1px solid var(--border-subtle)" }}>
                        <td style={{ ...tdStyle, fontWeight: 600 }}>{sig.name}</td>
                        <td className="mono" style={tdStyle}>{sig.start_bit} | {sig.bit_length}</td>
                        <td style={tdStyle}>{sig.byte_order} · {sig.signed ? "Signed" : "Unsigned"}</td>
                        <td className="mono" style={tdStyle}>×{sig.scale} + ({sig.offset})</td>
                        <td className="mono" style={tdStyle}>[{sig.min_val} .. {sig.max_val}]</td>
                        <td className="mono" style={{ ...tdStyle, color: "var(--accent)" }}>{sig.unit}</td>
                        <td style={{ ...tdStyle, color: "var(--text-secondary)" }}>{sig.receiver}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div
          style={{
            padding: 36,
            textAlign: "center",
            background: "var(--bg-panel)",
            border: "1px dashed var(--border-strong)",
            borderRadius: 8,
            color: "var(--text-muted)",
            fontSize: 12,
          }}
        >
          No CAN database loaded. Click <strong>Load GT3 / Formula Demo DBC</strong> or import a <code>.dbc</code> file.
        </div>
      )}
    </div>
  );
};

const thStyle: React.CSSProperties = { padding: "5px 10px", fontSize: 10, fontWeight: 700 };
const tdStyle: React.CSSProperties = { padding: "5px 10px" };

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
