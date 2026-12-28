import type { LapSummary } from "../types/telemetry";

export interface StintFuelInput {
  laps: LapSummary[];
  fuelStartKg: number;
  burnPerLapKg: number;
  raceLaps: number;
  reserveKg: number;
}

export interface StintFuelResult {
  flyingLaps: LapSummary[];
  avgLapTimeS: number;
  bestLapTimeS: number;
  degradationSecPerLap: number;
  slopeInterceptS: number;
  maxStintLaps: number;
  pitWindowLap: number;
  totalFuelRequiredKg: number;
  fuelDeltaKg: number; // positive = surplus, negative = deficit
  fuelSaveTargetKgPerLap: number;
}

/**
 * Deterministic stint pace degradation (ordinary least-squares linear trend)
 * and FIA race fuel/pit-window strategy calculator.
 */
export function computeStintFuelStrategy(input: StintFuelInput): StintFuelResult {
  const flying = input.laps.filter((l) => l.lap_type === "FlyingLap");
  const pool = flying.length > 0 ? flying : input.laps;

  const avgLapTimeS =
    pool.length > 0 ? pool.reduce((acc, l) => acc + l.lap_time_s, 0) / pool.length : 0;
  const bestLapTimeS =
    pool.length > 0 ? Math.min(...pool.map((l) => l.lap_time_s)) : 0;

  let slope = 0;
  let intercept = avgLapTimeS;
  if (pool.length >= 2) {
    const n = pool.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    for (let i = 0; i < n; i++) {
      const x = pool[i].lap_number;
      const y = pool[i].lap_time_s;
      sumX += x;
      sumY += y;
      sumXY += x * y;
      sumXX += x * x;
    }
    const denom = n * sumXX - sumX * sumX;
    if (Math.abs(denom) > 1e-9) {
      slope = (n * sumXY - sumX * sumY) / denom;
      intercept = (sumY - slope * sumX) / n;
    }
  }

  const usableFuel = Math.max(0, input.fuelStartKg - input.reserveKg);
  const safeBurn = Math.max(0.01, input.burnPerLapKg);
  const maxStintLaps = Math.floor(usableFuel / safeBurn);
  const pitWindowLap = Math.max(1, maxStintLaps - 1);
  const totalFuelRequiredKg = input.raceLaps * safeBurn + input.reserveKg;
  const fuelDeltaKg = input.fuelStartKg - totalFuelRequiredKg;
  const fuelSaveTargetKgPerLap =
    input.raceLaps > 0 ? usableFuel / input.raceLaps : safeBurn;

  return {
    flyingLaps: pool,
    avgLapTimeS,
    bestLapTimeS,
    degradationSecPerLap: slope,
    slopeInterceptS: intercept,
    maxStintLaps,
    pitWindowLap,
    totalFuelRequiredKg,
    fuelDeltaKg,
    fuelSaveTargetKgPerLap,
  };
}
