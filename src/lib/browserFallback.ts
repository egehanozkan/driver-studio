import { REAL_CIRCUITS, type RealCircuitSlug } from "../data/realCircuits.ts";
import type {
  BinarySeriesPayload,
  ChannelsReportData,
  CopilotResponse,
  CornerDeltaReport,
  DamperChannelHist,
  DbcDatabase,
  FftSpectrumData,
  GGDiagramData,
  LlamaStatus,
  MathChannelSpec,
  SessionSummary,
  SoftEventHit,
  SplitReportData,
  TrackMapData,
  VehicleProfile,
  XAxisMode,
} from "../types/telemetry";

interface InternalChannel {
  time_s: number[];
  distance_m: number[];
  values: number[];
}

interface InternalLap {
  summary: SessionSummary["laps"][number];
  channels: Record<string, InternalChannel>;
}

interface InternalSession {
  summary: SessionSummary;
  laps: InternalLap[];
}

interface CircuitDef {
  idSlug: RealCircuitSlug;
  title: string;
  trackName: string;
  lengthM: number;
  s1End: number;
  s2End: number;
  vMaxF1: number;
  vMaxGt3: number;
  vMaxMoto: number;
  cornerZones: Array<{ name: string; startM: number; endM: number }>;
}

const CIRCUITS: Record<RealCircuitSlug, CircuitDef> = {
  imola: {
    idSlug: "imola",
    title: "Imola Official Test",
    trackName: "Autodromo Enzo e Dino Ferrari (Imola)",
    lengthM: 4909,
    s1End: 1610,
    s2End: 3380,
    vMaxF1: 324,
    vMaxGt3: 266,
    vMaxMoto: 312,
    cornerZones: [
      { name: "T2–T4 Tamburello", startM: 430, endM: 930 },
      { name: "T5–T6 Villeneuve", startM: 1180, endM: 1520 },
      { name: "T7 Tosa Hairpin", startM: 1530, endM: 1880 },
      { name: "T9 Piratella", startM: 2100, endM: 2420 },
      { name: "T11–T13 Acque Minerali", startM: 2560, endM: 3080 },
      { name: "T14–T15 Variante Alta", startM: 3320, endM: 3740 },
      { name: "T17–T18 Rivazza", startM: 4050, endM: 4580 },
    ],
  },
  monza: {
    idSlug: "monza",
    title: "Monza High-Speed Test",
    trackName: "Autodromo Nazionale Monza",
    lengthM: 5793,
    s1End: 1930,
    s2End: 3860,
    vMaxF1: 350,
    vMaxGt3: 284,
    vMaxMoto: 334,
    cornerZones: [
      { name: "T1–T2 Variante del Rettifilo", startM: 980, endM: 1320 },
      { name: "T3 Curva Grande", startM: 1450, endM: 2050 },
      { name: "T4–T5 Variante della Roggia", startM: 2150, endM: 2480 },
      { name: "T6–T7 Lesmo 1 & 2", startM: 2700, endM: 3450 },
      { name: "T8–T10 Variante Ascari", startM: 4100, endM: 4650 },
      { name: "T11 Curva Parabolica", startM: 5050, endM: 5560 },
    ],
  },
  spa: {
    idSlug: "spa",
    title: "Spa-Francorchamps Test",
    trackName: "Circuit de Spa-Francorchamps",
    lengthM: 7004,
    s1End: 2335,
    s2End: 4920,
    vMaxF1: 340,
    vMaxGt3: 276,
    vMaxMoto: 322,
    cornerZones: [
      { name: "T1 La Source", startM: 220, endM: 540 },
      { name: "T2–T4 Eau Rouge / Raidillon", startM: 820, endM: 1280 },
      { name: "T5–T7 Les Combes", startM: 2350, endM: 2780 },
      { name: "T10–T11 Pouhon", startM: 3950, endM: 4460 },
      { name: "T14–T15 Stavelot", startM: 5150, endM: 5580 },
      { name: "T18–T19 Bus Stop Chicane", startM: 6550, endM: 6900 },
    ],
  },
  istanbul: {
    idSlug: "istanbul",
    title: "Istanbul Park Test",
    trackName: "Intercity Istanbul Park",
    lengthM: 5338,
    s1End: 1780,
    s2End: 3680,
    vMaxF1: 330,
    vMaxGt3: 268,
    vMaxMoto: 316,
    cornerZones: [
      { name: "T1–T2 First Corner", startM: 290, endM: 620 },
      { name: "T3–T6 Technical S", startM: 820, endM: 1460 },
      { name: "T7 Hairpin", startM: 1620, endM: 1960 },
      { name: "T8 Diabolica (4-Apex)", startM: 2100, endM: 3020 },
      { name: "T9–T10 Chicane", startM: 3200, endM: 3560 },
      { name: "T12–T14 Stadium Complex", startM: 4440, endM: 5050 },
    ],
  },
  monaco: {
    idSlug: "monaco",
    title: "Monaco Street Circuit Test",
    trackName: "Circuit de Monaco",
    lengthM: 3337,
    s1End: 1020,
    s2End: 2280,
    vMaxF1: 298,
    vMaxGt3: 242,
    vMaxMoto: 276,
    cornerZones: [
      { name: "T1 Sainte Devote", startM: 140, endM: 380 },
      { name: "T3–T4 Massenet / Casino", startM: 720, endM: 980 },
      { name: "T6 Fairmont Hairpin", startM: 1080, endM: 1320 },
      { name: "T8 Portier", startM: 1360, endM: 1600 },
      { name: "T10–T11 Nouvelle Chicane", startM: 1980, endM: 2220 },
      { name: "T12–T16 Tabac / Swimming Pool", startM: 2280, endM: 2820 },
      { name: "T18–T19 La Rascasse / Noghes", startM: 2880, endM: 3240 },
    ],
  },
};

const CHANNEL_CATALOG: Record<string, { name: string; unit: string; category: string }> = {
  "vehicle.speed": { name: "Vehicle Speed", unit: "km/h", category: "Vehicle" },
  "driver.throttle": { name: "Throttle Position", unit: "%", category: "Driver" },
  "driver.brake_pressure_front": { name: "Brake Pressure Front", unit: "bar", category: "Driver" },
  "driver.steering": { name: "Steering Angle", unit: "deg", category: "Driver" },
  "engine.rpm": { name: "Engine RPM", unit: "rpm", category: "Powertrain" },
  "engine.gear": { name: "Gear", unit: "-", category: "Powertrain" },
  "imu.lat_g": { name: "Lateral Acceleration", unit: "g", category: "Dynamics" },
  "imu.long_g": { name: "Longitudinal Acceleration", unit: "g", category: "Dynamics" },
  "gps.lat": { name: "GPS Latitude", unit: "deg", category: "GPS" },
  "gps.lon": { name: "GPS Longitude", unit: "deg", category: "GPS" },
  "susp.pos_fl": { name: "Damper Pos FL", unit: "mm", category: "Suspension" },
  "susp.pos_fr": { name: "Damper Pos FR", unit: "mm", category: "Suspension" },
  "susp.pos_rl": { name: "Damper Pos RL", unit: "mm", category: "Suspension" },
  "susp.pos_rr": { name: "Damper Pos RR", unit: "mm", category: "Suspension" },
  "tyre.temp_fl": { name: "Tyre Temp FL", unit: "C", category: "Tyres" },
  "tyre.temp_fr": { name: "Tyre Temp FR", unit: "C", category: "Tyres" },
  "tyre.temp_rl": { name: "Tyre Temp RL", unit: "C", category: "Tyres" },
  "tyre.temp_rr": { name: "Tyre Temp RR", unit: "C", category: "Tyres" },
  "tyre.temp_fl_in": { name: "Tyre Temp FL Inner", unit: "C", category: "Tyres" },
  "tyre.temp_fl_mid": { name: "Tyre Temp FL Mid", unit: "C", category: "Tyres" },
  "tyre.temp_fl_out": { name: "Tyre Temp FL Outer", unit: "C", category: "Tyres" },
  "tyre.temp_fr_in": { name: "Tyre Temp FR Inner", unit: "C", category: "Tyres" },
  "tyre.temp_fr_mid": { name: "Tyre Temp FR Mid", unit: "C", category: "Tyres" },
  "tyre.temp_fr_out": { name: "Tyre Temp FR Outer", unit: "C", category: "Tyres" },
  "tyre.temp_rl_in": { name: "Tyre Temp RL Inner", unit: "C", category: "Tyres" },
  "tyre.temp_rl_mid": { name: "Tyre Temp RL Mid", unit: "C", category: "Tyres" },
  "tyre.temp_rl_out": { name: "Tyre Temp RL Outer", unit: "C", category: "Tyres" },
  "tyre.temp_rr_in": { name: "Tyre Temp RR Inner", unit: "C", category: "Tyres" },
  "tyre.temp_rr_mid": { name: "Tyre Temp RR Mid", unit: "C", category: "Tyres" },
  "tyre.temp_rr_out": { name: "Tyre Temp RR Outer", unit: "C", category: "Tyres" },
  "tyre.press_fl": { name: "Tyre Pressure FL", unit: "bar", category: "Tyres" },
  "tyre.press_fr": { name: "Tyre Pressure FR", unit: "bar", category: "Tyres" },
  "tyre.press_rl": { name: "Tyre Pressure RL", unit: "bar", category: "Tyres" },
  "tyre.press_rr": { name: "Tyre Pressure RR", unit: "bar", category: "Tyres" },
  "aero.ride_height_f": { name: "Ride Height Front", unit: "mm", category: "Aero" },
  "aero.ride_height_r": { name: "Ride Height Rear", unit: "mm", category: "Aero" },
  "aero.balance_pct": { name: "Aero Balance (Front)", unit: "%", category: "Aero" },
  "bike.lean_angle": { name: "Lean Angle", unit: "deg", category: "Rider/Chassis" },
  "bike.fork_travel": { name: "Front Fork Travel", unit: "mm", category: "Suspension" },
  "bike.shock_travel": { name: "Rear Shock Travel", unit: "mm", category: "Suspension" },
  "bike.tc_intervention": { name: "TC Intervention", unit: "%", category: "Electronics" },
};

const sessionStore = new Map<string, InternalSession>();

export function resampleLinear(srcX: number[], srcY: number[], targetX: number[]): number[] {
  const n = Math.min(srcX.length, srcY.length);
  if (n === 0) return targetX.map(() => 0);
  const out: number[] = new Array(targetX.length);
  let i = 0;
  for (let k = 0; k < targetX.length; k++) {
    const tx = targetX[k];
    if (tx <= srcX[0]) { out[k] = srcY[0]; continue; }
    if (tx >= srcX[n - 1]) { out[k] = srcY[n - 1]; continue; }
    if (i > 0 && srcX[i] > tx) i = 0;
    while (i + 1 < n && srcX[i + 1] < tx) i++;
    const dx = srcX[i + 1] - srcX[i];
    out[k] = dx <= 1e-12 ? srcY[i] : srcY[i] + ((tx - srcX[i]) / dx) * (srcY[i + 1] - srcY[i]);
  }
  return out;
}

const TRACK_GRID_N = 900;
const G_ACCEL = 9.80665;

interface TrackGrid {
  lats: number[];
  lons: number[];
  curvature: number[];
}

const trackGridCache = new Map<RealCircuitSlug, TrackGrid>();

function getRealTrackGrid(circuit: CircuitDef): TrackGrid {
  const cached = trackGridCache.get(circuit.idSlug);
  if (cached) return cached;

  const rawCoords = REAL_CIRCUITS[circuit.idSlug].coords;
  const raw = rawCoords.map(([lon, lat]) => [lat, lon] as [number, number]);
  const first = raw[0];
  const last = raw[raw.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-7 || Math.abs(first[1] - last[1]) > 1e-7) {
    raw.push(first);
  }

  const m = raw.length;
  const lat0 = raw[0][0];
  const lon0 = raw[0][1];
  const midLat = raw.reduce((s, p) => s + p[0], 0) / m;
  const cosLat = Math.cos((midLat * Math.PI) / 180);

  const xyRaw: Array<[number, number]> = new Array(m);
  const cumD: number[] = new Array(m);
  let acc = 0;
  for (let i = 0; i < m; i++) {
    const x = (raw[i][1] - lon0) * cosLat * 111320;
    const y = (raw[i][0] - lat0) * 111320;
    if (i > 0) acc += Math.hypot(x - xyRaw[i - 1][0], y - xyRaw[i - 1][1]);
    xyRaw[i] = [x, y];
    cumD[i] = acc;
  }

  const rawTotal = Math.max(1, acc);
  const n = TRACK_GRID_N;
  const lats = new Array<number>(n);
  const lons = new Array<number>(n);
  const xs = new Array<number>(n);
  const ys = new Array<number>(n);

  let seg = 0;
  for (let i = 0; i < n; i++) {
    const target = i + 1 === n ? rawTotal : (i / (n - 1)) * rawTotal;
    while (seg + 1 < m && cumD[seg + 1] < target) seg++;
    const next = Math.min(seg + 1, m - 1);
    const span = Math.max(1e-9, cumD[next] - cumD[seg]);
    const t = Math.max(0, Math.min(1, (target - cumD[seg]) / span));
    lats[i] = raw[seg][0] + t * (raw[next][0] - raw[seg][0]);
    lons[i] = raw[seg][1] + t * (raw[next][1] - raw[seg][1]);
    xs[i] = xyRaw[seg][0] + t * (xyRaw[next][0] - xyRaw[seg][0]);
    ys[i] = xyRaw[seg][1] + t * (xyRaw[next][1] - xyRaw[seg][1]);
  }
  lats[n - 1] = lats[0];
  lons[n - 1] = lons[0];
  xs[n - 1] = xs[0];
  ys[n - 1] = ys[0];

  const loopN = n - 1;
  const ds = circuit.lengthM / loopN;
  const chordSteps = Math.max(3, Math.min(9, Math.round(26 / ds)));
  let kappa = new Array<number>(n).fill(0);

  for (let i = 0; i < loopN; i++) {
    const iPrev = (i + loopN - chordSteps) % loopN;
    const iNext = (i + chordSteps) % loopN;
    const ax = xs[i] - xs[iPrev];
    const ay = ys[i] - ys[iPrev];
    const bx = xs[iNext] - xs[i];
    const by = ys[iNext] - ys[i];
    const cx = xs[iNext] - xs[iPrev];
    const cy = ys[iNext] - ys[iPrev];
    const denom = Math.max(1, Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(cx, cy));
    const cross = ax * by - ay * bx;
    kappa[i] = Math.max(-0.085, Math.min(0.085, (-2 * cross) / denom));
  }
  kappa[n - 1] = kappa[0];

  for (let pass = 0; pass < 3; pass++) {
    const prev = kappa.slice();
    for (let i = 0; i < loopN; i++) {
      kappa[i] = 0.25 * prev[(i + loopN - 1) % loopN] + 0.5 * prev[i] + 0.25 * prev[(i + 1) % loopN];
    }
    kappa[n - 1] = kappa[0];
  }

  const grid: TrackGrid = { lats, lons, curvature: kappa };
  trackGridCache.set(circuit.idSlug, grid);
  return grid;
}

function solveSpeedProfile(
  grid: TrackGrid,
  circuit: CircuitDef,
  profile: VehicleProfile,
  lapType: "OutLap" | "FlyingLap" | "InLap",
  factor: number,
  bias: number
): number[] {
  const n = grid.curvature.length;
  const loopN = n - 1;
  const ds = circuit.lengthM / loopN;
  const isF1 = profile === "Formula";
  const isMoto = profile === "MotoGP";

  const vMaxKmh = isF1 ? circuit.vMaxF1 : isMoto ? circuit.vMaxMoto : circuit.vMaxGt3;
  const minCornerKmh = isF1 ? 54 : isMoto ? 46 : 50;
  const baseLatG = isF1 ? 2.25 : isMoto ? 1.62 : 1.72;
  const aeroLatG = isF1 ? 2.65 : isMoto ? 0.15 : 0.55;
  const accelG = isF1 ? 1.52 : isMoto ? 1.28 : 0.92;
  const brakeG = isF1 ? 4.75 : isMoto ? 1.75 : 1.98;
  const scale = lapType === "OutLap" ? 0.9 : lapType === "InLap" ? 0.92 : factor;

  const vMaxMs = (vMaxKmh * scale) / 3.6;
  const vMinMs = (minCornerKmh * scale) / 3.6;
  const v = new Array<number>(n).fill(vMaxMs);

  for (let i = 0; i < loopN; i++) {
    const absK = Math.abs(grid.curvature[i]);
    if (absK > 1e-4) {
      let vk = vMaxMs;
      for (let it = 0; it < 2; it++) {
        const spdRatio = Math.max(0, Math.min(1.15, vk / 82));
        const effLatG = (baseLatG + aeroLatG * spdRatio * spdRatio) * scale;
        vk = Math.min(vMaxMs, Math.sqrt((effLatG * G_ACCEL) / absK));
      }
      const wave = Math.sin((i / loopN) * Math.PI * 6);
      v[i] = Math.max(vMinMs, Math.min(vMaxMs, vk + bias * 0.45 * wave));
    }
  }
  v[n - 1] = v[0];

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < loopN; i++) {
      const next = (i + 1) % loopN;
      const spdNorm = Math.max(0, Math.min(1, v[i] / vMaxMs));
      const availAccel = Math.max(0.4, accelG * G_ACCEL * (1 - 0.56 * spdNorm) * scale);
      const vNextMax = Math.sqrt(v[i] * v[i] + 2 * availAccel * ds);
      if (v[next] > vNextMax) v[next] = vNextMax;
    }
    v[n - 1] = v[0];

    for (let i = loopN - 1; i >= 0; i--) {
      const next = (i + 1) % loopN;
      const aeroBrake = isF1
        ? 0.75 * Math.min(1.2, (v[next] / 85) ** 2)
        : 0.15 * Math.min(0.5, (v[next] / 75) ** 2);
      const availBrake = (brakeG + aeroBrake) * G_ACCEL * scale;
      const vPrevMax = Math.sqrt(v[next] * v[next] + 2 * availBrake * ds);
      if (v[i] > vPrevMax) v[i] = vPrevMax;
    }
    v[n - 1] = v[0];
  }

  for (let i = 0; i < n; i++) {
    const d = (i / loopN) * circuit.lengthM;
    if (lapType === "OutLap" && d < 420) v[i] = Math.min(v[i], (80 + d * 0.3) / 3.6);
    if (lapType === "InLap" && d > circuit.lengthM - 480) {
      v[i] = Math.min(v[i], Math.max(60, 135 - (d - (circuit.lengthM - 480)) * 0.14) / 3.6);
    }
  }

  return v;
}

function interpGrid(arr: number[], frac: number): number {
  const n = arr.length;
  const f = Math.max(0, Math.min(1, frac)) * (n - 1);
  const i0 = Math.min(n - 1, Math.floor(f));
  const i1 = Math.min(n - 1, i0 + 1);
  return arr[i0] + (f - i0) * (arr[i1] - arr[i0]);
}

export function generateCircuitDemo(track: string, profile: VehicleProfile): InternalSession {
  const key = track.toLowerCase().replace(/[^a-z]/g, "");
  const slug: RealCircuitSlug =
    key.includes("monza") ? "monza" :
    key.includes("spa") ? "spa" :
    key.includes("istanbul") ? "istanbul" :
    key.includes("monaco") ? "monaco" : "imola";
  const circuit = CIRCUITS[slug];
  const grid = getRealTrackGrid(circuit);
  const isF1 = profile === "Formula";
  const isMoto = profile === "MotoGP";
  const configs = isMoto
    ? [
        { num: 1, type: "OutLap" as const, factor: 0.9, bias: 0 },
        { num: 2, type: "FlyingLap" as const, factor: 0.985, bias: -1.2 },
        { num: 3, type: "FlyingLap" as const, factor: 1.005, bias: 0.8 },
        { num: 4, type: "InLap" as const, factor: 0.93, bias: 0 },
      ]
    : [
        { num: 1, type: "OutLap" as const, factor: 0.89, bias: 0 },
        { num: 2, type: "FlyingLap" as const, factor: 0.978, bias: -1.5 },
        { num: 3, type: "FlyingLap" as const, factor: 1.008, bias: 1.1 },
        { num: 4, type: "FlyingLap" as const, factor: 0.992, bias: 2.3 },
        { num: 5, type: "InLap" as const, factor: 0.92, bias: 0 },
      ];

  const dt = 0.05;
  const laps: InternalLap[] = configs.map((cfg) => {
    const vProfile = solveSpeedProfile(grid, circuit, profile, cfg.type, cfg.factor, cfg.bias);
    const timeS: number[] = [];
    const distM: number[] = [];
    const cols: Record<string, number[]> = {};
    const push = (id: string, val: number) => {
      if (!cols[id]) cols[id] = [];
      cols[id].push(val);
    };

    let t = 0, d = 0, prevVms = vProfile[0], maxSpd = 0;
    let s1T: number | null = null, s2T: number | null = null;
    while (d < circuit.lengthM) {
      const frac = Math.max(0, Math.min(1, d / circuit.lengthM));
      const vms = interpGrid(vProfile, frac);
      const spd = vms * 3.6;
      const kappa = interpGrid(grid.curvature, frac);
      const curLat = interpGrid(grid.lats, frac);
      const curLon = interpGrid(grid.lons, frac);

      const ax = timeS.length === 0
        ? 0.25
        : Math.max(isF1 ? -5.4 : -2.8, Math.min(isF1 ? 2.2 : 1.8, (vms - prevVms) / dt / G_ACCEL));
      prevVms = vms;
      const latCap = isF1 ? 4.8 : 2.4;
      const ay = Math.max(-latCap, Math.min(latCap, (vms * vms * kappa) / G_ACCEL));
      const vMaxProfile = isF1 ? circuit.vMaxF1 : isMoto ? circuit.vMaxMoto : circuit.vMaxGt3;
      const accelBaseG = isF1 ? 1.52 : isMoto ? 1.28 : 0.92;
      const availAccelG = Math.max(0.14, accelBaseG * (1 - 0.56 * Math.max(0, Math.min(0.98, spd / vMaxProfile))));
      const thr = ax >= 0.02
        ? Math.max(25, Math.min(100, (ax / availAccelG) * 100))
        : spd >= vMaxProfile * 0.9 && ax > -0.05 && Math.abs(kappa) < 0.004
          ? 100
          : ax > -0.14
            ? Math.max(0, Math.min(48, 28 + ax * 140))
            : 0;
      const brk = ax < -0.14 ? Math.max(0, Math.min(130, (-ax / (isF1 ? 4.0 : 1.95)) * 100)) : 0;
      const steer = Math.max(-135, Math.min(135, kappa * (isF1 ? 2600 : 3000)));
      const gear = isF1
        ? (spd < 85 ? 1 : spd < 120 ? 2 : spd < 160 ? 3 : spd < 200 ? 4 : spd < 245 ? 5 : spd < 280 ? 6 : spd < 318 ? 7 : 8)
        : (spd < 92 ? 2 : spd < 132 ? 3 : spd < 176 ? 4 : spd < 224 ? 5 : 6);
      const rpm = isF1 ? 9200 + (spd % 42) * 82 : isMoto ? 9500 + (spd % 55) * 110 : 4600 + (spd % 48) * 75;
      const kerb = Math.sin(d * 0.45) * 1.8 + Math.cos(d * 1.9) * 0.6;
      const aeroLoad = (spd / 260) ** 2 * (isF1 ? 18 : 14);
      const dive = Math.max(-8, Math.min(16, -ax * (isF1 ? 4.5 : 9)));
      const roll = ay * (isF1 ? 2.6 : 5.5);

      timeS.push(t); distM.push(d);
      push("vehicle.speed", spd); push("driver.throttle", thr); push("driver.brake_pressure_front", brk);
      push("driver.steering", steer); push("engine.rpm", rpm); push("engine.gear", gear);
      push("imu.lat_g", ay); push("imu.long_g", ax); push("gps.lat", curLat); push("gps.lon", curLon);

      if (isMoto) {
        push("bike.lean_angle", Math.max(-61, Math.min(61, ay * 29)));
        push("bike.fork_travel", Math.max(6, Math.min(118, 35 + dive * 3.8 + kerb * 1.4)));
        push("bike.shock_travel", Math.max(5, Math.min(68, 24 + Math.max(0, ax) * 18 + kerb)));
        push("bike.tc_intervention", thr > 85 && Math.abs(ay) > 1.0 ? Math.min(65, (Math.abs(ay) - 0.9) * 35) : 0);
      } else {
        push("susp.pos_fl", Math.max(4, Math.min(82, 28 + aeroLoad + dive + roll + kerb)));
        push("susp.pos_fr", Math.max(4, Math.min(82, 28 + aeroLoad + dive - roll + kerb)));
        push("susp.pos_rl", Math.max(4, Math.min(85, 32 + aeroLoad - dive * 0.6 + roll * 0.8 + kerb * 0.8)));
        push("susp.pos_rr", Math.max(4, Math.min(85, 32 + aeroLoad - dive * 0.6 - roll * 0.8 + kerb * 0.8)));

        const frac = d / circuit.lengthM;
        const tb = cfg.type === "OutLap" ? 68 + frac * 16 : isF1 ? 94 + cfg.num * 0.8 : 88 + cfg.num * 0.8;
        const fl = tb + Math.max(0, ay) * 3.5 + brk * 0.04;
        const fr = tb + Math.max(0, -ay) * 4.2 + brk * 0.05;
        const rl = tb - 2 + thr * 0.06;
        const rr = tb - 1 + thr * 0.06;
        push("tyre.temp_fl", fl); push("tyre.temp_fr", fr); push("tyre.temp_rl", rl); push("tyre.temp_rr", rr);
        push("tyre.temp_fl_in", fl + 3.2); push("tyre.temp_fl_mid", fl); push("tyre.temp_fl_out", fl - 2.6 + Math.max(0, ay) * 2.5);
        push("tyre.temp_fr_in", fr + 3.8); push("tyre.temp_fr_mid", fr); push("tyre.temp_fr_out", fr - 2.4 + Math.max(0, -ay) * 2.8);
        push("tyre.temp_rl_in", rl + 2.5); push("tyre.temp_rl_mid", rl); push("tyre.temp_rl_out", rl - 2.0);
        push("tyre.temp_rr_in", rr + 2.8); push("tyre.temp_rr_mid", rr); push("tyre.temp_rr_out", rr - 1.8);

        const pBase = isF1 ? 1.56 : 1.94;
        const pHot = cfg.type === "OutLap" ? pBase - 0.14 + frac * 0.14 : pBase + cfg.num * 0.01;
        push("tyre.press_fl", pHot + 0.02); push("tyre.press_fr", pHot + 0.04);
        push("tyre.press_rl", pHot - 0.02); push("tyre.press_rr", pHot - 0.01);

        const rhF = Math.max(12, Math.min(74, (isF1 ? 36 : 62) - aeroLoad * 0.85 - dive * 0.45));
        const rhR = Math.max(32, Math.min(92, (isF1 ? 64 : 78) - aeroLoad * 0.7 + dive * 0.35));
        push("aero.ride_height_f", rhF); push("aero.ride_height_r", rhR);
        push("aero.balance_pct", Math.max(34, Math.min(52, 41.5 + (rhR - rhF) * 0.22)));
      }

      if (spd > maxSpd) maxSpd = spd;
      if (s1T == null && d >= circuit.s1End) s1T = t;
      if (s2T == null && d >= circuit.s2End) s2T = t;
      t += dt;
      d += vms * dt;
    }

    const s1 = s1T ?? t * 0.33;
    const s2 = (s2T ?? t * 0.67) - s1;
    const s3 = Math.max(0.1, t - (s1 + s2));
    const channels: Record<string, InternalChannel> = {};
    for (const [cid, vals] of Object.entries(cols)) {
      channels[cid] = { time_s: timeS, distance_m: distM, values: vals };
    }

    return {
      summary: {
        lap_number: cfg.num,
        lap_type: cfg.type,
        lap_time_s: t,
        sector_times_s: [s1, s2, s3],
        length_m: circuit.lengthM,
        max_speed_kmh: maxSpd,
        is_valid: cfg.type === "FlyingLap",
      },
      channels,
    };
  });

  const flying = laps.filter((l) => l.summary.lap_type === "FlyingLap");
  const bestLap = flying.reduce((a, b) => (a.summary.lap_time_s <= b.summary.lap_time_s ? a : b), flying[0] ?? laps[0]);
  const chIds = Object.keys(laps[0].channels);
  const channels = chIds.map((id) => {
    const meta = CHANNEL_CATALOG[id] ?? { name: id, unit: "-", category: "Math Channel" };
    let mn = Infinity, mx = -Infinity;
    for (const l of laps) for (const v of l.channels[id]?.values ?? []) { if (v < mn) mn = v; if (v > mx) mx = v; }
    return { id, name: meta.name, unit: meta.unit, sample_rate_hz: 20, category: meta.category, min_val: mn, max_val: mx };
  });

  const id = `demo-${circuit.idSlug}-${profile.toLowerCase()}`;
  const session: InternalSession = {
    summary: {
      id,
      name: `${circuit.title} — ${profile} (Browser Preview)`,
      track_name: circuit.trackName,
      vehicle_profile: profile,
      source_format: "Browser Preview Engine (20 Hz)",
      laps: laps.map((l) => l.summary),
      channels,
      best_lap_number: bestLap?.summary.lap_number ?? null,
    },
    laps,
  };
  sessionStore.set(id, session);
  return session;
}

export function browserEvalFormula(expression: string, lap: InternalLap): number[] {
  const refCh = lap.channels["vehicle.speed"] ?? Object.values(lap.channels)[0];
  const n = refCh.values.length;
  const e = expression.trim();

  if (e === "sqrt(imu.lat_g^2 + imu.long_g^2)") {
    const lat = lap.channels["imu.lat_g"]?.values ?? [];
    const lng = lap.channels["imu.long_g"]?.values ?? [];
    return lat.map((v, i) => Math.hypot(v, lng[i] ?? 0));
  }
  if (e === "aero.ride_height_r - aero.ride_height_f") {
    const rhR = lap.channels["aero.ride_height_r"]?.values ?? [];
    const rhF = lap.channels["aero.ride_height_f"]?.values ?? [];
    return rhR.map((v, i) => v - (rhF[i] ?? 0));
  }
  const derivMatch = e.match(/^deriv\(([^)]+)\)$/);
  if (derivMatch) {
    const src = lap.channels[derivMatch[1].trim()];
    if (!src) throw new Error(`Unknown channel: ${derivMatch[1]}`);
    const out = new Array(n).fill(0);
    for (let i = 1; i < n; i++) out[i] = (src.values[i] - src.values[i - 1]) / Math.max(1e-5, src.time_s[i] - src.time_s[i - 1]);
    return out;
  }
  const lpMatch = e.match(/^lowpass\(([^,]+),\s*([0-9.]+)\)$/);
  if (lpMatch) {
    const src = lap.channels[lpMatch[1].trim()];
    if (!src) throw new Error(`Unknown channel: ${lpMatch[1]}`);
    const fc = Math.max(0.1, Number(lpMatch[2]));
    const out = new Array(n).fill(src.values[0] ?? 0);
    for (let i = 1; i < n; i++) {
      const dt = Math.max(1e-4, src.time_s[i] - src.time_s[i - 1]);
      const rc = 1 / (2 * Math.PI * fc);
      const a = dt / (rc + dt);
      out[i] = out[i - 1] + a * (src.values[i] - out[i - 1]);
    }
    return out;
  }
  if (e.includes("brake_pressure_front > 5")) {
    const brk = lap.channels["driver.brake_pressure_front"]?.values ?? [];
    const thr = lap.channels["driver.throttle"]?.values ?? [];
    return brk.map((b, i) => (b > 5 ? thr[i] ?? 0 : 0));
  }
  if (e.includes("throttle > 80")) {
    const thr = lap.channels["driver.throttle"]?.values ?? [];
    const spd = lap.channels["vehicle.speed"]?.values ?? [];
    return thr.map((t, i) => (t > 80 ? spd[i] ?? 0 : 0));
  }
  if (e.includes("brake_pressure_front * vehicle.speed")) {
    const brk = lap.channels["driver.brake_pressure_front"]?.values ?? [];
    const spd = lap.channels["vehicle.speed"]?.values ?? [];
    return brk.map((b, i) => b * (spd[i] ?? 0));
  }
  const direct = lap.channels[e];
  if (direct) return direct.values.slice();

  // Safe arithmetic evaluator (numbers, channels, + - * / ^, parentheses, abs/sqrt/min/max)
  const sanitized = e
    .replace(/\b([a-z][a-z0-9_]*\.[a-z0-9_.]+)\b/gi, (chId) => {
      if (!lap.channels[chId]) throw new Error(`Unknown channel: ${chId}`);
      return `__ch(${JSON.stringify(chId)})`;
    })
    .replace(/\^/g, "**")
    .replace(/\babs\(/gi, "Math.abs(")
    .replace(/\bsqrt\(/gi, "Math.sqrt(")
    .replace(/\bmin\(/gi, "Math.min(")
    .replace(/\bmax\(/gi, "Math.max(");

  // Reject any unexpected identifiers or dangerous tokens before compiling
  const stripped = sanitized
    .replace(/__ch\("[^"]+"\)/g, "0")
    .replace(/Math\.(abs|sqrt|min|max)\(/g, "(");
  if (/[^0-9+\-*/().,\s]/.test(stripped)) {
    throw new Error(`Unsupported formula syntax: ${e}`);
  }

  const fn = new Function("__ch", `return (${sanitized});`) as (getter: (id: string) => number) => number;
  const out = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const val = fn((id) => lap.channels[id]?.values[i] ?? 0);
    out[i] = Number.isFinite(val) ? val : 0;
  }
  return out;
}

const ALIAS_MAP: Record<string, string> = {
  speed: "vehicle.speed", corrspeed: "vehicle.speed", vcar: "vehicle.speed", gpsspeed: "vehicle.speed", vehiclespeed: "vehicle.speed", vx: "vehicle.speed",
  throttle: "driver.throttle", throttlepos: "driver.throttle", aps: "driver.throttle", rpedal: "driver.throttle", tps: "driver.throttle",
  brake: "driver.brake_pressure_front", brakepressure: "driver.brake_pressure_front", brakepresf: "driver.brake_pressure_front", pbrakef: "driver.brake_pressure_front", pbrake: "driver.brake_pressure_front",
  steering: "driver.steering", steeringangle: "driver.steering", steerangle: "driver.steering", sas: "driver.steering", steeringwheelangle: "driver.steering",
  rpm: "engine.rpm", enginerpm: "engine.rpm", nmot: "engine.rpm", nengine: "engine.rpm",
  gear: "engine.gear", currentgear: "engine.gear",
  latg: "imu.lat_g", glat: "imu.lat_g", ay: "imu.lat_g", lataccel: "imu.lat_g",
  longg: "imu.long_g", glong: "imu.long_g", ax: "imu.long_g", longaccel: "imu.long_g",
  lat: "gps.lat", latitude: "gps.lat", gpslat: "gps.lat",
  lon: "gps.lon", lng: "gps.lon", longitude: "gps.lon", gpslon: "gps.lon",
  damperposfl: "susp.pos_fl", suspposfl: "susp.pos_fl", damperfl: "susp.pos_fl",
  damperposfr: "susp.pos_fr", suspposfr: "susp.pos_fr", damperfr: "susp.pos_fr",
  damperposrl: "susp.pos_rl", suspposrl: "susp.pos_rl", damperrl: "susp.pos_rl",
  damperposrr: "susp.pos_rr", suspposrr: "susp.pos_rr", damperrr: "susp.pos_rr",
  leanangle: "bike.lean_angle", rollangle: "bike.lean_angle",
  forktravel: "bike.fork_travel", shocktravel: "bike.shock_travel",
};

function mapCsvHeader(raw: string): string {
  const norm = raw.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  return ALIAS_MAP[norm] ?? `custom.${raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;
}

export function parseCsvString(content: string, sessionName = "Imported CSV Session"): SessionSummary {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 3) throw new Error("CSV file must contain a header row and at least 2 data rows.");

  const hdr = lines[0];
  const comma = (hdr.match(/,/g) ?? []).length;
  const semi = (hdr.match(/;/g) ?? []).length;
  const tab = (hdr.match(/\t/g) ?? []).length;
  const delim = tab >= comma && tab >= semi && tab > 0 ? "\t" : semi > comma ? ";" : ",";

  const headers = hdr.split(delim).map((h) => h.trim().replace(/^"|"$/g, ""));
  const timeIdx = headers.findIndex((h) => ["time", "time_s", "t", "timestamp", "elapsed", "sessiontime"].includes(h.toLowerCase()));
  const distIdx = headers.findIndex((h) => ["distance", "distance_m", "dist", "lapdist", "lapdistance"].includes(h.toLowerCase()));
  const lapIdx = headers.findIndex((h) => ["lap", "lapnumber", "lap_no", "lapnum"].includes(h.toLowerCase()));

  const bindings: Array<{ idx: number; id: string; rawName: string }> = [];
  headers.forEach((h, idx) => {
    if (idx === timeIdx || idx === distIdx || idx === lapIdx) return;
    bindings.push({ idx, id: mapCsvHeader(h), rawName: h });
  });
  if (bindings.length === 0) throw new Error("No numeric telemetry columns found in CSV.");

  const lapOrder: number[] = [];
  const lapBufs = new Map<number, { t: number[]; d: number[]; cols: number[][] }>();
  for (let r = 1; r < lines.length; r++) {
    const parts = lines[r].split(delim).map((p) => p.trim().replace(/^"|"$/g, ""));
    const lapNum = lapIdx >= 0 ? Math.max(1, Math.floor(Number(parts[lapIdx]) || 1)) : 1;
    const rawT = timeIdx >= 0 ? Number(parts[timeIdx]) : (r - 1) * 0.02;
    const rawD = distIdx >= 0 ? Number(parts[distIdx]) : NaN;
    let buf = lapBufs.get(lapNum);
    if (!buf) {
      lapOrder.push(lapNum);
      buf = { t: [], d: [], cols: bindings.map(() => []) };
      lapBufs.set(lapNum, buf);
    }
    buf.t.push(Number.isFinite(rawT) ? rawT : (r - 1) * 0.02);
    buf.d.push(Number.isFinite(rawD) ? rawD : NaN);
    bindings.forEach((b, bi) => {
      const val = Number(parts[b.idx]);
      buf!.cols[bi].push(Number.isFinite(val) ? val : 0);
    });
  }

  const speedPos = bindings.findIndex((b) => b.id === "vehicle.speed");
  const validLapNums = lapOrder.filter((ln) => (lapBufs.get(ln)?.t.length ?? 0) >= 2);
  if (validLapNums.length === 0) throw new Error("No valid laps with at least 2 samples found in CSV.");

  const laps: InternalLap[] = validLapNums.map((lapNum, pos) => {
    const buf = lapBufs.get(lapNum)!;
    const t0 = buf.t[0] ?? 0;
    const relT = buf.t.map((v) => Math.max(0, v - t0));
    const hasDist = buf.d.every((v) => Number.isFinite(v));
    let relD: number[];
    if (hasDist) {
      const d0 = buf.d[0] ?? 0;
      relD = buf.d.map((v) => Math.max(0, v - d0));
    } else if (speedPos >= 0) {
      relD = [0];
      for (let i = 1; i < relT.length; i++) {
        const dt = Math.max(0, relT[i] - relT[i - 1]);
        const vms = ((buf.cols[speedPos][i] + buf.cols[speedPos][i - 1]) * 0.5) / 3.6;
        relD.push(relD[i - 1] + Math.max(0, vms) * dt);
      }
    } else {
      relD = relT.map((_, i) => i * 5);
    }

    const lapTime = relT[relT.length - 1] ?? 0;
    const lenM = relD[relD.length - 1] ?? 0;
    const maxSpd = speedPos >= 0 ? Math.max(...buf.cols[speedPos]) : 0;
    const lapType = validLapNums.length >= 3 && pos === 0 ? "OutLap" : validLapNums.length >= 3 && pos === validLapNums.length - 1 ? "InLap" : "FlyingLap";

    const channels: Record<string, InternalChannel> = {};
    bindings.forEach((b, bi) => {
      channels[b.id] = { time_s: relT, distance_m: relD, values: buf.cols[bi] };
    });

    return {
      summary: {
        lap_number: lapNum,
        lap_type: lapType,
        lap_time_s: lapTime,
        sector_times_s: [lapTime / 3, lapTime / 3, lapTime / 3],
        length_m: lenM,
        max_speed_kmh: maxSpd,
        is_valid: lapType === "FlyingLap",
      },
      channels,
    };
  });

  const bestLap = laps.filter((l) => l.summary.lap_type === "FlyingLap").reduce((a, b) => (a.summary.lap_time_s <= b.summary.lap_time_s ? a : b), laps[0]);
  const sampleRate = laps[0]?.summary.lap_time_s > 0 ? Math.round((laps[0].channels[bindings[0].id].time_s.length - 1) / laps[0].summary.lap_time_s) : 50;
  const channels = bindings.map((b) => {
    const meta = CHANNEL_CATALOG[b.id];
    const all = laps.flatMap((l) => l.channels[b.id]?.values ?? []);
    return {
      id: b.id,
      name: meta?.name ?? b.rawName,
      unit: meta?.unit ?? "-",
      sample_rate_hz: Math.max(1, sampleRate),
      category: meta?.category ?? "Imported",
      min_val: all.length ? Math.min(...all) : 0,
      max_val: all.length ? Math.max(...all) : 0,
    };
  });

  const id = `csv-${sessionName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`;
  const session: InternalSession = {
    summary: {
      id,
      name: sessionName,
      track_name: "Imported Circuit",
      vehicle_profile: bindings.some((b) => b.id.startsWith("bike.")) ? "MotoGP" : "Custom",
      source_format: "Universal CSV (Browser Import)",
      laps: laps.map((l) => l.summary),
      channels,
      best_lap_number: bestLap?.summary.lap_number ?? null,
    },
    laps,
  };
  sessionStore.set(id, session);
  return session.summary;
}

export const browserFallback = {
  loadDemoCircuit(track: string, profile: VehicleProfile): SessionSummary {
    return generateCircuitDemo(track, profile).summary;
  },
  importCsvText(content: string, sessionName: string): SessionSummary {
    return parseCsvString(content, sessionName);
  },
  getTrailBraking(sessionId: string, refLap: number, compLap: number | null) {
    const s = sessionStore.get(sessionId);
    const extract = (num: number | null) => {
      const l = num != null ? s?.laps.find((x) => x.summary.lap_number === num) : null;
      const lat = l?.channels["imu.lat_g"]?.values ?? [];
      const brk = l?.channels["driver.brake_pressure_front"]?.values ?? [];
      const absLat: number[] = [];
      const brake: number[] = [];
      let peakBrk = 0;
      let brkCount = 0;
      let overlapCount = 0;
      for (let i = 0; i < Math.min(lat.length, brk.length); i++) {
        const b = brk[i];
        const g = Math.abs(lat[i]);
        if (b > peakBrk) peakBrk = b;
        if (b > 5) {
          brkCount++;
          absLat.push(g);
          brake.push(b);
          if (g > 0.5) overlapCount++;
        }
      }
      return { absLat, brake, peakBrk, overlapPct: brkCount > 0 ? (overlapCount / brkCount) * 100 : 0 };
    };
    const r = extract(refLap);
    const c = extract(compLap);
    return {
      refAbsLatG: r.absLat,
      refBrakeBar: r.brake,
      compAbsLatG: c.absLat,
      compBrakeBar: c.brake,
      refPeakBrake: r.peakBrk,
      refOverlapPct: r.overlapPct,
      compOverlapPct: c.overlapPct,
    };
  },
  getLapSeriesBinary(
    sessionId: string,
    lapNumber: number,
    channelIds: string[],
    axis: XAxisMode,
    minX?: number,
    maxX?: number,
  ): BinarySeriesPayload {
    const s = sessionStore.get(sessionId);
    const lap = s?.laps.find((l) => l.summary.lap_number === lapNumber);
    if (!lap) return { x: new Float64Array(0), series: [] };
    const first = lap.channels[channelIds[0]] ?? Object.values(lap.channels)[0];
    if (!first) return { x: new Float64Array(0), series: [] };
    const xSrc = axis === "time" ? first.time_s : first.distance_m;
    const lo = minX ?? -Infinity;
    const hi = maxX ?? Infinity;
    const idxs: number[] = [];
    for (let i = 0; i < xSrc.length; i++) if (xSrc[i] >= lo && xSrc[i] <= hi) idxs.push(i);
    const x = Float64Array.from(idxs.map((i) => xSrc[i]));
    const series = channelIds.map((cid) => Float64Array.from(idxs.map((i) => lap.channels[cid]?.values[i] ?? 0)));
    return { x, series };
  },
  getDeltaBinary(sessionId: string, refLap: number, compLap: number, maxPoints = 600): BinarySeriesPayload {
    const s = sessionStore.get(sessionId);
    const r = s?.laps.find((l) => l.summary.lap_number === refLap)?.channels["vehicle.speed"];
    const c = s?.laps.find((l) => l.summary.lap_number === compLap)?.channels["vehicle.speed"];
    if (!r || !c) return { x: new Float64Array(0), series: [] };
    const maxD = Math.min(r.distance_m[r.distance_m.length - 1], c.distance_m[c.distance_m.length - 1]);
    const grid = Array.from({ length: Math.min(maxPoints, 600) }, (_, i) => (maxD * i) / (Math.min(maxPoints, 600) - 1));
    const rt = resampleLinear(r.distance_m, r.time_s, grid);
    const ct = resampleLinear(c.distance_m, c.time_s, grid);
    const rv = resampleLinear(r.distance_m, r.values, grid);
    const cv = resampleLinear(c.distance_m, c.values, grid);
    return {
      x: Float64Array.from(grid),
      series: [
        Float64Array.from(ct.map((v, i) => v - rt[i])),
        Float64Array.from(cv.map((v, i) => v - rv[i])),
      ],
    };
  },
  getTrackMap(sessionId: string, lapNumber: number): TrackMapData {
    const s = sessionStore.get(sessionId);
    const lap = s?.laps.find((l) => l.summary.lap_number === lapNumber);
    if (!s || !lap) return { track_name: "", lap_number: lapNumber, distance_m: [], lat: [], lon: [], speed_kmh: [], sector_splits_m: [0, 0] };
    const lat = lap.channels["gps.lat"];
    const lon = lap.channels["gps.lon"];
    const spd = lap.channels["vehicle.speed"];
    if (!lat || !lon || lat.values.length === 0 || lon.values.length === 0) {
      return { track_name: s.summary.track_name, lap_number: lapNumber, distance_m: [], lat: [], lon: [], speed_kmh: [], sector_splits_m: [0, 0] };
    }
    const len = lap.summary.length_m;
    const tot = Math.max(1, lap.summary.lap_time_s);
    return {
      track_name: s.summary.track_name,
      lap_number: lapNumber,
      distance_m: lat.distance_m,
      lat: lat.values,
      lon: lon.values,
      speed_kmh: spd?.values ?? lat.values.map(() => 0),
      sector_splits_m: [len * (lap.summary.sector_times_s[0] / tot), len * ((lap.summary.sector_times_s[0] + lap.summary.sector_times_s[1]) / tot)],
    };
  },
  getSplitReport(sessionId: string): SplitReportData {
    const s = sessionStore.get(sessionId);
    if (!s) return { laps: [], best_s1: 0, best_s2: 0, best_s3: 0, theoretical_best_s: 0, actual_best_s: 0, potential_gain_s: 0 };
    const fly = s.laps.map((l) => l.summary).filter((x) => x.lap_type === "FlyingLap");
    const pool = fly.length > 0 ? fly : s.laps.map((l) => l.summary);
    const bs1 = Math.min(...pool.map((l) => l.sector_times_s[0]));
    const bs2 = Math.min(...pool.map((l) => l.sector_times_s[1]));
    const bs3 = Math.min(...pool.map((l) => l.sector_times_s[2]));
    const ab = Math.min(...pool.map((l) => l.lap_time_s));
    const tb = bs1 + bs2 + bs3;
    return { laps: s.laps.map((l) => l.summary), best_s1: bs1, best_s2: bs2, best_s3: bs3, theoretical_best_s: tb, actual_best_s: ab, potential_gain_s: Math.max(0, ab - tb) };
  },
  getCornerDetective(sessionId: string, refLap: number, compLap: number): CornerDeltaReport[] {
    const s = sessionStore.get(sessionId);
    const r = s?.laps.find((l) => l.summary.lap_number === refLap);
    const c = s?.laps.find((l) => l.summary.lap_number === compLap);
    if (!s || !r || !c) return [];
    const rs = r.channels["vehicle.speed"];
    const cs = c.channels["vehicle.speed"];
    if (!rs || !cs || rs.distance_m.length === 0 || cs.distance_m.length === 0) return [];

    const tn = s.summary.track_name.toLowerCase();
    let zones: Array<{ name: string; startM: number; endM: number }>;
    if (tn.includes("imola")) {
      zones = CIRCUITS.imola.cornerZones;
    } else if (tn.includes("monza")) {
      zones = CIRCUITS.monza.cornerZones;
    } else if (tn.includes("spa")) {
      zones = CIRCUITS.spa.cornerZones;
    } else if (tn.includes("istanbul")) {
      zones = CIRCUITS.istanbul.cornerZones;
    } else if (tn.includes("monaco")) {
      zones = CIRCUITS.monaco.cornerZones;
    } else if (r.channels["imu.lat_g"]) {
      const lg = r.channels["imu.lat_g"];
      zones = [];
      let inCorner = false, sM = 0, idx = 1;
      for (let i = 0; i < lg.values.length; i++) {
        const active = Math.abs(lg.values[i]) > 0.65;
        if (active && !inCorner) { inCorner = true; sM = Math.max(0, lg.distance_m[i] - 40); }
        else if (!active && inCorner) {
          const eM = lg.distance_m[i];
          if (eM - sM >= 60) { zones.push({ name: `Turn ${idx++}`, startM: sM, endM: eM }); }
          inCorner = false;
        }
      }
      if (zones.length === 0) {
        const len = Math.max(100, r.summary.length_m);
        zones = Array.from({ length: 6 }, (_, i) => ({ name: `Segment ${i + 1}`, startM: (len * i) / 6, endM: (len * (i + 1)) / 6 }));
      }
    } else {
      const len = Math.max(100, r.summary.length_m);
      zones = Array.from({ length: 6 }, (_, i) => ({ name: `Segment ${i + 1}`, startM: (len * i) / 6, endM: (len * (i + 1)) / 6 }));
    }

    const reports: CornerDeltaReport[] = [];
    for (const z of zones) {
      let rMin = Infinity, cMin = Infinity, apex = z.startM;
      for (let i = 0; i < rs.distance_m.length; i++) {
        if (rs.distance_m[i] >= z.startM && rs.distance_m[i] <= z.endM && rs.values[i] < rMin) {
          rMin = rs.values[i]; apex = rs.distance_m[i];
        }
      }
      for (let i = 0; i < cs.distance_m.length; i++) {
        if (cs.distance_m[i] >= z.startM && cs.distance_m[i] <= z.endM && cs.values[i] < cMin) {
          cMin = cs.values[i];
        }
      }
      if (!Number.isFinite(rMin) || !Number.isFinite(cMin)) continue;
      const rt = resampleLinear(rs.distance_m, rs.time_s, [z.startM, z.endM]);
      const ct = resampleLinear(cs.distance_m, cs.time_s, [z.startM, z.endM]);
      const loss = (ct[1] - ct[0]) - (rt[1] - rt[0]);
      const dV = cMin - rMin;
      reports.push({
        corner_name: z.name, start_dist_m: z.startM, end_dist_m: z.endM, apex_dist_m: apex,
        ref_min_speed_kmh: rMin, comp_min_speed_kmh: cMin, min_speed_delta_kmh: dV, brake_point_delta_m: 0,
        time_loss_s: loss, insight: loss <= -0.02 ? `Faster by ${Math.abs(loss).toFixed(3)} s` : dV < -2 ? `Overslowed apex by ${Math.abs(dV).toFixed(1)} km/h` : "Matched reference pace",
      });
    }
    return reports;
  },
  getChannelsReport(sessionId: string): ChannelsReportData {
    const s = sessionStore.get(sessionId);
    if (!s) return { lap_numbers: [], rows: [] };
    return {
      lap_numbers: s.laps.map((l) => l.summary.lap_number),
      rows: s.summary.channels.filter((c) => !c.id.startsWith("gps.")).map((m) => ({
        channel_id: m.id, channel_name: m.name, unit: m.unit,
        laps: s.laps.map((l) => {
          const vals = l.channels[m.id]?.values ?? [0];
          const min_val = Math.min(...vals); const max_val = Math.max(...vals);
          const mean_val = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
          return { lap_number: l.summary.lap_number, min_val, max_val, mean_val };
        }),
      })),
    };
  },
  getDamperHistogram(sessionId: string, lapNumber: number): DamperChannelHist[] {
    const lap = sessionStore.get(sessionId)?.laps.find((l) => l.summary.lap_number === lapNumber);
    if (!lap) return [];
    const out: DamperChannelHist[] = [];
    for (const [id, label] of [["susp.pos_fl", "Damper Velocity FL"], ["susp.pos_fr", "Damper Velocity FR"], ["susp.pos_rl", "Damper Velocity RL"], ["susp.pos_rr", "Damper Velocity RR"], ["bike.fork_travel", "Front Fork Velocity"], ["bike.shock_travel", "Rear Shock Velocity"]]) {
      const ch = lap.channels[id];
      if (!ch) continue;
      const counts = new Array(24).fill(0);
      let lsb = 0, hsb = 0, lsr = 0, hsr = 0, tot = 0;
      for (let i = 1; i < ch.values.length; i++) {
        const v = (ch.values[i] - ch.values[i - 1]) / Math.max(1e-4, ch.time_s[i] - ch.time_s[i - 1]);
        tot++;
        if (v >= 0) { if (v <= 50) lsb++; else hsb++; } else { if (v >= -50) lsr++; else hsr++; }
        const b = Math.min(23, Math.max(0, Math.floor((Math.max(-300, Math.min(299.9, v)) + 300) / 25)));
        counts[b]++;
      }
      out.push({
        channel_id: id, label, bin_centers: Array.from({ length: 24 }, (_, b) => -300 + (b + 0.5) * 25),
        bin_percents: counts.map((c) => (c / Math.max(1, tot)) * 100),
        ls_bump_pct: (lsb / Math.max(1, tot)) * 100, hs_bump_pct: (hsb / Math.max(1, tot)) * 100,
        ls_rebound_pct: (lsr / Math.max(1, tot)) * 100, hs_rebound_pct: (hsr / Math.max(1, tot)) * 100,
      });
    }
    return out;
  },
  getGGDiagram(sessionId: string, refLap: number, compLap: number | null): GGDiagramData {
    const s = sessionStore.get(sessionId);
    const pick = (n: number | null) => {
      const l = n != null ? s?.laps.find((x) => x.summary.lap_number === n) : null;
      const lat = l?.channels["imu.lat_g"]?.values ?? [];
      const lng = l?.channels["imu.long_g"]?.values ?? [];
      const peak = lat.reduce((m, v, i) => Math.max(m, Math.hypot(v, lng[i] ?? 0)), 0);
      return { lat, lng, peak };
    };
    const r = pick(refLap);
    const c = pick(compLap);
    return { ref_lat_g: r.lat, ref_long_g: r.lng, comp_lat_g: c.lat, comp_long_g: c.lng, ref_peak_g: r.peak, comp_peak_g: c.peak };
  },
  getFft(sessionId: string, lapNumber: number, channelId: string): FftSpectrumData {
    const ch = sessionStore.get(sessionId)?.laps.find((l) => l.summary.lap_number === lapNumber)?.channels[channelId];
    if (!ch || ch.values.length < 32) return { channel_id: channelId, sample_rate_hz: 20, freq_hz: [], magnitude: [], dominant_hz: 0 };
    const n = Math.min(256, ch.values.length);
    const mean = ch.values.slice(0, n).reduce((a, b) => a + b, 0) / n;
    const freq_hz: number[] = [];
    const magnitude: number[] = [];
    let dom = 0, pMag = 0;
    for (let k = 1; k < n / 2; k++) {
      let re = 0, im = 0;
      for (let t = 0; t < n; t++) {
        const w = 0.5 * (1 - Math.cos((2 * Math.PI * t) / (n - 1)));
        const ang = (-2 * Math.PI * k * t) / n;
        re += (ch.values[t] - mean) * w * Math.cos(ang);
        im += (ch.values[t] - mean) * w * Math.sin(ang);
      }
      const f = (k * 20) / n;
      const mag = (2 * Math.hypot(re, im)) / n;
      freq_hz.push(f); magnitude.push(mag);
      if (mag > pMag) { pMag = mag; dom = f; }
    }
    return { channel_id: channelId, sample_rate_hz: 20, freq_hz, magnitude, dominant_hz: dom };
  },
  getSoftEvents(sessionId: string, lapNumber: number): SoftEventHit[] {
    const lap = sessionStore.get(sessionId)?.laps.find((l) => l.summary.lap_number === lapNumber);
    if (!lap) return [];
    const brk = lap.channels["driver.brake_pressure_front"];
    const hits: SoftEventHit[] = [];
    if (brk) {
      let active = false, start = 0, peak = 0;
      for (let i = 0; i <= brk.values.length; i++) {
        const on = i < brk.values.length && brk.values[i] > 65;
        if (on && !active) { active = true; start = i; peak = 0; }
        if (on) peak = Math.max(peak, brk.values[i]);
        if (!on && active) {
          const end = i - 1;
          const dur = brk.time_s[end] - brk.time_s[start];
          if (dur >= 0.3) hits.push({ rule_name: "Heavy Braking Zone", category: "Braking", start_distance_m: brk.distance_m[start], end_distance_m: brk.distance_m[end], start_time_s: brk.time_s[start], duration_s: dur, peak_value: peak, unit: "bar" });
          active = false;
        }
      }
    }
    return hits;
  },
  createMathChannel(sessionId: string, spec: MathChannelSpec): SessionSummary {
    const s = sessionStore.get(sessionId);
    if (!s) throw new Error("Session not found");
    let mn = Infinity, mx = -Infinity;
    for (const lap of s.laps) {
      const vals = browserEvalFormula(spec.expression, lap);
      const ref = lap.channels["vehicle.speed"] ?? Object.values(lap.channels)[0];
      lap.channels[spec.id] = { time_s: ref.time_s, distance_m: ref.distance_m, values: vals };
      for (const v of vals) { if (v < mn) mn = v; if (v > mx) mx = v; }
    }
    s.summary.channels = s.summary.channels.filter((c) => c.id !== spec.id);
    s.summary.channels.push({ id: spec.id, name: spec.name, unit: spec.unit, sample_rate_hz: 20, category: "Math Channel", min_val: mn, max_val: mx });
    return { ...s.summary, channels: [...s.summary.channels] };
  },
  updateSectorGates(sessionId: string, s1DistM: number, s2DistM: number): SessionSummary {
    const s = sessionStore.get(sessionId);
    if (!s) throw new Error("Session not found");
    for (const lap of s.laps) {
      const spd = lap.channels["vehicle.speed"];
      if (spd && spd.distance_m.length > 1) {
        const [tS1, tS2] = resampleLinear(spd.distance_m, spd.time_s, [s1DistM, s2DistM]);
        const total = lap.summary.lap_time_s;
        const s1 = Math.max(0.1, Math.min(total, tS1));
        const s2 = Math.max(0.1, Math.min(total - s1, tS2 - s1));
        const s3 = Math.max(0.1, total - s1 - s2);
        lap.summary.sector_times_s = [s1, s2, s3];
      }
    }
    s.summary.laps = s.laps.map((l) => l.summary);
    return { ...s.summary, laps: [...s.summary.laps] };
  },
  remapChannel(sessionId: string, sourceChannelId: string, targetCanonicalId: string): SessionSummary {
    const s = sessionStore.get(sessionId);
    if (!s) throw new Error("Session not found");
    const spec = CHANNEL_CATALOG[targetCanonicalId];
    if (!spec) throw new Error(`Unknown canonical channel: ${targetCanonicalId}`);
    for (const lap of s.laps) {
      if (lap.channels[sourceChannelId]) {
        lap.channels[targetCanonicalId] = lap.channels[sourceChannelId];
        if (sourceChannelId !== targetCanonicalId) delete lap.channels[sourceChannelId];
      }
    }
    s.summary.channels = s.summary.channels.map((m) =>
      m.id === sourceChannelId
        ? { ...m, id: targetCanonicalId, name: spec.name, unit: spec.unit, category: spec.category }
        : m,
    );
    return { ...s.summary, channels: [...s.summary.channels] };
  },
  parseDbcString(content: string, name = "Imported CAN Database"): DbcDatabase {
    const messages: DbcDatabase["messages"] = [];
    let current: DbcDatabase["messages"][number] | null = null;
    for (const raw of content.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith("BO_ ")) {
        if (current) messages.push(current);
        const parts = line.slice(4).trim().split(/\s+/);
        if (parts.length >= 4) {
          const idDec = Number(parts[0]);
          if (Number.isFinite(idDec)) {
            current = {
              id_dec: idDec,
              id_hex: `0x${idDec.toString(16).toUpperCase().padStart(3, "0")}`,
              name: parts[1].replace(/:$/, ""),
              dlc: Number(parts[2]) || 8,
              sender: parts[3],
              signals: [],
            };
          }
        }
      } else if (line.startsWith("SG_ ") && current) {
        const m = line.match(/^SG_\s+(\S+)\s*:\s*(\d+)\|(\d+)@([01])([+-])\s*\(([^,]+),([^)]+)\)\s*\[([^|]+)\|([^\]]+)\]\s*"([^"]*)"\s*(.*)$/);
        if (m) {
          current.signals.push({
            name: m[1],
            start_bit: Number(m[2]),
            bit_length: Number(m[3]),
            byte_order: m[4] === "0" ? "Motorola (BE)" : "Intel (LE)",
            signed: m[5] === "-",
            scale: Number(m[6]) || 1,
            offset: Number(m[7]) || 0,
            min_val: Number(m[8]) || 0,
            max_val: Number(m[9]) || 0,
            unit: m[10],
            receiver: m[11].trim(),
          });
        }
      }
    }
    if (current) messages.push(current);
    if (messages.length === 0) throw new Error("No CAN messages (BO_) found in DBC file.");
    return { name, source_path: `browser://${name}.dbc`, messages };
  },
  runOfflineCopilot(sessionId: string, lapNumber: number, prompt: string): [CopilotResponse, SessionSummary | null] {
    const low = prompt.toLowerCase();
    const s = sessionStore.get(sessionId);
    const has = (id: string) => Boolean(s?.summary.channels.some((c) => c.id === id));
    let spec: MathChannelSpec | null = null;

    if (low.includes("formula:")) {
      const idx = low.indexOf("formula:");
      const expr = prompt.slice(idx + 8).trim();
      spec = { id: `math.custom_${expr.length}`, name: "Custom Math Channel", unit: "-", expression: expr, description: "Explicit formula expression" };
    } else if (low.includes("combined") || low.includes("total g") || low.includes("friction")) {
      spec = { id: "math.combined_g", name: "Combined G-Force", unit: "g", expression: "sqrt(imu.lat_g^2 + imu.long_g^2)", description: "Resultant grip magnitude" };
    } else if (low.includes("damper vel") || low.includes("fork vel") || low.includes("shock vel")) {
      if (has("susp.pos_fl")) {
        spec = { id: "math.damper_vel_fl", name: "Damper Velocity FL", unit: "mm/s", expression: "deriv(susp.pos_fl)", description: "Front-left suspension velocity" };
      } else {
        spec = { id: "math.fork_vel", name: "Front Fork Velocity", unit: "mm/s", expression: "deriv(bike.fork_travel)", description: "Motorcycle front fork velocity" };
      }
    } else if (low.includes("lowpass") || low.includes("filter")) {
      spec = { id: "math.brake_lp", name: "Brake Pressure (Filtered)", unit: "bar", expression: "lowpass(driver.brake_pressure_front, 4)", description: "4 Hz low-pass filter" };
    } else if (low.includes("overlap")) {
      spec = { id: "math.brake_throttle_overlap", name: "Brake/Throttle Overlap", unit: "%", expression: "if(driver.brake_pressure_front > 5, driver.throttle, 0)", description: "Pedal overlap" };
    } else if (low.includes("throttle") && low.includes("80")) {
      spec = { id: "math.speed_high_throttle", name: "Speed (Throttle > 80%)", unit: "km/h", expression: "if(driver.throttle > 80, vehicle.speed, 0)", description: "Full-power speed" };
    } else if (low.includes("fft") || low.includes("vibration")) {
      return [{ tier: "Tier 1 (Browser Preview)", intent: "Open Frequency Spectrum (FFT)", summary: "Switched to Frequency (FFT) & Soft Events worksheet.", formula: null, channel_name: null, unit: null, action_type: "open_fft", created_channel_id: null, target_worksheet: "fft-events", soft_events_count: null }, null];
    } else if (low.includes("event") || low.includes("heavy braking")) {
      const hits = this.getSoftEvents(sessionId, lapNumber);
      return [{ tier: "Tier 1 (Browser Preview)", intent: "Detect Soft Events", summary: `Detected ${hits.length} Soft Events on Lap ${lapNumber}.`, formula: "driver.brake_pressure_front > 65", channel_name: null, unit: null, action_type: "show_events", created_channel_id: null, target_worksheet: "fft-events", soft_events_count: hits.length }, null];
    }
    if (spec) {
      const updated = this.createMathChannel(sessionId, spec);
      return [{ tier: "Tier 1 (Browser Preview)", intent: spec.name, summary: `Created ${spec.name} (${spec.expression}).`, formula: spec.expression, channel_name: spec.name, unit: spec.unit, action_type: "create_math_channel", created_channel_id: spec.id, target_worksheet: null, soft_events_count: null }, updated];
    }
    return [{ tier: "Tier 1 (Browser Preview)", intent: "Prompt Help", summary: "Try: 'combined G force', 'damper velocity', 'lowpass filter brake', 'brake throttle overlap', 'FFT vibration', or 'formula: abs(imu.lat_g) * 10'.", formula: null, channel_name: null, unit: null, action_type: "info", created_channel_id: null, target_worksheet: null, soft_events_count: null }, null];
  },
  loadDemoDbc(): DbcDatabase {
    return {
      name: "FIA GT3 / Formula Reference Bus (Preview)",
      source_path: "built-in://gt3-reference.dbc",
      messages: [
        {
          id_dec: 256, id_hex: "0x100", name: "ENGINE_FAST_1", dlc: 8, sender: "ECU",
          signals: [
            { name: "Engine_RPM", start_bit: 0, bit_length: 16, byte_order: "Intel (LE)", signed: false, scale: 0.25, offset: 0, min_val: 0, max_val: 16000, unit: "rpm", receiver: "LOGGER,DASH" },
            { name: "Throttle_Pos", start_bit: 16, bit_length: 16, byte_order: "Intel (LE)", signed: false, scale: 0.01, offset: 0, min_val: 0, max_val: 100, unit: "%", receiver: "LOGGER,ABS" },
          ],
        },
        {
          id_dec: 512, id_hex: "0x200", name: "BRAKE_CHASSIS_1", dlc: 8, sender: "ABS_UNIT",
          signals: [
            { name: "Brake_Pres_Front", start_bit: 0, bit_length: 16, byte_order: "Intel (LE)", signed: false, scale: 0.05, offset: 0, min_val: 0, max_val: 200, unit: "bar", receiver: "LOGGER,ECU" },
            { name: "Steering_Angle", start_bit: 32, bit_length: 16, byte_order: "Intel (LE)", signed: true, scale: 0.1, offset: 0, min_val: -720, max_val: 720, unit: "deg", receiver: "LOGGER,ABS" },
          ],
        },
      ],
    };
  },
  getLlamaStatus(): LlamaStatus {
    return { available: false, model_name: "Qwen2.5-3B-Instruct (GGUF)", model_path: "%LOCALAPPDATA%/DriverStudio/models/", note: "Browser preview uses Tier 1 instant offline engine." };
  },
};
