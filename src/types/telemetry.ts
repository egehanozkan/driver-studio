export type ThemeMode = "pitwall-dark" | "sunlight-light";
export type WorkbenchId = "analyze" | "reports" | "tracks" | "can";
export type XAxisMode = "distance" | "time";
export type WorksheetId = "driver-inputs" | "chassis-susp" | "vehicle-dynamics" | "tyres-aero" | "fft-events" | string;

export interface CustomWorksheet {
  id: string;
  name: string;
  channelIds: string[];
}
export type VehicleProfile = "GT3" | "Formula" | "MotoGP" | "Custom";
export type LapType = "OutLap" | "FlyingLap" | "InLap";

export interface ChannelMeta {
  id: string;
  name: string;
  unit: string;
  sample_rate_hz: number;
  category: string;
  min_val: number;
  max_val: number;
}

export interface LapSummary {
  lap_number: number;
  lap_type: LapType;
  lap_time_s: number;
  sector_times_s: [number, number, number];
  length_m: number;
  max_speed_kmh: number;
  is_valid: boolean;
}

export interface SessionSummary {
  id: string;
  name: string;
  track_name: string;
  vehicle_profile: VehicleProfile;
  source_format: string;
  laps: LapSummary[];
  channels: ChannelMeta[];
  best_lap_number: number | null;
}

export interface TrackMapData {
  track_name: string;
  lap_number: number;
  distance_m: number[];
  lat: number[];
  lon: number[];
  speed_kmh: number[];
  sector_splits_m: [number, number];
}

export interface BinarySeriesPayload {
  x: Float64Array;
  series: Float64Array[];
}

export interface ChartPanelSpec {
  id: string;
  title: string;
  kind: "delta" | "overlay";
  channelIds: string[];
  unit: string;
  height: number;
}

export interface DetectedDriveSession {
  drive_letter: string;
  file_path: string;
  file_name: string;
  format: string;
  size_bytes: number;
}

export interface DbcSignal {
  name: string;
  start_bit: number;
  bit_length: number;
  byte_order: string;
  signed: boolean;
  scale: number;
  offset: number;
  min_val: number;
  max_val: number;
  unit: string;
  receiver: string;
}

export interface DbcMessage {
  id_dec: number;
  id_hex: string;
  name: string;
  dlc: number;
  sender: string;
  signals: DbcSignal[];
}

export interface DbcDatabase {
  name: string;
  source_path: string;
  messages: DbcMessage[];
}

export interface MathChannelSpec {
  id: string;
  name: string;
  unit: string;
  expression: string;
  description: string;
}

export interface FftSpectrumData {
  channel_id: string;
  sample_rate_hz: number;
  freq_hz: number[];
  magnitude: number[];
  dominant_hz: number;
}

export interface SoftEventRule {
  name: string;
  category: string;
  condition_expr: string;
  peak_channel: string;
  unit: string;
  min_duration_s: number;
}

export interface SoftEventHit {
  rule_name: string;
  category: string;
  start_distance_m: number;
  end_distance_m: number;
  start_time_s: number;
  duration_s: number;
  peak_value: number;
  unit: string;
}

export interface CopilotResponse {
  tier: string;
  intent: string;
  summary: string;
  formula: string | null;
  channel_name: string | null;
  unit: string | null;
  action_type: string;
  created_channel_id: string | null;
  target_worksheet: string | null;
  soft_events_count: number | null;
}

export interface LlamaStatus {
  available: boolean;
  model_name: string;
  model_path: string;
  note: string;
}

export interface CornerDeltaReport {
  corner_name: string;
  start_dist_m: number;
  end_dist_m: number;
  apex_dist_m: number;
  ref_min_speed_kmh: number;
  comp_min_speed_kmh: number;
  min_speed_delta_kmh: number;
  brake_point_delta_m: number;
  time_loss_s: number;
  insight: string;
}

export interface SplitReportData {
  laps: LapSummary[];
  best_s1: number;
  best_s2: number;
  best_s3: number;
  theoretical_best_s: number;
  actual_best_s: number;
  potential_gain_s: number;
}

export interface ChannelLapValue {
  lap_number: number;
  min_val: number;
  max_val: number;
  mean_val: number;
}

export interface ChannelReportRow {
  channel_id: string;
  channel_name: string;
  unit: string;
  laps: ChannelLapValue[];
}

export interface ChannelsReportData {
  lap_numbers: number[];
  rows: ChannelReportRow[];
}

export interface DamperChannelHist {
  channel_id: string;
  label: string;
  bin_centers: number[];
  bin_percents: number[];
  ls_bump_pct: number;
  hs_bump_pct: number;
  ls_rebound_pct: number;
  hs_rebound_pct: number;
}

export interface GGDiagramData {
  ref_lat_g: number[];
  ref_long_g: number[];
  comp_lat_g: number[];
  comp_long_g: number[];
  ref_peak_g: number;
  comp_peak_g: number;
}

export interface SetupSheet {
  id: string;
  sessionName: string;
  runLabel: string;
  timestamp: string;
  trackTempC: number;
  ambientTempC: number;
  fuelLoadKg: number;
  frontWingDeg: number;
  rearWingDeg: number;
  frontSpringNmm: number;
  rearSpringNmm: number;
  frontArb: string;
  rearArb: string;
  camberF: number;
  camberR: number;
  coldPressFl: number;
  coldPressFr: number;
  coldPressRl: number;
  coldPressRr: number;
  hotPressFl: number;
  hotPressFr: number;
  hotPressRl: number;
  hotPressRr: number;
  driverFeedback: string;
}

export interface TrailBrakingData {
  refAbsLatG: number[];
  refBrakeBar: number[];
  compAbsLatG: number[];
  compBrakeBar: number[];
  refPeakBrake: number;
  refOverlapPct: number;
  compOverlapPct: number;
}
