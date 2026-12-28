import test from "node:test";
import assert from "node:assert/strict";
import { browserFallback } from "../src/lib/browserFallback.ts";
import { buildDebriefCsv, buildSampleTelemetryCsv } from "../src/lib/debriefExport.ts";
import { computeStintFuelStrategy } from "../src/lib/stintStrategy.ts";

test("Scenario 1: Trackside CSV drag-drop without GPS stays crash-free across all reports", () => {
  const csv = buildSampleTelemetryCsv();
  const s = browserFallback.importCsvText(csv, "Trackside No-GPS Log");
  assert.equal(s.laps.length, 3);

  const trackMap = browserFallback.getTrackMap(s.id, s.best_lap_number);
  assert.equal(trackMap.lat.length, 0);
  assert.equal(trackMap.lon.length, 0);

  const otherLap = s.laps.find((l) => l.lap_number !== s.best_lap_number).lap_number;
  const corners = browserFallback.getCornerDetective(s.id, s.best_lap_number, otherLap);
  assert.ok(corners.length >= 1, "Expected dynamic corner segmentation on GPS-less CSV");
  for (const c of corners) {
    assert.ok(Number.isFinite(c.ref_min_speed_kmh));
    assert.ok(Number.isFinite(c.comp_min_speed_kmh));
    assert.ok(Number.isFinite(c.time_loss_s));
  }

  const delta = browserFallback.getDeltaBinary(s.id, s.best_lap_number, otherLap, 100);
  assert.ok(delta.x.length > 0);
  assert.ok(Array.from(delta.series[0]).every(Number.isFinite));

  const splits = browserFallback.getSplitReport(s.id);
  assert.ok(Number.isFinite(splits.theoretical_best_s));
});

test("Scenario 2: Trailing 1-row lap after Start/Finish is discarded (no 0.000s ghost lap)", () => {
  const csv = [
    "Lap,Time,Speed,Throttle",
    "1,0.0,120,90",
    "1,0.5,140,100",
    "1,1.0,110,10",
    "2,1.5,130,95",
    "2,2.0,150,100",
    "2,2.5,125,40",
    "3,3.0,90,0", // Single trailing row when logger stopped
  ].join("\n");
  const s = browserFallback.importCsvText(csv, "Trailing Row Log");
  assert.equal(s.laps.length, 2);
  assert.ok(s.laps.every((l) => l.lap_time_s > 0.5));
});

test("Scenario 3: MotoGP 2-wheel workflow uses bike.fork_travel for damper velocity AI prompt", () => {
  const s = browserFallback.loadDemoCircuit("spa", "MotoGP");
  const best = s.best_lap_number;
  const [res, updated] = browserFallback.runOfflineCopilot(s.id, best, "Calculate damper velocity");
  assert.equal(res.action_type, "create_math_channel");
  assert.equal(res.formula, "deriv(bike.fork_travel)");
  assert.ok(updated.channels.some((c) => c.id === "math.fork_vel"));

  const hists = browserFallback.getDamperHistogram(s.id, best);
  assert.equal(hists.length, 2);
  for (const h of hists) {
    const sum = h.ls_bump_pct + h.hs_bump_pct + h.ls_rebound_pct + h.hs_rebound_pct;
    assert.ok(Math.abs(sum - 100) < 0.01);
  }
});

test("Scenario 4: Explicit 'formula:' AI Copilot compiles safe math and rejects unsafe code", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const [res, updated] = browserFallback.runOfflineCopilot(
    s.id,
    s.best_lap_number,
    "formula: abs(imu.lat_g) * 10",
  );
  assert.equal(res.action_type, "create_math_channel");
  assert.ok(updated.channels.some((c) => c.id === res.created_channel_id));

  assert.throws(() =>
    browserFallback.runOfflineCopilot(s.id, s.best_lap_number, "formula: eval('alert(1)')"),
  );
});

test("Scenario 5: FIA Sector Gate Editor recalculates sector sums exactly to lap time", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const updated = browserFallback.updateSectorGates(s.id, 1450, 3200);
  for (const lap of updated.laps) {
    const sum = lap.sector_times_s[0] + lap.sector_times_s[1] + lap.sector_times_s[2];
    assert.ok(Math.abs(sum - lap.lap_time_s) < 0.005, `Sector sum ${sum} != lap time ${lap.lap_time_s}`);
  }
});

test("Scenario 6: Auto Channel Mapper remaps unknown custom channel to canonical vehicle.speed", () => {
  const csv = [
    "Time,MyCustomVel,Throttle",
    "0.0,100,80",
    "0.5,135,100",
    "1.0,110,15",
  ].join("\n");
  const s = browserFallback.importCsvText(csv, "Custom Header CSV");
  assert.ok(s.channels.some((c) => c.id === "custom.mycustomvel"));

  const remapped = browserFallback.remapChannel(s.id, "custom.mycustomvel", "vehicle.speed");
  assert.ok(remapped.channels.some((c) => c.id === "vehicle.speed"));
  assert.ok(!remapped.channels.some((c) => c.id === "custom.mycustomvel"));

  const bin = browserFallback.getLapSeriesBinary(s.id, 1, ["vehicle.speed"], "time");
  assert.equal(bin.series[0].length, 3);
  assert.equal(bin.series[0][1], 135);
});

test("Scenario 7: CAN .dbc parser decodes messages, hex IDs, byte order, signedness, and units", () => {
  const dbcText = `
BO_ 320 STEER_SENSOR: 8 EPS
 SG_ Steer_Deg : 0|16@0- (0.1,-10) [-720|720] "deg" LOGGER,ABS
 SG_ Steer_Rate : 16|16@1+ (0.5,0) [0|1000] "deg/s" LOGGER
`;
  const db = browserFallback.parseDbcString(dbcText, "Custom EPS");
  assert.equal(db.messages.length, 1);
  assert.equal(db.messages[0].id_hex, "0x140");
  assert.equal(db.messages[0].signals[0].byte_order, "Motorola (BE)");
  assert.equal(db.messages[0].signals[0].signed, true);
  assert.equal(db.messages[0].signals[0].offset, -10);
  assert.equal(db.messages[0].signals[1].unit, "deg/s");
});

test("Scenario 8: Single-lap session (no comparison lap) yields zero NaN/Infinity across reports", () => {
  const csv = [
    "Time,Speed,Throttle,Brake,LatG,LongG",
    "0.0,120,90,0,0.2,0.4",
    "0.5,160,100,0,0.3,0.6",
    "1.0,95,0,80,1.1,-1.4",
    "1.5,130,85,0,0.5,0.5",
  ].join("\n");
  const s = browserFallback.importCsvText(csv, "Single Lap Test");
  const splits = browserFallback.getSplitReport(s.id);
  const gg = browserFallback.getGGDiagram(s.id, 1, null);
  const tb = browserFallback.getTrailBraking(s.id, 1, null);
  const chRep = browserFallback.getChannelsReport(s.id);
  const outCsv = buildDebriefCsv(s, splits, []);

  assert.ok(Number.isFinite(splits.actual_best_s));
  assert.ok(Number.isFinite(gg.ref_peak_g));
  assert.ok(Number.isFinite(tb.refOverlapPct));
  assert.ok(chRep.rows.length > 0);
  assert.ok(!outCsv.includes("NaN") && !outCsv.includes("Infinity"));
});

test("Scenario 9: Zoom-window binary query returns points strictly inside requested distance range", () => {
  const s = browserFallback.loadDemoCircuit("monza", "GT3");
  const bin = browserFallback.getLapSeriesBinary(s.id, s.best_lap_number, ["vehicle.speed"], "distance", 1500, 1900);
  assert.ok(bin.x.length > 5);
  for (let i = 0; i < bin.x.length; i++) {
    assert.ok(bin.x[i] >= 1500 && bin.x[i] <= 1900);
  }
});

test("Scenario 10: Multi-circuit switch (Imola -> Monza -> Spa) keeps fuel strategy invariants valid", () => {
  for (const track of ["imola", "monza", "spa"]) {
    const s = browserFallback.loadDemoCircuit(track, "GT3");
    const st = computeStintFuelStrategy({
      laps: s.laps,
      fuelStartKg: 60,
      burnPerLapKg: 2.2,
      raceLaps: 24,
      reserveKg: 3,
    });
    assert.ok(st.maxStintLaps > 0);
    assert.ok(st.pitWindowLap >= 1 && st.pitWindowLap <= st.maxStintLaps);
    assert.ok(Number.isFinite(st.degradationSecPerLap));
    assert.ok(Number.isFinite(st.totalFuelRequiredKg));
  }
});
