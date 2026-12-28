import test from "node:test";
import assert from "node:assert/strict";
import {
  browserFallback,
  parseCsvString,
  resampleLinear,
} from "../src/lib/browserFallback.ts";
import { computeStintFuelStrategy } from "../src/lib/stintStrategy.ts";

test("Edge 1: Dirty CSV with quotes, NaN/N/A dropouts, CRLF, blank lines, and mixed-case headers", () => {
  const dirty = [
    '"Lap","Time","CORR SPEED","ThRoTtLe PoS","pBrakeF"',
    "",
    '"1","0.0","100.5","80","0"',
    '"1","0.5","N/A","--","NaN"',
    '"1","1.0","145.0","100","0"',
    '"1","1.5","110.0","0","72.5"',
    "",
  ].join("\r\n");

  const s = parseCsvString(dirty, "Dirty CSV");
  assert.equal(s.laps.length, 1);
  assert.ok(s.channels.some((c) => c.id === "vehicle.speed"));
  assert.ok(s.channels.some((c) => c.id === "driver.throttle"));
  assert.ok(s.channels.some((c) => c.id === "driver.brake_pressure_front"));

  const bin = browserFallback.getLapSeriesBinary(s.id, 1, ["vehicle.speed", "driver.throttle", "driver.brake_pressure_front"], "time");
  assert.equal(bin.x.length, 4);
  for (const ch of bin.series) {
    assert.ok(Array.from(ch).every(Number.isFinite));
  }
});

test("Edge 2: Duplicate timestamps (dt = 0) produce zero NaN/Infinity in CSV, deriv, and lowpass", () => {
  const dup = [
    "Time,Speed,DamperPosFL",
    "0.0,100,20",
    "0.0,120,25",
    "0.5,140,30",
    "0.5,135,28",
    "1.0,110,18",
  ].join("\n");
  const s = parseCsvString(dup, "Dup Timestamps");
  browserFallback.createMathChannel(s.id, {
    id: "math.vel_dup",
    name: "Vel",
    unit: "mm/s",
    expression: "deriv(susp.pos_fl)",
    description: "dup test",
  });
  browserFallback.createMathChannel(s.id, {
    id: "math.lp_dup",
    name: "LP",
    unit: "mm",
    expression: "lowpass(susp.pos_fl, 4)",
    description: "dup lp",
  });
  const bin = browserFallback.getLapSeriesBinary(s.id, 1, ["math.vel_dup", "math.lp_dup"], "time");
  for (const arr of bin.series) {
    assert.ok(Array.from(arr).every(Number.isFinite));
  }
});

test("Edge 3: Negative sensor speeds keep integrated lap distance monotonically non-decreasing", () => {
  const neg = [
    "Time,Speed",
    "0.0,-15",
    "1.0,50",
    "2.0,-5",
    "3.0,80",
  ].join("\n");
  const s = parseCsvString(neg, "Negative Speed");
  const bin = browserFallback.getLapSeriesBinary(s.id, 1, ["vehicle.speed"], "distance");
  for (let i = 1; i < bin.x.length; i++) {
    assert.ok(bin.x[i] >= bin.x[i - 1], `Distance decreased at idx ${i}: ${bin.x[i]} < ${bin.x[i - 1]}`);
  }
});

test("Edge 4: DBC parser ignores CM_/VAL_/BA_ metadata and parses mixed Intel/Motorola signals", () => {
  const dbc = `
VERSION ""
NS_ :
BS_:
BU_: ECU ABS LOGGER
BO_ 128 MIXED_BUS: 8 ECU
 SG_ Sig_Intel : 0|16@1+ (0.5,10) [0|500] "kPa" LOGGER
 SG_ Sig_Moto : 23|16@0- (0.1,-5) [-100|100] "deg" ABS
CM_ BO_ 128 "Mixed endianness test frame";
BA_ "GenMsgCycleTime" BO_ 128 10;
VAL_ 128 Sig_Intel 0 "Off" 1 "On" ;
`;
  const db = browserFallback.parseDbcString(dbc, "Mixed");
  assert.equal(db.messages.length, 1);
  assert.equal(db.messages[0].signals.length, 2);
  assert.equal(db.messages[0].signals[0].byte_order, "Intel (LE)");
  assert.equal(db.messages[0].signals[1].byte_order, "Motorola (BE)");
  assert.equal(db.messages[0].signals[1].signed, true);
  assert.equal(db.messages[0].signals[1].offset, -5);
});

test("Edge 5: DBC parser throws cleanly on empty or malformed input", () => {
  assert.throws(() => browserFallback.parseDbcString("", "Empty"));
  assert.throws(() => browserFallback.parseDbcString("NOT A DBC FILE\nFOO BAR", "Garbage"));
});

test("Edge 6: Formula evaluator blocks code injection and prototype access attempts", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const badFormulas = [
    "constructor.constructor('return 1')()",
    "globalThis.process.exit(1)",
    "Function('return 1')()",
    "process.env.PATH",
    "1; 2",
    "vehicle.speed = 0",
    "unknown.channel + 1",
    "window.alert(1)",
  ];
  for (const expr of badFormulas) {
    assert.throws(
      () =>
        browserFallback.createMathChannel(s.id, {
          id: "math.bad",
          name: "Bad",
          unit: "-",
          expression: expr,
          description: "sec",
        }),
      `Expected formula to be rejected: ${expr}`,
    );
  }
});

test("Edge 7: Formula math edge cases (divide by zero, sqrt negative) return finite values", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  browserFallback.createMathChannel(s.id, {
    id: "math.div0",
    name: "Div0",
    unit: "-",
    expression: "vehicle.speed / 0",
    description: "edge",
  });
  browserFallback.createMathChannel(s.id, {
    id: "math.sqrt_neg",
    name: "SqrtNeg",
    unit: "-",
    expression: "sqrt(-25)",
    description: "edge",
  });
  const bin = browserFallback.getLapSeriesBinary(s.id, s.best_lap_number, ["math.div0", "math.sqrt_neg"], "time");
  assert.ok(Array.from(bin.series[0]).every((v) => v === 0));
  assert.ok(Array.from(bin.series[1]).every((v) => v === 0));
});

test("Edge 8: deriv of constant channel is identically 0", () => {
  const csv = [
    "Time,Speed,DamperPosFL",
    "0.0,100,42",
    "0.1,100,42",
    "0.2,100,42",
    "0.3,100,42",
  ].join("\n");
  const s = parseCsvString(csv, "Const");
  browserFallback.createMathChannel(s.id, {
    id: "math.dv",
    name: "DV",
    unit: "mm/s",
    expression: "deriv(susp.pos_fl)",
    description: "const",
  });
  const bin = browserFallback.getLapSeriesBinary(s.id, 1, ["math.dv"], "time");
  assert.ok(Array.from(bin.series[0]).every((v) => v === 0));
});

test("Edge 9: lowpass filter strictly reduces variance on noisy oscillating signal", () => {
  const rows = ["Time,Speed,Brake"];
  for (let i = 0; i < 200; i++) {
    const t = i * 0.02;
    const noisy = 50 + 30 * (i % 2 === 0 ? 1 : -1);
    rows.push(`${t.toFixed(3)},150,${noisy}`);
  }
  const s = parseCsvString(rows.join("\n"), "Noisy Brake");
  browserFallback.createMathChannel(s.id, {
    id: "math.brk_lp",
    name: "Brk LP",
    unit: "bar",
    expression: "lowpass(driver.brake_pressure_front, 2)",
    description: "lp",
  });
  const bin = browserFallback.getLapSeriesBinary(s.id, 1, ["driver.brake_pressure_front", "math.brk_lp"], "time");
  const variance = (arr) => {
    const m = arr.reduce((a, b) => a + b, 0) / arr.length;
    return arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length;
  };
  assert.ok(variance(bin.series[1]) < variance(bin.series[0]) * 0.25);
});

test("Edge 10: Binary Float64Array decoder handles empty, truncated, and 10k x 6 buffers", () => {
  const decode = (raw) => {
    const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    if (bytes.byteLength < 8) return { x: new Float64Array(0), series: [] };
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const n = view.getUint32(0, true);
    const k = view.getUint32(4, true);
    if (n === 0) return { x: new Float64Array(0), series: [] };
    let off = 8;
    const x = new Float64Array(bytes.buffer, bytes.byteOffset + off, n);
    off += n * 8;
    const series = [];
    for (let s = 0; s < k; s++) {
      series.push(new Float64Array(bytes.buffer, bytes.byteOffset + off, n));
      off += n * 8;
    }
    return { x, series };
  };

  assert.equal(decode(new ArrayBuffer(0)).x.length, 0);
  assert.equal(decode(new ArrayBuffer(4)).x.length, 0);
  const zeroPts = new ArrayBuffer(8);
  new DataView(zeroPts).setUint32(0, 0, true);
  assert.equal(decode(zeroPts).x.length, 0);

  const N = 10000, K = 6;
  const big = new ArrayBuffer(8 + N * (K + 1) * 8);
  const dv = new DataView(big);
  dv.setUint32(0, N, true);
  dv.setUint32(4, K, true);
  new Float64Array(big, 8, N).set(Array.from({ length: N }, (_, i) => i));
  new Float64Array(big, 8 + N * 8 * K, N).fill(42.5);
  const decoded = decode(big);
  assert.equal(decoded.x.length, N);
  assert.equal(decoded.series.length, K);
  assert.equal(decoded.x[9999], 9999);
  assert.equal(decoded.series[5][5000], 42.5);
});

test("Edge 11: Resampler handles empty, single-point, duplicate x, and non-monotonic targets", () => {
  assert.deepEqual(resampleLinear([], [], [0, 1, 2]), [0, 0, 0]);
  assert.deepEqual(resampleLinear([5], [77], [0, 5, 10]), [77, 77, 77]);
  const dup = resampleLinear([0, 1, 1, 2], [0, 10, 20, 30], [0.5, 1, 1.5]);
  assert.ok(dup.every(Number.isFinite));
  const nonMono = resampleLinear([-10, 0, 10], [0, 50, 100], [10, -10, 0, 5, -5]);
  assert.deepEqual(nonMono, [100, 0, 50, 75, 25]);
});

test("Edge 12: Stint Fuel Strategy handles zero burn rate, deficit fuel, and empty laps", () => {
  const zeroBurn = computeStintFuelStrategy({ laps: [], fuelStartKg: 40, burnPerLapKg: 0, raceLaps: 10, reserveKg: 2 });
  assert.ok(Number.isFinite(zeroBurn.maxStintLaps));
  assert.equal(zeroBurn.avgLapTimeS, 0);

  const deficit = computeStintFuelStrategy({
    laps: [{ lap_number: 1, lap_type: "FlyingLap", lap_time_s: 95, sector_times_s: [31, 32, 32], length_m: 4909, max_speed_kmh: 260, is_valid: true }],
    fuelStartKg: 2,
    burnPerLapKg: 2.5,
    raceLaps: 20,
    reserveKg: 4,
  });
  assert.equal(deficit.maxStintLaps, 0);
  assert.equal(deficit.pitWindowLap, 1);
  assert.ok(deficit.fuelDeltaKg < 0);
  assert.equal(deficit.degradationSecPerLap, 0);
});

test("Edge 13: Stint Fuel Strategy captures negative degradation (faster as fuel burns)", () => {
  const laps = [
    { lap_number: 1, lap_type: "FlyingLap", lap_time_s: 101.0, sector_times_s: [33, 34, 34], length_m: 4909, max_speed_kmh: 255, is_valid: true },
    { lap_number: 2, lap_type: "FlyingLap", lap_time_s: 100.5, sector_times_s: [33, 33.8, 33.7], length_m: 4909, max_speed_kmh: 258, is_valid: true },
    { lap_number: 3, lap_type: "FlyingLap", lap_time_s: 100.0, sector_times_s: [32.9, 33.6, 33.5], length_m: 4909, max_speed_kmh: 260, is_valid: true },
  ];
  const res = computeStintFuelStrategy({ laps, fuelStartKg: 50, burnPerLapKg: 2, raceLaps: 20, reserveKg: 2 });
  assert.ok(Math.abs(res.degradationSecPerLap - (-0.5)) < 1e-6);
});

test("Edge 14: remapChannel throws on unknown session or unknown canonical channel", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  assert.throws(() => browserFallback.remapChannel("no-such-session", "vehicle.speed", "driver.throttle"));
  assert.throws(() => browserFallback.remapChannel(s.id, "vehicle.speed", "nonexistent.canonical"));
});

test("Edge 15: updateSectorGates clamps out-of-range gates cleanly", () => {
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const updated = browserFallback.updateSectorGates(s.id, 99999, 120000);
  for (const lap of updated.laps) {
    assert.ok(lap.sector_times_s.every((v) => Number.isFinite(v) && v >= 0.1));
  }
});

test("Edge 16: getLapSeriesBinary handles nonexistent lap or session safely", () => {
  const empty1 = browserFallback.getLapSeriesBinary("missing-session", 1, ["vehicle.speed"], "distance");
  assert.equal(empty1.x.length, 0);
  const s = browserFallback.loadDemoCircuit("imola", "GT3");
  const empty2 = browserFallback.getLapSeriesBinary(s.id, 999, ["vehicle.speed"], "distance");
  assert.equal(empty2.x.length, 0);
});
