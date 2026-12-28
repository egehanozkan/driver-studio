import test from "node:test";
import assert from "node:assert/strict";
import {
  browserFallback,
  generateCircuitDemo,
  parseCsvString,
  resampleLinear,
} from "../src/lib/browserFallback.ts";
import { buildDebriefCsv, buildSampleTelemetryCsv } from "../src/lib/debriefExport.ts";
import { computeStintFuelStrategy } from "../src/lib/stintStrategy.ts";
import {
  inferCircuitSlug,
  inferVehicleClass,
  reconcileWorksheetForSession,
  resolveCompLapSelection,
  resolveRefLapSelection,
} from "../src/lib/sessionStateSync.ts";

test("binary Float64Array protocol round-trips accurately", () => {
  const buf = new ArrayBuffer(8 + 4 * 3 * 8);
  const view = new DataView(buf);
  view.setUint32(0, 4, true);
  view.setUint32(4, 2, true);
  const values = [
    0, 100, 200, 300,
    120.5, 180.0, 240.25, 195.0,
    0.0, 0.12, -0.05, 0.22,
  ];
  values.forEach((v, i) => view.setFloat64(8 + i * 8, v, true));

  const bytes = new Uint8Array(buf);
  const numPoints = view.getUint32(0, true);
  const numSeries = view.getUint32(4, true);
  assert.equal(numPoints, 4);
  assert.equal(numSeries, 2);

  const x = new Float64Array(bytes.buffer, 8, numPoints);
  const s0 = new Float64Array(bytes.buffer, 8 + numPoints * 8, numPoints);
  const s1 = new Float64Array(bytes.buffer, 8 + numPoints * 16, numPoints);
  assert.deepEqual(Array.from(x), [0, 100, 200, 300]);
  assert.deepEqual(Array.from(s0), [120.5, 180.0, 240.25, 195.0]);
  assert.deepEqual(Array.from(s1), [0.0, 0.12, -0.05, 0.22]);
});

test("circuit demo generator produces Imola, Monza, Spa, Istanbul Park, and Monaco with F1/GT3/MotoGP", () => {
  const imola = generateCircuitDemo("imola", "GT3");
  assert.equal(imola.laps.length, 5);
  assert.ok(imola.summary.channels.some((c) => c.id === "tyre.temp_fl_in"));
  assert.ok(imola.summary.channels.some((c) => c.id === "tyre.press_fl"));
  assert.ok(imola.summary.channels.some((c) => c.id === "aero.balance_pct"));
  assert.equal(imola.laps[1].summary.length_m, 4909);

  const monza = generateCircuitDemo("monza", "GT3");
  assert.equal(monza.laps[1].summary.length_m, 5793);

  const spa = generateCircuitDemo("spa", "MotoGP");
  assert.equal(spa.laps[1].summary.length_m, 7004);
  assert.ok(spa.summary.channels.some((c) => c.id === "bike.lean_angle"));
  assert.ok(spa.summary.channels.some((c) => c.id === "bike.fork_travel"));

  const istanbul = generateCircuitDemo("istanbul", "Formula");
  assert.equal(istanbul.laps[1].summary.length_m, 5338);
  assert.ok(istanbul.laps[1].channels["engine.gear"].values.some((g) => g >= 7));
  assert.ok(istanbul.laps[1].channels["imu.lat_g"].values.some((g) => Math.abs(g) > 2.8));

  const monaco = generateCircuitDemo("monaco", "Formula");
  assert.equal(monaco.laps[1].summary.length_m, 3337);
});

test("linear resampler aligns heterogeneous rates cleanly and clamps ends", () => {
  const res = resampleLinear([0, 1, 2], [10, 20, 10], [-1, 0, 0.5, 1, 1.5, 2, 5]);
  assert.deepEqual(res, [10, 10, 15, 20, 15, 10, 10]);
});

test("distance-aligned delta time is zero for self and positive for slower lap", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const best = s.best_lap_number;
  const slower = s.laps.find((l) => l.lap_number !== best && l.lap_type === "FlyingLap").lap_number;

  const selfDelta = browserFallback.getDeltaBinary(s.id, best, best, 200);
  assert.ok(selfDelta.x.length > 50);
  assert.ok(Array.from(selfDelta.series[0]).every((v) => Math.abs(v) < 1e-9));

  const slowDelta = browserFallback.getDeltaBinary(s.id, best, slower, 200);
  const endDelta = slowDelta.series[0][slowDelta.series[0].length - 1];
  assert.ok(endDelta > 0.1, `Expected positive delta at end of slower lap, got ${endDelta}`);
});

test("universal browser CSV parser detects comma, semicolon, tab, aliases, and lap splits", () => {
  const semiCsv = [
    "Lap;Time;Corr Speed;Throttle Pos;pBrakeF;LatG",
    "1;0.0;100;80;0;0.2",
    "1;0.5;136;100;0;0.4",
    "1;1.0;90;0;75;1.4",
    "2;1.5;110;90;0;0.1",
    "2;2.0;145;100;0;0.2",
    "2;2.5;100;0;60;1.2",
  ].join("\n");

  const s1 = parseCsvString(semiCsv, "MoTeC Export");
  assert.equal(s1.laps.length, 2);
  assert.ok(s1.channels.some((c) => c.id === "vehicle.speed"));
  assert.ok(s1.channels.some((c) => c.id === "driver.throttle"));
  assert.ok(s1.channels.some((c) => c.id === "driver.brake_pressure_front"));
  assert.ok(s1.channels.some((c) => c.id === "imu.lat_g"));
  assert.ok(s1.laps[0].length_m > 20);

  const tabCsv = "Time\tv_car\taps\n0\t120\t90\n0.5\t150\t100\n1.0\t100\t10";
  const s2 = parseCsvString(tabCsv, "Bosch Tab Export");
  assert.equal(s2.laps.length, 1);
  assert.ok(s2.channels.some((c) => c.id === "vehicle.speed"));
});

test("CSV parser rejects empty or header-only files cleanly", () => {
  assert.throws(() => parseCsvString("Time,Speed\n0,100", "Too Short"));
});

test("offline AI copilot creates validated math channels including rake and overlap", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const [res1, u1] = browserFallback.runOfflineCopilot(s.id, s.best_lap_number, "Compute combined G force");
  assert.equal(res1.action_type, "create_math_channel");
  assert.equal(res1.formula, "sqrt(imu.lat_g^2 + imu.long_g^2)");
  assert.ok(u1.channels.some((c) => c.id === "math.combined_g"));

  const [res2, u2] = browserFallback.runOfflineCopilot(s.id, s.best_lap_number, "Calculate damper velocity");
  assert.equal(res2.formula, "deriv(susp.pos_fl)");
  assert.ok(u2.channels.some((c) => c.id === "math.damper_vel_fl"));

  const u3 = browserFallback.createMathChannel(s.id, {
    id: "math.aero_rake",
    name: "Aero Rake",
    unit: "mm",
    expression: "aero.ride_height_r - aero.ride_height_f",
    description: "Rake",
  });
  assert.ok(u3.channels.some((c) => c.id === "math.aero_rake"));
});

test("safe arithmetic formula evaluator computes custom expressions and blocks invalid syntax", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const updated = browserFallback.createMathChannel(s.id, {
    id: "math.speed_x_lat",
    name: "Speed x LatG",
    unit: "-",
    expression: "abs(imu.lat_g) * vehicle.speed / 100",
    description: "Custom",
  });
  assert.ok(updated.channels.some((c) => c.id === "math.speed_x_lat"));
  assert.throws(() =>
    browserFallback.createMathChannel(s.id, {
      id: "math.bad",
      name: "Bad",
      unit: "-",
      expression: "globalThis.process.exit(1)",
      description: "Unsafe",
    }),
  );
});

test("damper velocity histograms sum to ~100% across LS/HS bump and rebound", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const hists = browserFallback.getDamperHistogram(s.id, s.best_lap_number);
  assert.equal(hists.length, 4);
  for (const h of hists) {
    const pctSum = h.ls_bump_pct + h.hs_bump_pct + h.ls_rebound_pct + h.hs_rebound_pct;
    assert.ok(Math.abs(pctSum - 100) < 0.01, `Expected ~100%, got ${pctSum}`);
  }
});

test("trail braking analyzer and G-G diagram produce valid telemetry envelopes", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const best = s.best_lap_number;
  const comp = s.laps.find((l) => l.lap_number !== best && l.lap_type === "FlyingLap").lap_number;

  const gg = browserFallback.getGGDiagram(s.id, best, comp);
  assert.ok(gg.ref_peak_g > 1.2);
  assert.ok(gg.comp_peak_g > 1.2);

  const tb = browserFallback.getTrailBraking(s.id, best, comp);
  assert.ok(tb.refBrakeBar.length > 0);
  assert.ok(tb.refPeakBrake > 40);
  assert.ok(tb.refOverlapPct >= 0 && tb.refOverlapPct <= 100);
});

test("split report, channels KPI matrix, corner detective, FFT, soft events, and DBC work end-to-end", () => {
  const s = browserFallback.loadDemoCircuit("monza", "GT3");
  const best = s.best_lap_number;
  const comp = s.laps.find((l) => l.lap_number !== best && l.lap_type === "FlyingLap").lap_number;

  const splits = browserFallback.getSplitReport(s.id);
  assert.ok(splits.theoretical_best_s <= splits.actual_best_s + 1e-6);

  const chReport = browserFallback.getChannelsReport(s.id);
  assert.ok(chReport.rows.length >= 10);
  assert.equal(chReport.lap_numbers.length, s.laps.length);

  const corners = browserFallback.getCornerDetective(s.id, best, comp);
  assert.equal(corners.length, 6);

  const fft = browserFallback.getFft(s.id, best, "susp.pos_fl");
  assert.ok(fft.freq_hz.length > 10 && fft.dominant_hz > 0);

  const events = browserFallback.getSoftEvents(s.id, best);
  assert.ok(Array.isArray(events));

  const dbc = browserFallback.loadDemoDbc();
  assert.ok(dbc.messages.length >= 2);
});

test("debrief CSV export includes splits, corner detective, and active setup sheet", () => {
  const s = browserFallback.loadDemoCircuit("spa", "GT3");
  const best = s.best_lap_number;
  const comp = s.laps.find((l) => l.lap_number !== best && l.lap_type === "FlyingLap").lap_number;
  const splits = browserFallback.getSplitReport(s.id);
  const corners = browserFallback.getCornerDetective(s.id, best, comp);
  const setup = {
    id: "run-1",
    sessionName: s.name,
    runLabel: "Run 1 — Spa Low Drag",
    timestamp: "10:15",
    trackTempC: 22,
    ambientTempC: 16,
    fuelLoadKg: 50,
    frontWingDeg: 2.5,
    rearWingDeg: 5.0,
    frontSpringNmm: 180,
    rearSpringNmm: 165,
    frontArb: "P2",
    rearArb: "P4",
    camberF: -3.5,
    camberR: -2.6,
    coldPressFl: 1.6,
    coldPressFr: 1.6,
    coldPressRl: 1.65,
    coldPressRr: 1.65,
    hotPressFl: 1.92,
    hotPressFr: 1.94,
    hotPressRl: 1.9,
    hotPressRr: 1.91,
    driverFeedback: "Very strong through Eau Rouge & Blanchimont.",
  };

  const csv = buildDebriefCsv(s, splits, corners, setup);
  assert.ok(csv.includes("SPLIT TIMES REPORT"));
  assert.ok(csv.includes("CORNER TIME LOSS DETECTIVE"));
  assert.ok(csv.includes("Eau Rouge"));
  assert.ok(csv.includes("ACTIVE SETUP SHEET"));
  assert.ok(csv.includes("Spa Low Drag"));
});

test("sample CSV export round-trips cleanly through universal CSV parser", () => {
  const sample = buildSampleTelemetryCsv();
  const session = parseCsvString(sample, "Sample 3-Lap");
  assert.equal(session.laps.length, 3);
  assert.ok(session.channels.some((c) => c.id === "vehicle.speed"));
  assert.ok(session.channels.some((c) => c.id === "driver.throttle"));
  assert.ok(session.channels.some((c) => c.id === "driver.brake_pressure_front"));
  assert.ok(session.channels.some((c) => c.id === "imu.lat_g"));
  assert.ok(session.channels.some((c) => c.id === "engine.rpm"));
});

test("stint fuel strategy computes pit window, reserve, and degradation slope accurately", () => {
  const laps = [
    { lap_number: 1, lap_type: "OutLap", lap_time_s: 112, sector_times_s: [38, 37, 37], length_m: 4909, max_speed_kmh: 240, is_valid: false },
    { lap_number: 2, lap_type: "FlyingLap", lap_time_s: 100.0, sector_times_s: [33, 34, 33], length_m: 4909, max_speed_kmh: 264, is_valid: true },
    { lap_number: 3, lap_type: "FlyingLap", lap_time_s: 100.2, sector_times_s: [33.1, 34.0, 33.1], length_m: 4909, max_speed_kmh: 263, is_valid: true },
    { lap_number: 4, lap_type: "FlyingLap", lap_time_s: 100.4, sector_times_s: [33.2, 34.0, 33.2], length_m: 4909, max_speed_kmh: 262, is_valid: true },
  ];
  const res = computeStintFuelStrategy({
    laps,
    fuelStartKg: 53,
    burnPerLapKg: 2.5,
    raceLaps: 25,
    reserveKg: 3,
  });
  assert.equal(res.maxStintLaps, 20);
  assert.equal(res.pitWindowLap, 19);
  assert.equal(res.totalFuelRequiredKg, 65.5);
  assert.equal(res.fuelDeltaKg, -12.5);
  assert.ok(Math.abs(res.degradationSecPerLap - 0.2) < 1e-6);
});

test("session state sync derives top-bar circuit/class and prevents lap/worksheet mismatches", () => {
  assert.equal(
    inferCircuitSlug({ id: "demo-istanbul-gt3", track_name: "Intercity Istanbul Park", name: "Istanbul Park Test — GT3" }),
    "istanbul",
  );
  assert.equal(
    inferCircuitSlug({ id: "demo-monaco-f1", track_name: "Circuit de Monaco", name: "Monaco Street Circuit Test — F1" }),
    "monaco",
  );
  assert.equal(
    inferCircuitSlug({ id: "csv-1", track_name: "Silverstone GP", name: "Customer Log" }),
    "custom",
  );
  assert.equal(inferCircuitSlug(null), "imola");

  assert.equal(inferVehicleClass({ vehicle_profile: "Formula" }), "Formula");
  assert.equal(inferVehicleClass({ vehicle_profile: "GT3" }), "GT3");
  assert.equal(inferVehicleClass({ vehicle_profile: "MotoGP" }), "MotoGP");
  assert.equal(inferVehicleClass({ vehicle_profile: "Custom" }), null);
  assert.equal(inferVehicleClass(null), null);

  // Ref/Comp collision prevention swaps comparison lap to prior reference
  assert.deepEqual(resolveRefLapSelection(4, 2, 4), { refLap: 4, compLap: 2 });
  assert.deepEqual(resolveRefLapSelection(4, 4, 4), { refLap: 4, compLap: null });
  assert.equal(resolveCompLapSelection(3, 3), null);
  assert.equal(resolveCompLapSelection(4, 3), 4);

  // MotoGP sessions fall back from 4-wheel tyres-aero worksheet
  assert.equal(reconcileWorksheetForSession("tyres-aero", { vehicle_profile: "MotoGP" }), "driver-inputs");
  assert.equal(reconcileWorksheetForSession("tyres-aero", { vehicle_profile: "Formula" }), "tyres-aero");
});
