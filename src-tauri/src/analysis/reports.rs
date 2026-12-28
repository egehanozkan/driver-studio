use crate::schema::canonical::{LapData, LapSummary, LapType, SessionData};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SplitReportData {
    pub laps: Vec<LapSummary>,
    pub best_s1: f64,
    pub best_s2: f64,
    pub best_s3: f64,
    pub theoretical_best_s: f64,
    pub actual_best_s: f64,
    pub potential_gain_s: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelLapValue {
    pub lap_number: u32,
    pub min_val: f64,
    pub max_val: f64,
    pub mean_val: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelReportRow {
    pub channel_id: String,
    pub channel_name: String,
    pub unit: String,
    pub laps: Vec<ChannelLapValue>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelsReportData {
    pub lap_numbers: Vec<u32>,
    pub rows: Vec<ChannelReportRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DamperChannelHist {
    pub channel_id: String,
    pub label: String,
    pub bin_centers: Vec<f64>,
    pub bin_percents: Vec<f64>,
    pub ls_bump_pct: f64,
    pub hs_bump_pct: f64,
    pub ls_rebound_pct: f64,
    pub hs_rebound_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GGDiagramData {
    pub ref_lat_g: Vec<f64>,
    pub ref_long_g: Vec<f64>,
    pub comp_lat_g: Vec<f64>,
    pub comp_long_g: Vec<f64>,
    pub ref_peak_g: f64,
    pub comp_peak_g: f64,
}

/// AiM RS3-style Split Times Report & Theoretical Best Lap calculation.
pub fn build_split_report(session: &SessionData) -> SplitReportData {
    let flying: Vec<&LapSummary> = session
        .laps
        .iter()
        .map(|l| &l.summary)
        .filter(|s| s.lap_type == LapType::FlyingLap)
        .collect();
    let pool: Vec<&LapSummary> = if flying.is_empty() {
        session.laps.iter().map(|l| &l.summary).collect()
    } else {
        flying
    };

    let best_s1 = pool.iter().map(|l| l.sector_times_s[0]).fold(f64::INFINITY, f64::min);
    let best_s2 = pool.iter().map(|l| l.sector_times_s[1]).fold(f64::INFINITY, f64::min);
    let best_s3 = pool.iter().map(|l| l.sector_times_s[2]).fold(f64::INFINITY, f64::min);
    let actual_best_s = pool.iter().map(|l| l.lap_time_s).fold(f64::INFINITY, f64::min);
    let theoretical_best_s = if best_s1.is_finite() && best_s2.is_finite() && best_s3.is_finite() {
        best_s1 + best_s2 + best_s3
    } else {
        0.0
    };
    let actual = if actual_best_s.is_finite() { actual_best_s } else { 0.0 };

    SplitReportData {
        laps: session.laps.iter().map(|l| l.summary.clone()).collect(),
        best_s1: if best_s1.is_finite() { best_s1 } else { 0.0 },
        best_s2: if best_s2.is_finite() { best_s2 } else { 0.0 },
        best_s3: if best_s3.is_finite() { best_s3 } else { 0.0 },
        theoretical_best_s,
        actual_best_s: actual,
        potential_gain_s: (actual - theoretical_best_s).max(0.0),
    }
}

/// Lap × Channel KPI Matrix (Min / Max / Mean) for driver coaching and powertrain health.
pub fn build_channels_report(session: &SessionData) -> ChannelsReportData {
    let lap_numbers: Vec<u32> = session.laps.iter().map(|l| l.summary.lap_number).collect();
    let mut rows = Vec::new();

    for meta in &session.summary.channels {
        if meta.id.starts_with("gps.") {
            continue;
        }
        let mut per_lap = Vec::with_capacity(session.laps.len());
        for lap in &session.laps {
            if let Some(ch) = lap.channels.get(&meta.id) {
                let mut min_v = f64::INFINITY;
                let mut max_v = f64::NEG_INFINITY;
                let mut sum = 0.0;
                for &v in &ch.values {
                    if v < min_v { min_v = v; }
                    if v > max_v { max_v = v; }
                    sum += v;
                }
                let mean = if ch.values.is_empty() { 0.0 } else { sum / ch.values.len() as f64 };
                per_lap.push(ChannelLapValue {
                    lap_number: lap.summary.lap_number,
                    min_val: if min_v.is_finite() { min_v } else { 0.0 },
                    max_val: if max_v.is_finite() { max_v } else { 0.0 },
                    mean_val: mean,
                });
            }
        }
        rows.push(ChannelReportRow {
            channel_id: meta.id.clone(),
            channel_name: meta.name.clone(),
            unit: meta.unit.clone(),
            laps: per_lap,
        });
    }

    ChannelsReportData { lap_numbers, rows }
}

/// Compute MoTeC-style Damper Velocity Histogram (`-300..+300 mm/s`, low/high speed split at `50 mm/s`).
pub fn build_damper_histograms(lap: &LapData) -> Vec<DamperChannelHist> {
    let candidates: &[(&str, &str)] = &[
        ("susp.pos_fl", "Damper Velocity FL"),
        ("susp.pos_fr", "Damper Velocity FR"),
        ("susp.pos_rl", "Damper Velocity RL"),
        ("susp.pos_rr", "Damper Velocity RR"),
        ("bike.fork_travel", "Front Fork Velocity"),
        ("bike.shock_travel", "Rear Shock Velocity"),
    ];

    let bins = 24usize;
    let range_min = -300.0_f64;
    let range_max = 300.0_f64;
    let bin_w = (range_max - range_min) / bins as f64;
    let bin_centers: Vec<f64> = (0..bins).map(|b| range_min + (b as f64 + 0.5) * bin_w).collect();

    let mut out = Vec::new();
    for &(cid, label) in candidates {
        let ch = match lap.channels.get(cid) {
            Some(c) if c.values.len() >= 2 => c,
            _ => continue,
        };

        let mut counts = vec![0usize; bins];
        let mut ls_bump = 0usize;
        let mut hs_bump = 0usize;
        let mut ls_reb = 0usize;
        let mut hs_reb = 0usize;
        let mut total = 0usize;

        for i in 1..ch.values.len() {
            let dt = (ch.time_s[i] - ch.time_s[i - 1]).max(1e-5);
            let vel = (ch.values[i] - ch.values[i - 1]) / dt;
            if !vel.is_finite() {
                continue;
            }
            total += 1;
            if vel >= 0.0 {
                if vel <= 50.0 { ls_bump += 1; } else { hs_bump += 1; }
            } else if vel >= -50.0 {
                ls_reb += 1;
            } else {
                hs_reb += 1;
            }

            let b = (((vel.clamp(range_min, range_max - 1e-6) - range_min) / bin_w) as usize).min(bins - 1);
            counts[b] += 1;
        }

        let denom = total.max(1) as f64;
        out.push(DamperChannelHist {
            channel_id: cid.to_string(),
            label: label.to_string(),
            bin_centers: bin_centers.clone(),
            bin_percents: counts.into_iter().map(|c| (c as f64 / denom) * 100.0).collect(),
            ls_bump_pct: (ls_bump as f64 / denom) * 100.0,
            hs_bump_pct: (hs_bump as f64 / denom) * 100.0,
            ls_rebound_pct: (ls_reb as f64 / denom) * 100.0,
            hs_rebound_pct: (hs_reb as f64 / denom) * 100.0,
        });
    }

    out
}

/// Sampled G-G Friction Circle scatter plot payload for Reference & Comparison laps.
pub fn build_gg_diagram(ref_lap: &LapData, comp_lap: Option<&LapData>) -> GGDiagramData {
    let extract = |lap: &LapData| -> (Vec<f64>, Vec<f64>, f64) {
        let lat = match lap.channels.get("imu.lat_g") {
            Some(c) => c,
            None => return (Vec::new(), Vec::new(), 0.0),
        };
        let lng = match lap.channels.get("imu.long_g") {
            Some(c) => c,
            None => return (Vec::new(), Vec::new(), 0.0),
        };
        let n = lat.values.len().min(lng.values.len());
        let step = (n / 800).max(1);
        let mut x = Vec::new();
        let mut y = Vec::new();
        let mut peak = 0.0_f64;
        for i in (0..n).step_by(step) {
            let ax = lat.values[i];
            let ay = lng.values[i];
            let mag = ax.hypot(ay);
            if mag > peak { peak = mag; }
            x.push(ax);
            y.push(ay);
        }
        (x, y, peak)
    };

    let (ref_lat_g, ref_long_g, ref_peak_g) = extract(ref_lap);
    let (comp_lat_g, comp_long_g, comp_peak_g) = comp_lap.map(extract).unwrap_or_default();

    GGDiagramData {
        ref_lat_g,
        ref_long_g,
        comp_lat_g,
        comp_long_g,
        ref_peak_g,
        comp_peak_g,
    }
}
