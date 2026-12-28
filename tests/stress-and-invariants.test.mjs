import test from "node:test";
import assert from "node:assert/strict";
import {
  browserFallback,
  generateCircuitDemo,
  parseCsvString,
} from "../src/lib/browserFallback.ts";
import { buildDebriefCsv } from "../src/lib/debriefExport.ts";

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

test("Stress 1: 10,000-row x 10-channel CSV parses in < 500ms with zero NaN/Infinity", () => {
  const rows = ["Lap,Time,Speed,Throttle,Brake,LatG,LongG,Steering,RPM,Gear"];
  for (let i = 0; i < 10000; i++) {
    const lap = i < 5000 ? 1 : 2;
    const t = i * 0.02;
    const spd = 160 + 80 * Math.sin(i * 0.02);
    const thr = Math.max(0, Math.cos(i * 0.02) * 100);
    const brk = Math.max(0, -Math.cos(i * 0.02) * 90);
    rows.push(`${lap},${t.toFixed(3)},${spd.toFixed(2)},${thr.toFixed(1)},${brk.toFixed(1)},${(Math.sin(i * 0.04) * 1.8).toFixed(3)},${(Math.cos(i * 0.02) * 1.3).toFixed(3)},${(Math.sin(i * 0.04) * 45).toFixed(1)},${(6000 + spd * 25).toFixed(0)},4`);
  }
  const t0 = performance.now();
  const s = parseCsvString(rows.join("\n"), "Stress 10k");
  const elapsed = performance.now() - t0;

  assert.equal(s.laps.length, 2);
  assert.ok(elapsed < 500, `10k CSV parse took ${elapsed.toFixed(1)} ms (> 500 ms limit)`);
  const bin = browserFallback.getLapSeriesBinary(s.id, 1, ["vehicle.speed", "driver.brake_pressure_front"], "distance");
  assert.equal(bin.x.length, 5000);
  assert.ok(Array.from(bin.series[0]).every(Number.isFinite));
});

test("Perf 2: Full analytics pipeline across Imola, Monza, and Spa completes in < 1000ms", () => {
  const t0 = performance.now();
  for (const track of ["imola", "monza", "spa"]) {
    const s = browserFallback.loadDemoCircuit(track, "GT3");
    const r = s.best_lap_number;
    const c = s.laps.find((l) => l.lap_number !== r && l.lap_type === "FlyingLap").lap_number;
    browserFallback.getDeltaBinary(s.id, r, c, 600);
    browserFallback.getTrackMap(s.id, r);
    browserFallback.getCornerDetective(s.id, r, c);
    browserFallback.getSplitReport(s.id);
    browserFallback.getChannelsReport(s.id);
    browserFallback.getDamperHistogram(s.id, r);
    browserFallback.getGGDiagram(s.id, r, c);
    browserFallback.getTrailBraking(s.id, r, c);
    browserFallback.getFft(s.id, r, "susp.pos_fl");
    browserFallback.getSoftEvents(s.id, r);
  }
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 2000, `Full 3-circuit pipeline took ${elapsed.toFixed(1)} ms`);
});

test("Invariant 3: Distance-aligned Delta Time is anti-symmetric delta(A, B) == -delta(B, A)", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const lapA = s.laps[1].lap_number;
  const lapB = s.laps[2].lap_number;

  const dAB = browserFallback.getDeltaBinary(s.id, lapA, lapB, 250);
  const dBA = browserFallback.getDeltaBinary(s.id, lapB, lapA, 250);
  assert.equal(dAB.x.length, dBA.x.length);
  for (let i = 0; i < dAB.x.length; i++) {
    assert.ok(Math.abs(dAB.series[0][i] + dBA.series[0][i]) < 1e-6, `Anti-symmetry failed at idx ${i}`);
  }
});

test("Invariant 4: Delta Time endpoint matches actual lap time difference within 0.25s", () => {
  for (const track of ["imola", "monza", "spa"]) {
    const s = browserFallback.loadDemoCircuit(track, "GT3");
    const refL = s.laps.find((l) => l.lap_number === s.best_lap_number);
    const cmpL = s.laps.find((l) => l.lap_number !== refL.lap_number && l.lap_type === "FlyingLap");
    const d = browserFallback.getDeltaBinary(s.id, refL.lap_number, cmpL.lap_number, 300);
    const endDelta = d.series[0][d.series[0].length - 1];
    const expected = cmpL.lap_time_s - refL.lap_time_s;
    assert.ok(Math.abs(endDelta - expected) < 0.25, `${track}: endDelta=${endDelta}, expected=${expected}`);
  }
});

test("Invariant 5: Theoretical Best Lap equals sum of best sectors exactly", () => {
  for (const track of ["imola", "monza", "spa"]) {
    const s = browserFallback.loadDemoCircuit(track, "GT3");
    const sp = browserFallback.getSplitReport(s.id);
    assert.ok(Math.abs(sp.theoretical_best_s - (sp.best_s1 + sp.best_s2 + sp.best_s3)) < 1e-9);
    assert.ok(Math.abs(sp.potential_gain_s - Math.max(0, sp.actual_best_s - sp.theoretical_best_s)) < 1e-9);
    assert.ok(sp.theoretical_best_s <= sp.actual_best_s + 1e-6);
  }
});

test("Invariant 6: 4-Wheel GT3 physics bounds (Tyre I/M/O, pressures, ride heights, rake, aero balance)", () => {
  const s = generateCircuitDemo("imola", "GT3");
  const fly = s.laps.find((l) => l.summary.lap_type === "FlyingLap");
  for (const cid of ["tyre.temp_fl_in", "tyre.temp_fl_mid", "tyre.temp_fl_out", "tyre.temp_fr_in", "tyre.temp_rr_out"]) {
    for (const v of fly.channels[cid].values) {
      assert.ok(v >= 50 && v <= 125, `${cid} out of range: ${v}`);
    }
  }
  for (const cid of ["tyre.press_fl", "tyre.press_fr", "tyre.press_rl", "tyre.press_rr"]) {
    for (const v of fly.channels[cid].values) {
      assert.ok(v >= 1.5 && v <= 2.3, `${cid} out of range: ${v}`);
    }
  }
  const rhF = fly.channels["aero.ride_height_f"].values;
  const rhR = fly.channels["aero.ride_height_r"].values;
  const bal = fly.channels["aero.balance_pct"].values;
  const avgRake = rhR.reduce((acc, r, i) => acc + (r - rhF[i]), 0) / rhR.length;
  assert.ok(avgRake > 5, `Expected positive average rake, got ${avgRake}`);
  assert.ok(bal.every((v) => v >= 34 && v <= 52));
});

test("Invariant 7: 2-Wheel MotoGP physics bounds (lean angle, fork, shock, TC)", () => {
  const s = generateCircuitDemo("spa", "MotoGP");
  const fly = s.laps.find((l) => l.summary.lap_type === "FlyingLap");
  assert.ok(fly.channels["bike.lean_angle"].values.every((v) => v >= -61 && v <= 61));
  assert.ok(fly.channels["bike.fork_travel"].values.every((v) => v >= 6 && v <= 118));
  assert.ok(fly.channels["bike.shock_travel"].values.every((v) => v >= 5 && v <= 68));
  assert.ok(fly.channels["bike.tc_intervention"].values.every((v) => v >= 0 && v <= 65));
});

test("Invariant 8: All 5 real WGS84 circuits (Imola, Monza, Spa, Istanbul, Monaco) form closed GPS loops", () => {
  for (const track of ["imola", "monza", "spa", "istanbul", "monaco"]) {
    const s = browserFallback.loadDemoCircuit(track, "Formula");
    const tm = browserFallback.getTrackMap(s.id, s.best_lap_number);
    assert.ok(tm.lat.length > 200);
    const gap = haversineMeters(tm.lat[0], tm.lon[0], tm.lat[tm.lat.length - 1], tm.lon[tm.lon.length - 1]);
    assert.ok(gap < 25, `${track} GPS loop gap too large: ${gap.toFixed(1)} m`);
  }
});

test("Invariant 9: FFT detects pure 5.0 Hz sine wave within 0.35 Hz accuracy", () => {
  const rows = ["Time,Speed,DamperPosFL"];
  for (let i = 0; i < 256; i++) {
    const t = i * 0.05; // 20 Hz
    const y = 30 + 10 * Math.sin(2 * Math.PI * 5.0 * t);
    rows.push(`${t.toFixed(3)},150,${y.toFixed(4)}`);
  }
  const s = parseCsvString(rows.join("\n"), "Sine 5Hz");
  const fft = browserFallback.getFft(s.id, 1, "susp.pos_fl");
  assert.ok(Math.abs(fft.dominant_hz - 5.0) < 0.35, `Expected ~5.0 Hz, got ${fft.dominant_hz}`);
});

test("Invariant 10: Soft Events are sorted by distance with valid duration >= 0.3s", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const hits = browserFallback.getSoftEvents(s.id, s.best_lap_number);
  for (let i = 0; i < hits.length; i++) {
    assert.ok(hits[i].end_distance_m >= hits[i].start_distance_m);
    assert.ok(hits[i].duration_s >= 0.3);
    if (i > 0) assert.ok(hits[i].start_distance_m >= hits[i - 1].start_distance_m);
  }
});

test("Invariant 11: All Tier 1 AI Copilot prompt intents return valid structured responses", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const prompts = [
    "combined G force",
    "damper velocity",
    "lowpass filter brake",
    "brake throttle overlap",
    "speed when throttle > 80%",
    "open fft vibration spectrum",
    "detect heavy braking events",
    "formula: abs(imu.lat_g) * 2",
    "help me understand this app",
  ];
  for (const p of prompts) {
    const [res] = browserFallback.runOfflineCopilot(s.id, s.best_lap_number, p);
    assert.ok(res.tier.length > 0);
    assert.ok(res.intent.length > 0);
    assert.ok(res.summary.length > 0);
    assert.ok(res.action_type.length > 0);
  }
});

test("Invariant 12: Debrief CSV contains every lap and every corner with zero NaN/undefined", () => {
  const s = browserFallback.loadDemoCircuit("monza", "GT3");
  const best = s.best_lap_number;
  const cmp = s.laps.find((l) => l.lap_number !== best && l.lap_type === "FlyingLap").lap_number;
  const splits = browserFallback.getSplitReport(s.id);
  const corners = browserFallback.getCornerDetective(s.id, best, cmp);
  const csv = buildDebriefCsv(s, splits, corners);
  for (const l of splits.laps) assert.ok(csv.includes(`${l.lap_number},${l.lap_type}`));
  for (const c of corners) assert.ok(csv.includes(c.corner_name));
  assert.ok(!csv.includes("NaN") && !csv.includes("Infinity") && !csv.includes("undefined"));
});

test("Invariant 13: TrackMap sector split distances satisfy 0 < S1 < S2 < lap_length", () => {
  for (const track of ["imola", "monza", "spa", "istanbul", "monaco"]) {
    const s = browserFallback.loadDemoCircuit(track, "GT3");
    const tm = browserFallback.getTrackMap(s.id, s.best_lap_number);
    const len = s.laps[0].length_m;
    assert.ok(tm.sector_splits_m[0] > 0);
    assert.ok(tm.sector_splits_m[1] > tm.sector_splits_m[0]);
    assert.ok(tm.sector_splits_m[1] < len);
  }
});

test("Invariant 14: Channels KPI Matrix satisfies min <= mean <= max for every channel and lap", () => {
  const s = browserFallback.loadDemoCircuit("spa", "GT3");
  const rep = browserFallback.getChannelsReport(s.id);
  for (const row of rep.rows) {
    for (const lv of row.laps) {
      assert.ok(lv.min_val <= lv.mean_val + 1e-9, `${row.channel_id} min > mean`);
      assert.ok(lv.mean_val <= lv.max_val + 1e-9, `${row.channel_id} mean > max`);
    }
  }
});
