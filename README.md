# Driver Studio v1.0.0

Offline-first desktop motorsport telemetry and race engineering workstation built with **Tauri v2**, **Rust**, **React**, **TypeScript**, and **uPlot**.

Driver Studio unifies core workflows from MoTeC i2 Pro, Bosch WinDARAB, Marelli WinTAX4, Cosworth Pi Toolbox, AiM Race Studio Analysis, 2D Analyzer, and VBOX Circuit Tools into a fast, zero-cloud desktop instrument panel with deterministic math channels.

## Key Capabilities

- **5 Real WGS84 Circuits & 3 Vehicle Classes:**
  - Circuits: **Imola** (`4909 m`), **Monza** (`5793 m`), **Spa-Francorchamps** (`7004 m`), **Istanbul Park** (`5338 m`), and **Monaco** (`3337 m`) backed by exact OpenStreetMap-derived GeoJSON centerlines (`bacinger/f1-circuits`, MIT License) and curvature-driven lap-time physics.
  - Vehicle physics models: **F1 (`Formula`)** (8-speed gearbox, high lateral/braking G envelopes), **GT3** (4-wheel platform, tyre I/M/O temperatures, ride heights, aero balance), and **MotoGP** (2-wheel lean angle, fork travel, rear shock, traction control).
- **Synchronized Telemetry Analysis:**
  - Multi-lane uPlot strip charts with fixed motorsport trace colors (`speed`, `throttle`, `brake`, `steer`, `rpm`).
  - Distance-aligned Delta Time comparison, interactive GPS Track Map with sector gate editing, G-G friction circle, and trail braking envelope.
- **Offline Math Copilot (`Ctrl+K`):**
  - Translates natural-language engineering requests into transparent, deterministic Rust/JS math expressions (`deriv`, `lowpass`, `abs`, `sqrt`, arithmetic channels) — zero cloud dependency.
- **Chassis, Damper & Strategy Tooling:**
  - Bump/rebound damper velocity histograms (LS/HS bins), Tyre/Aero & Setup sheet inspection, FFT vibration spectrum, and stint fuel strategy & degradation slope.
- **Debrief Reports & CAN Diagnostics:**
  - Automated Split Report, Channels KPI Matrix (`min` / `mean` / `max`), Corner Detective, Soft Events timeline, universal CSV/`.ld`/`.ibt` importer, CAN `.dbc` decoder, and single-click debrief CSV export.
- **Pit-Wall UI & Onboarding:**
  - Dual high-contrast themes (**Pit-Wall Dark** and **Trackside Sunlight**) and a built-in 5-step **Quick Start Guide** (`Guide` button).

## Tech Stack

- **Desktop & Compute Backend:** Rust (`src-tauri/`) with Tauri v2
- **Frontend:** React 19, TypeScript, Zustand, uPlot, Lucide Icons, Vite

## Development & Testing

```powershell
# Install dependencies
npm.cmd install

# Run TypeScript type check
npm.cmd run typecheck

# Run frontend & scenario unit tests (54 tests)
npm.cmd test

# Run Rust backend unit tests (9 tests)
cargo test --manifest-path "src-tauri\Cargo.toml"

# Start Vite frontend + Tauri desktop app
npm.cmd run dev
cargo run --manifest-path "src-tauri\Cargo.toml"
```
