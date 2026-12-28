import React, { useRef, useState } from "react";
import { Pause, Play, Video } from "lucide-react";

export const SyncedVideoPlayer: React.FC = () => {
  const refVideo = useRef<HTMLVideoElement | null>(null);
  const compVideo = useRef<HTMLVideoElement | null>(null);

  const [refUrl, setRefUrl] = useState<string | null>(null);
  const [compUrl, setCompUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [compOffsetS, setCompOffsetS] = useState(0);

  const togglePlay = () => {
    const next = !playing;
    setPlaying(next);
    if (next) {
      refVideo.current?.play().catch(() => {});
      if (compVideo.current && refVideo.current) {
        compVideo.current.currentTime = Math.max(0, refVideo.current.currentTime + compOffsetS);
        compVideo.current.play().catch(() => {});
      }
    } else {
      refVideo.current?.pause();
      compVideo.current?.pause();
    }
  };

  const applyRate = (r: number) => {
    setRate(r);
    if (refVideo.current) refVideo.current.playbackRate = r;
    if (compVideo.current) compVideo.current.playbackRate = r;
  };

  const handleFile = (side: "ref" | "comp", file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (side === "ref") setRefUrl(url);
    else setCompUrl(url);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 12px",
          background: "var(--bg-panel)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 8,
          fontSize: 11,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button onClick={togglePlay} style={btnStyle(true)}>
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? "Pause Sync" : "Play Both Laps"}
          </button>
          {[0.25, 0.5, 1].map((r) => (
            <button key={r} onClick={() => applyRate(r)} style={btnStyle(rate === r)}>
              {r}×
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ color: "var(--text-muted)" }}>Comparison Sync Offset:</span>
          <input
            type="range"
            min={-5}
            max={5}
            step={0.05}
            value={compOffsetS}
            onChange={(e) => {
              const val = Number(e.target.value);
              setCompOffsetS(val);
              if (refVideo.current && compVideo.current) {
                compVideo.current.currentTime = Math.max(0, refVideo.current.currentTime + val);
              }
            }}
          />
          <span className="mono" style={{ width: 52 }}>
            {compOffsetS >= 0 ? "+" : ""}
            {compOffsetS.toFixed(2)}s
          </span>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div style={videoCardStyle("var(--ref-color)")}>
          <div style={videoHeaderStyle}>
            <span style={{ color: "var(--ref-color)", fontWeight: 700 }}>REFERENCE LAP VIDEO</span>
            <label style={uploadLabelStyle}>
              <Video size={12} /> Select MP4 / WebM
              <input
                type="file"
                accept="video/mp4,video/webm"
                hidden
                onChange={(e) => handleFile("ref", e.target.files?.[0])}
              />
            </label>
          </div>
          {refUrl ? (
            <video ref={refVideo} src={refUrl} controls style={{ width: "100%", background: "#000", maxHeight: 340 }} />
          ) : (
            <div style={emptyVideoStyle}>Load onboard video for Reference Lap (SmartyCam / VBOX / GoPro).</div>
          )}
        </div>

        <div style={videoCardStyle("var(--comp-color)")}>
          <div style={videoHeaderStyle}>
            <span style={{ color: "var(--comp-color)", fontWeight: 700 }}>COMPARISON LAP VIDEO</span>
            <label style={uploadLabelStyle}>
              <Video size={12} /> Select MP4 / WebM
              <input
                type="file"
                accept="video/mp4,video/webm"
                hidden
                onChange={(e) => handleFile("comp", e.target.files?.[0])}
              />
            </label>
          </div>
          {compUrl ? (
            <video ref={compVideo} src={compUrl} controls style={{ width: "100%", background: "#000", maxHeight: 340 }} />
          ) : (
            <div style={emptyVideoStyle}>Load onboard video for Comparison Lap for side-by-side coaching.</div>
          )}
        </div>
      </div>
    </div>
  );
};

function btnStyle(active: boolean): React.CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    gap: 5,
    padding: "4px 10px",
    borderRadius: 5,
    border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
    background: active ? "var(--accent-muted)" : "var(--bg-panel-elevated)",
    color: active ? "var(--accent)" : "var(--text-primary)",
    fontSize: 11,
    fontWeight: 700,
  };
}

function videoCardStyle(borderColor: string): React.CSSProperties {
  return {
    background: "var(--bg-panel)",
    border: `1px solid ${borderColor}`,
    borderRadius: 8,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
  };
}

const videoHeaderStyle: React.CSSProperties = {
  padding: "7px 10px",
  background: "var(--bg-panel-elevated)",
  borderBottom: "1px solid var(--border-subtle)",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  fontSize: 11,
};

const uploadLabelStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 5,
  padding: "3px 8px",
  borderRadius: 4,
  border: "1px solid var(--border-strong)",
  cursor: "pointer",
  fontSize: 10,
  fontWeight: 600,
};

const emptyVideoStyle: React.CSSProperties = {
  padding: 48,
  textAlign: "center",
  color: "var(--text-muted)",
  fontSize: 11,
};
