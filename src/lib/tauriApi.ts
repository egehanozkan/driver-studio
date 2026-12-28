import { invoke } from "@tauri-apps/api/core";
import { browserFallback } from "./browserFallback";
import type {
  BinarySeriesPayload,
  ChannelsReportData,
  CopilotResponse,
  CornerDeltaReport,
  DamperChannelHist,
  DbcDatabase,
  DetectedDriveSession,
  FftSpectrumData,
  GGDiagramData,
  LlamaStatus,
  MathChannelSpec,
  SessionSummary,
  SoftEventHit,
  SoftEventRule,
  SplitReportData,
  TrackMapData,
  VehicleProfile,
  XAxisMode,
} from "../types/telemetry";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Decode little-endian binary payload `[u32 numPoints][u32 numSeries][f64 x...][f64 series_0...]`
 * directly into typed Float64Array views without JSON parsing overhead.
 */
export function decodeBinarySeries(raw: ArrayBuffer | Uint8Array): BinarySeriesPayload {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  if (bytes.byteLength < 8) {
    return { x: new Float64Array(0), series: [] };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const numPoints = view.getUint32(0, true);
  const numSeries = view.getUint32(4, true);
  if (numPoints === 0) return { x: new Float64Array(0), series: [] };

  let offset = 8;
  const x = new Float64Array(bytes.buffer, bytes.byteOffset + offset, numPoints);
  offset += numPoints * 8;
  const series: Float64Array[] = [];
  for (let s = 0; s < numSeries; s++) {
    series.push(new Float64Array(bytes.buffer, bytes.byteOffset + offset, numPoints));
    offset += numPoints * 8;
  }
  return { x, series };
}

export async function loadDemoSession(profile: VehicleProfile | string): Promise<SessionSummary> {
  if (!isTauriRuntime()) return browserFallback.loadDemoCircuit("imola", (profile as VehicleProfile) || "GT3");
  return invoke<SessionSummary>("load_demo_session", { profile });
}

export async function loadDemoCircuit(track: string, profile: VehicleProfile | string): Promise<SessionSummary> {
  if (!isTauriRuntime()) return browserFallback.loadDemoCircuit(track, (profile as VehicleProfile) || "GT3");
  return invoke<SessionSummary>("load_demo_circuit", { track, profile });
}

export async function importCsvSession(path: string): Promise<SessionSummary> {
  return invoke<SessionSummary>("import_csv_session", { path });
}

export async function importCsvText(content: string, name: string): Promise<SessionSummary> {
  return browserFallback.importCsvText(content, name);
}

export async function fetchTrailBraking(sessionId: string, refLap: number, compLap: number | null) {
  // Computed directly from canonical IMU & brake channels in both Web Preview and Tauri
  if (!isTauriRuntime()) {
    return browserFallback.getTrailBraking(sessionId, refLap, compLap);
  }
  const [refBin, compBin] = await Promise.all([
    fetchLapSeriesBinary({
      sessionId,
      lapNumber: refLap,
      channelIds: ["imu.lat_g", "driver.brake_pressure_front"],
      axis: "distance",
      maxPoints: 1200,
    }),
    compLap != null
      ? fetchLapSeriesBinary({
          sessionId,
          lapNumber: compLap,
          channelIds: ["imu.lat_g", "driver.brake_pressure_front"],
          axis: "distance",
          maxPoints: 1200,
        })
      : Promise.resolve(null),
  ]);
  const filter = (bin: BinarySeriesPayload | null) => {
    if (!bin || bin.series.length < 2) return { absLat: [] as number[], brake: [] as number[], peakBrk: 0, overlapPct: 0 };
    const absLat: number[] = [];
    const brake: number[] = [];
    let peakBrk = 0, brkCount = 0, overlapCount = 0;
    for (let i = 0; i < bin.x.length; i++) {
      const b = bin.series[1][i];
      const g = Math.abs(bin.series[0][i]);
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
  const r = filter(refBin);
  const c = filter(compBin);
  return {
    refAbsLatG: r.absLat,
    refBrakeBar: r.brake,
    compAbsLatG: c.absLat,
    compBrakeBar: c.brake,
    refPeakBrake: r.peakBrk,
    refOverlapPct: r.overlapPct,
    compOverlapPct: c.overlapPct,
  };
}

export async function importMotecLd(path: string): Promise<SessionSummary> {
  return invoke<SessionSummary>("import_motec_ld", { path });
}

export async function importIracingIbt(path: string): Promise<SessionSummary> {
  return invoke<SessionSummary>("import_iracing_ibt", { path });
}

export async function importDbcFile(path: string): Promise<DbcDatabase> {
  return invoke<DbcDatabase>("import_dbc_file", { path });
}

export async function importDbcText(content: string, name: string): Promise<DbcDatabase> {
  return browserFallback.parseDbcString(content, name);
}

export async function loadDemoDbc(): Promise<DbcDatabase> {
  if (!isTauriRuntime()) return browserFallback.loadDemoDbc();
  return invoke<DbcDatabase>("load_demo_dbc");
}

export async function listDbcDatabases(): Promise<DbcDatabase[]> {
  if (!isTauriRuntime()) return [browserFallback.loadDemoDbc()];
  return invoke<DbcDatabase[]>("list_dbc_databases");
}

export async function scanRemovableDrives(): Promise<DetectedDriveSession[]> {
  if (!isTauriRuntime()) return [];
  return invoke<DetectedDriveSession[]>("scan_removable_drives");
}

export async function listSessions(): Promise<SessionSummary[]> {
  if (!isTauriRuntime()) return [];
  return invoke<SessionSummary[]>("list_sessions");
}

export async function updateSectorGates(sessionId: string, s1DistM: number, s2DistM: number): Promise<SessionSummary> {
  if (!isTauriRuntime()) return browserFallback.updateSectorGates(sessionId, s1DistM, s2DistM);
  return invoke<SessionSummary>("update_sector_gates", { sessionId, s1DistM, s2DistM });
}

export async function remapChannel(sessionId: string, sourceChannelId: string, targetCanonicalId: string): Promise<SessionSummary> {
  if (!isTauriRuntime()) return browserFallback.remapChannel(sessionId, sourceChannelId, targetCanonicalId);
  return invoke<SessionSummary>("remap_channel", { sessionId, sourceChannelId, targetCanonicalId });
}

export async function createMathChannel(sessionId: string, spec: MathChannelSpec): Promise<SessionSummary> {
  if (!isTauriRuntime()) return browserFallback.createMathChannel(sessionId, spec);
  return invoke<SessionSummary>("create_math_channel", { sessionId, spec });
}

export async function listMathChannels(sessionId: string): Promise<MathChannelSpec[]> {
  if (!isTauriRuntime()) return [];
  return invoke<MathChannelSpec[]>("list_math_channels", { sessionId });
}

export async function fetchFftSpectrum(sessionId: string, lapNumber: number, channelId: string): Promise<FftSpectrumData> {
  if (!isTauriRuntime()) return browserFallback.getFft(sessionId, lapNumber, channelId);
  return invoke<FftSpectrumData>("get_fft_spectrum", { sessionId, lapNumber, channelId });
}

export async function fetchSoftEvents(sessionId: string, lapNumber: number, extraRule?: SoftEventRule | null): Promise<SoftEventHit[]> {
  if (!isTauriRuntime()) return browserFallback.getSoftEvents(sessionId, lapNumber);
  return invoke<SoftEventHit[]>("detect_session_soft_events", { sessionId, lapNumber, extraRule: extraRule ?? null });
}

export async function runOfflineCopilot(sessionId: string, lapNumber: number, prompt: string): Promise<[CopilotResponse, SessionSummary | null]> {
  if (!isTauriRuntime()) return browserFallback.runOfflineCopilot(sessionId, lapNumber, prompt);
  return invoke<[CopilotResponse, SessionSummary | null]>("run_offline_copilot", { sessionId, lapNumber, prompt });
}

export async function getLlamaStatus(): Promise<LlamaStatus> {
  if (!isTauriRuntime()) return browserFallback.getLlamaStatus();
  return invoke<LlamaStatus>("get_llama_status");
}

export async function fetchLapSeriesBinary(params: {
  sessionId: string;
  lapNumber: number;
  channelIds: string[];
  axis: XAxisMode;
  minX?: number;
  maxX?: number;
  maxPoints?: number;
}): Promise<BinarySeriesPayload> {
  if (!isTauriRuntime()) {
    return browserFallback.getLapSeriesBinary(params.sessionId, params.lapNumber, params.channelIds, params.axis, params.minX, params.maxX);
  }
  const raw = await invoke<ArrayBuffer>("get_lap_series_binary", {
    sessionId: params.sessionId,
    lapNumber: params.lapNumber,
    channelIds: params.channelIds,
    axis: params.axis,
    minX: params.minX ?? null,
    maxX: params.maxX ?? null,
    maxPoints: params.maxPoints ?? 1800,
  });
  return decodeBinarySeries(raw);
}

export async function fetchDeltaBinary(params: { sessionId: string; refLap: number; compLap: number; maxPoints?: number }): Promise<BinarySeriesPayload> {
  if (!isTauriRuntime()) return browserFallback.getDeltaBinary(params.sessionId, params.refLap, params.compLap, params.maxPoints);
  const raw = await invoke<ArrayBuffer>("get_delta_binary", {
    sessionId: params.sessionId,
    refLap: params.refLap,
    compLap: params.compLap,
    maxPoints: params.maxPoints ?? 1800,
  });
  return decodeBinarySeries(raw);
}

export async function fetchTrackMap(sessionId: string, lapNumber: number): Promise<TrackMapData> {
  if (!isTauriRuntime()) return browserFallback.getTrackMap(sessionId, lapNumber);
  return invoke<TrackMapData>("get_track_map", { sessionId, lapNumber });
}

export async function fetchCornerDetective(sessionId: string, refLap: number, compLap: number): Promise<CornerDeltaReport[]> {
  if (!isTauriRuntime()) return browserFallback.getCornerDetective(sessionId, refLap, compLap);
  return invoke<CornerDeltaReport[]>("get_corner_detective", { sessionId, refLap, compLap });
}

export async function fetchSplitReport(sessionId: string): Promise<SplitReportData> {
  if (!isTauriRuntime()) return browserFallback.getSplitReport(sessionId);
  return invoke<SplitReportData>("get_split_report", { sessionId });
}

export async function fetchChannelsReport(sessionId: string): Promise<ChannelsReportData> {
  if (!isTauriRuntime()) return browserFallback.getChannelsReport(sessionId);
  return invoke<ChannelsReportData>("get_channels_report", { sessionId });
}

export async function fetchDamperHistogram(sessionId: string, lapNumber: number): Promise<DamperChannelHist[]> {
  if (!isTauriRuntime()) return browserFallback.getDamperHistogram(sessionId, lapNumber);
  return invoke<DamperChannelHist[]>("get_damper_histogram", { sessionId, lapNumber });
}

export async function fetchGGDiagram(sessionId: string, refLap: number, compLap: number | null): Promise<GGDiagramData> {
  if (!isTauriRuntime()) return browserFallback.getGGDiagram(sessionId, refLap, compLap);
  return invoke<GGDiagramData>("get_gg_diagram", { sessionId, refLap, compLap });
}
