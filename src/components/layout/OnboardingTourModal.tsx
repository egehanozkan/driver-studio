import React, { useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, X } from "lucide-react";

interface OnboardingTourModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    title: "1. Circuits, Vehicle Classes & Lap Overlay (R / C)",
    body: "Select real telemetry sessions for Imola, Monza, Spa-Francorchamps, Istanbul Park, or Monaco across F1, GT3, and MotoGP classes — or import your own MoTeC (.ld), iRacing (.ibt), or CSV logs.",
    bullets: [
      "In the left Laps table, click R to set your Reference Lap (solid trace).",
      "Click C on any second lap to overlay a Comparison Lap (dashed orange trace) and Delta Time.",
      "Drag and drop any .csv / .tsv file directly onto the window to load trackside data.",
    ],
  },
  {
    title: "2. Synchronized Strip Charts & Real GPS Track Map",
    body: "Every chart and the real WGS84 GPS circuit map share a locked telemetry cursor for turn-by-turn forensics.",
    bullets: [
      "Hover over any chart or click/drag on the GPS Track Map to scrub both vehicles synchronously.",
      "Drag horizontally across any chart to zoom into a braking or apex zone; double-click to reset.",
      "Switch X-axis between Distance (m) and Time (s) in the top bar (Shift+X).",
    ],
  },
  {
    title: "3. Offline Math Copilot (Ctrl+K) & Math Library",
    body: "Generate derived math channels in plain English without cloud uploads or manual formula syntax guesswork.",
    bullets: [
      "Press Ctrl+K and type requests like 'Compute combined G force' or 'Calculate damper velocity'.",
      "The deterministic engine outputs an editable AST formula (e.g. deriv(susp.pos_fl)) you can inspect and re-apply.",
      "Use Math Library in the Analyze bar for instant one-click formulas and custom arithmetic expressions.",
    ],
  },
  {
    title: "4. Four Integrated Engineering Workbenches",
    body: "Switch between specialized tools from the left rail (Alt+1 to Alt+4) without leaving the session.",
    bullets: [
      "Analyze (Alt+1): Driver Inputs, Suspension, Dynamics, Tyres (I-M-O) & Aero, FFT & Soft Events, + Custom Worksheets.",
      "Reports & Debrief (Alt+2): Corner Time Loss Detective (click corner to zoom), Split/Theoretical Best, G-G, Trail Braking, Damper Histograms, Stint & Fuel, Setup Sheet, Synced Video, PDF/CSV Export.",
      "Track & Sessions (Alt+3): SD/USB Drive Auto-Detect, FIA Sector Gate Editor, Auto Channel Mapper.",
      "CAN & Diagnostics (Alt+4): Vector .dbc message/signal decoder.",
    ],
  },
  {
    title: "5. Pit-Wall Dark vs. Trackside Sunlight & Shortcuts",
    body: "Built for both dark engineering trucks and direct outdoor pit-wall sunlight.",
    bullets: [
      "Press Shift+T (or click the theme button) to switch to Trackside Sunlight high-contrast mode.",
      "Press ? anytime to view the full Keyboard Shortcuts reference.",
      "Reopen this walkthrough anytime via the Guide button in the top bar.",
    ],
  },
];

export const OnboardingTourModal: React.FC<OnboardingTourModalProps> = ({ open, onClose }) => {
  const [step, setStep] = useState(0);
  if (!open) return null;

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0, 0, 0, 0.72)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 75,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 600,
          maxWidth: "94vw",
          background: "var(--bg-panel)",
          border: "1px solid var(--border-strong)",
          borderTop: "2px solid var(--accent)",
          borderRadius: 2,
          padding: 18,
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 12, color: "var(--accent)", letterSpacing: 0.4 }}>
            <BookOpen size={14} /> DRIVER STUDIO — QUICK START GUIDE
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
              STEP {step + 1} / {STEPS.length}
            </span>
            <button onClick={onClose} title="Close guide" style={{ border: "none", background: "transparent", color: "var(--text-muted)", padding: 2 }}>
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Step progress segments */}
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${STEPS.length}, 1fr)`, gap: 4 }}>
          {STEPS.map((_, idx) => (
            <div
              key={idx}
              onClick={() => setStep(idx)}
              style={{
                height: 3,
                cursor: "pointer",
                background: idx <= step ? "var(--accent)" : "var(--border-strong)",
              }}
            />
          ))}
        </div>

        <div>
          <h3 style={{ margin: "0 0 6px", fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
            {current.title}
          </h3>
          <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.55 }}>
            {current.body}
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {current.bullets.map((b) => (
            <div
              key={b}
              style={{
                padding: "7px 10px",
                background: "var(--bg-panel-elevated)",
                borderLeft: "2px solid var(--accent)",
                borderTop: "1px solid var(--border-subtle)",
                borderRight: "1px solid var(--border-subtle)",
                borderBottom: "1px solid var(--border-subtle)",
                fontSize: 11,
                color: "var(--text-primary)",
                lineHeight: 1.45,
              }}
            >
              {b}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 6, borderTop: "1px solid var(--border-subtle)" }}>
          <button
            onClick={onClose}
            style={{
              padding: "5px 10px",
              borderRadius: 2,
              border: "1px solid var(--border-subtle)",
              background: "transparent",
              color: "var(--text-muted)",
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            Skip Guide
          </button>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "5px 10px",
                borderRadius: 2,
                border: "1px solid var(--border-strong)",
                background: "var(--bg-panel-elevated)",
                color: step === 0 ? "var(--text-muted)" : "var(--text-primary)",
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <ChevronLeft size={13} /> Back
            </button>
            {isLast ? (
              <button
                onClick={onClose}
                style={{
                  padding: "5px 14px",
                  borderRadius: 2,
                  border: "none",
                  background: "var(--accent)",
                  color: "#061018",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                Start Analyzing
              </button>
            ) : (
              <button
                onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "5px 12px",
                  borderRadius: 2,
                  border: "none",
                  background: "var(--accent)",
                  color: "#061018",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                Next <ChevronRight size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
