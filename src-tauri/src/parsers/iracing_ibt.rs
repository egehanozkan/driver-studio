use crate::schema::canonical::{
    ChannelData, ChannelMeta, LapData, LapSummary, LapType, SessionData, SessionSummary,
    VehicleProfile, map_channel_alias,
};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum IbtError {
    #[error("Failed to read iRacing .ibt file: {0}")]
    Io(#[from] std::io::Error),
    #[error("Invalid or truncated iRacing .ibt binary file")]
    InvalidFormat,
    #[error("No telemetry variables found in .ibt file")]
    NoVariables,
}

fn r_i32(b: &[u8], off: usize) -> Result<i32, IbtError> {
    let s = b.get(off..off + 4).ok_or(IbtError::InvalidFormat)?;
    Ok(i32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

fn r_f32(b: &[u8], off: usize) -> Result<f32, IbtError> {
    let s = b.get(off..off + 4).ok_or(IbtError::InvalidFormat)?;
    Ok(f32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

fn r_f64(b: &[u8], off: usize) -> Result<f64, IbtError> {
    let s = b.get(off..off + 8).ok_or(IbtError::InvalidFormat)?;
    Ok(f64::from_le_bytes([s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]]))
}

fn r_cstr(b: &[u8], off: usize, len: usize) -> String {
    let s = match b.get(off..off.saturating_add(len).min(b.len())) {
        Some(slice) => slice,
        None => return String::new(),
    };
    let end = s.iter().position(|&c| c == 0).unwrap_or(s.len());
    String::from_utf8_lossy(&s[..end]).trim().to_string()
}

struct IbtVar {
    var_type: i32,
    offset: usize,
    name: String,
    unit: String,
}

/// Parse an iRacing `.ibt` binary telemetry file into canonical Driver Studio structures.
/// Supports iRacing `irsdk_header` (112 bytes), `irsdk_diskSubHeader` (32 bytes at offset 112),
/// and 144-byte `irsdk_varHeader` entries.
pub fn parse_iracing_ibt_file(path: &Path) -> Result<SessionData, IbtError> {
    let bytes = fs::read(path)?;
    if bytes.len() < 144 {
        return Err(IbtError::InvalidFormat);
    }

    let tick_rate = r_i32(&bytes, 8)?.max(1) as f64;
    let num_vars = r_i32(&bytes, 24)?.max(0) as usize;
    let var_header_offset = r_i32(&bytes, 28)?.max(0) as usize;
    let buf_len = r_i32(&bytes, 36)?.max(0) as usize;
    let buf_offset = r_i32(&bytes, 52)?.max(0) as usize; // varBuf[0].bufOffset
    let record_count = r_i32(&bytes, 140)?.max(0) as usize; // diskSubHeader.sessionRecordCount

    if num_vars == 0 || buf_len == 0 || buf_offset >= bytes.len() {
        return Err(IbtError::NoVariables);
    }

    let mut vars = Vec::with_capacity(num_vars);
    for i in 0..num_vars {
        let base = var_header_offset + i * 144;
        if base + 144 > bytes.len() {
            break;
        }
        let var_type = r_i32(&bytes, base)?;
        let offset = r_i32(&bytes, base + 4)?.max(0) as usize;
        let name = r_cstr(&bytes, base + 16, 32);
        let unit = r_cstr(&bytes, base + 112, 32);
        if !name.is_empty() && offset < buf_len {
            vars.push(IbtVar { var_type, offset, name, unit });
        }
    }

    if vars.is_empty() {
        return Err(IbtError::NoVariables);
    }

    let max_records_in_file = (bytes.len() - buf_offset) / buf_len;
    let total_records = if record_count > 0 {
        record_count.min(max_records_in_file)
    } else {
        max_records_in_file
    };
    if total_records < 2 {
        return Err(IbtError::InvalidFormat);
    }

    let read_val = |rec_base: usize, v: &IbtVar| -> f64 {
        let pos = rec_base + v.offset;
        match v.var_type {
            2 => r_i32(&bytes, pos).unwrap_or(0) as f64, // int
            4 => r_f32(&bytes, pos).unwrap_or(0.0) as f64, // float
            5 => r_f64(&bytes, pos).unwrap_or(0.0), // double
            _ => bytes.get(pos).copied().unwrap_or(0) as f64,
        }
    };

    let lap_var = vars.iter().find(|v| v.name == "Lap");
    let dist_var = vars.iter().find(|v| v.name == "LapDist");

    // Select canonical-mapped vars plus up to 16 useful raw vars
    let mut selected: Vec<(&IbtVar, String, String, String, String, f64)> = Vec::new();
    for v in &vars {
        if matches!(v.name.as_str(), "Lap" | "LapDist" | "SessionTime") {
            continue;
        }
        if let Some(spec) = map_channel_alias(&v.name) {
            // Convert m/s speed to km/h when unit indicates m/s
            let factor = if spec.id == "vehicle.speed" && v.unit.contains("m/s") { 3.6 } else { 1.0 };
            selected.push((
                v,
                spec.id.to_string(),
                spec.display_name.to_string(),
                spec.unit.to_string(),
                spec.category.to_string(),
                factor,
            ));
        }
    }

    // Group frames by lap
    let mut lap_order: Vec<u32> = Vec::new();
    struct IbtLapBuf {
        time_s: Vec<f64>,
        dist_m: Vec<f64>,
        cols: Vec<Vec<f64>>,
    }
    let mut lap_bufs: HashMap<u32, IbtLapBuf> = HashMap::new();

    for r in 0..total_records {
        let rec_base = buf_offset + r * buf_len;
        let lap_num = lap_var
            .map(|lv| read_val(rec_base, lv).max(1.0) as u32)
            .unwrap_or(1);
        let t = r as f64 / tick_rate;
        let d = dist_var.map(|dv| read_val(rec_base, dv).max(0.0)).unwrap_or(f64::NAN);

        let entry = lap_bufs.entry(lap_num).or_insert_with(|| {
            lap_order.push(lap_num);
            IbtLapBuf {
                time_s: Vec::new(),
                dist_m: Vec::new(),
                cols: vec![Vec::new(); selected.len()],
            }
        });
        entry.time_s.push(t);
        entry.dist_m.push(d);
        for (idx, (var, _, _, _, _, factor)) in selected.iter().enumerate() {
            let val = read_val(rec_base, var) * factor;
            entry.cols[idx].push(if val.is_finite() { val } else { 0.0 });
        }
    }

    let total_laps = lap_order.len();
    let mut laps = Vec::with_capacity(total_laps);
    for (pos, &lap_num) in lap_order.iter().enumerate() {
        let buf = lap_bufs.remove(&lap_num).unwrap();
        if buf.time_s.len() < 2 {
            continue;
        }
        let t0 = buf.time_s[0];
        let rel_t: Vec<f64> = buf.time_s.iter().map(|&t| (t - t0).max(0.0)).collect();
        let has_dist = buf.dist_m.iter().all(|d| d.is_finite());
        let rel_d: Vec<f64> = if has_dist {
            let d0 = buf.dist_m[0];
            buf.dist_m.iter().map(|&d| (d - d0).max(0.0)).collect()
        } else {
            (0..rel_t.len()).map(|i| i as f64 * (45.0 / tick_rate)).collect()
        };

        let lap_time_s = *rel_t.last().unwrap_or(&0.0);
        let length_m = *rel_d.last().unwrap_or(&0.0);
        let max_speed_kmh = selected
            .iter()
            .position(|x| x.1 == "vehicle.speed")
            .map(|i| buf.cols[i].iter().copied().fold(0.0_f64, f64::max))
            .unwrap_or(0.0);

        let lap_type = if total_laps >= 3 && pos == 0 {
            LapType::OutLap
        } else if total_laps >= 3 && pos + 1 == total_laps {
            LapType::InLap
        } else {
            LapType::FlyingLap
        };

        let mut channels = HashMap::new();
        for (idx, (_, id, _, _, _, _)) in selected.iter().enumerate() {
            channels.insert(
                id.clone(),
                ChannelData {
                    time_s: rel_t.clone(),
                    distance_m: rel_d.clone(),
                    values: buf.cols[idx].clone(),
                },
            );
        }

        laps.push(LapData {
            summary: LapSummary {
                lap_number: lap_num,
                lap_type,
                lap_time_s,
                sector_times_s: [lap_time_s / 3.0, lap_time_s / 3.0, lap_time_s / 3.0],
                length_m,
                max_speed_kmh,
                is_valid: lap_type == LapType::FlyingLap,
            },
            channels,
        });
    }

    let channels: Vec<ChannelMeta> = selected
        .iter()
        .map(|(_, id, name, unit, cat, _)| ChannelMeta {
            id: id.clone(),
            name: name.clone(),
            unit: unit.clone(),
            sample_rate_hz: tick_rate,
            category: cat.clone(),
            min_val: 0.0,
            max_val: 0.0,
        })
        .collect();

    let best_lap_number = laps
        .iter()
        .filter(|l| l.summary.lap_type == LapType::FlyingLap)
        .min_by(|a, b| a.summary.lap_time_s.total_cmp(&b.summary.lap_time_s))
        .or_else(|| laps.first())
        .map(|l| l.summary.lap_number);

    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("iRacing Session")
        .to_string();
    let lap_summaries: Vec<LapSummary> = laps.iter().map(|l| l.summary.clone()).collect();

    Ok(SessionData {
        summary: SessionSummary {
            id: format!("ibt-{}", name.to_ascii_lowercase().replace(' ', "-")),
            name,
            track_name: "iRacing Circuit".to_string(),
            vehicle_profile: VehicleProfile::GT3,
            source_format: format!("iRacing .ibt ({} Hz)", tick_rate),
            laps: lap_summaries,
            channels,
            best_lap_number,
        },
        laps,
    })
}
