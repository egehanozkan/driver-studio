use crate::schema::canonical::{
    ChannelData, ChannelMeta, LapData, LapSummary, LapType, SessionData, SessionSummary,
    VehicleProfile, map_channel_alias,
};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum MotecError {
    #[error("Failed to read MoTeC file: {0}")]
    Io(#[from] std::io::Error),
    #[error("Invalid or truncated MoTeC .ld binary file")]
    InvalidFormat,
    #[error("No valid telemetry channels found in MoTeC .ld file")]
    NoChannels,
}

fn read_u16_le(buf: &[u8], off: usize) -> Result<u16, MotecError> {
    let slice = buf.get(off..off + 2).ok_or(MotecError::InvalidFormat)?;
    Ok(u16::from_le_bytes([slice[0], slice[1]]))
}

fn read_u32_le(buf: &[u8], off: usize) -> Result<u32, MotecError> {
    let slice = buf.get(off..off + 4).ok_or(MotecError::InvalidFormat)?;
    Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_i16_le(buf: &[u8], off: usize) -> Result<i16, MotecError> {
    let slice = buf.get(off..off + 2).ok_or(MotecError::InvalidFormat)?;
    Ok(i16::from_le_bytes([slice[0], slice[1]]))
}

fn read_i32_le(buf: &[u8], off: usize) -> Result<i32, MotecError> {
    let slice = buf.get(off..off + 4).ok_or(MotecError::InvalidFormat)?;
    Ok(i32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_f32_le(buf: &[u8], off: usize) -> Result<f32, MotecError> {
    let slice = buf.get(off..off + 4).ok_or(MotecError::InvalidFormat)?;
    Ok(f32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_c_str(buf: &[u8], off: usize, max_len: usize) -> String {
    let slice = match buf.get(off..off.saturating_add(max_len).min(buf.len())) {
        Some(s) => s,
        None => return String::new(),
    };
    let end = slice.iter().position(|&b| b == 0).unwrap_or(slice.len());
    String::from_utf8_lossy(&slice[..end]).trim().to_string()
}

/// Parse beacon lap times (in seconds) from an optional sibling MoTeC `.ldx` XML file.
fn parse_ldx_beacons(ldx_path: &Path) -> Vec<f64> {
    let content = match fs::read_to_string(ldx_path) {
        Ok(c) => c,
        Err(_) => return Vec::new(),
    };
    let mut beacons = Vec::new();
    for marker in content.split("<Marker ") {
        if let Some(pos) = marker.find("Time=\"") {
            let rest = &marker[pos + 6..];
            if let Some(end) = rest.find('"') {
                if let Ok(us) = rest[..end].parse::<f64>() {
                    // MoTeC .ldx stores marker timestamps in microseconds
                    beacons.push(us / 1_000_000.0);
                }
            }
        }
    }
    beacons.sort_by(|a, b| a.total_cmp(b));
    beacons
}

struct RawMotecChannel {
    id: String,
    name: String,
    unit: String,
    category: String,
    sample_rate_hz: f64,
    values: Vec<f64>,
}

/// Parse a binary MoTeC `.ld` file (and optional sibling `.ldx` beacon file) into canonical Driver Studio data.
pub fn parse_motec_ld_file(path: &Path) -> Result<SessionData, MotecError> {
    let bytes = fs::read(path)?;
    if bytes.len() < 128 {
        return Err(MotecError::InvalidFormat);
    }

    let first_ch_ptr = read_u32_le(&bytes, 8)? as usize;
    let venue_name = read_c_str(&bytes, 158, 64);
    let track_name = if venue_name.is_empty() {
        "MoTeC Circuit".to_string()
    } else {
        venue_name
    };

    let mut raw_channels: Vec<RawMotecChannel> = Vec::new();
    let mut ptr = first_ch_ptr;
    let mut guard = 0usize;

    // Walk the linked list of MoTeC channel descriptors (max 512 channels safety bound)
    while ptr != 0 && ptr + 124 <= bytes.len() && guard < 512 {
        guard += 1;
        let _prev_ptr = read_u32_le(&bytes, ptr)?;
        let next_ptr = read_u32_le(&bytes, ptr + 4)? as usize;
        let data_ptr = read_u32_le(&bytes, ptr + 8)? as usize;
        let data_count = read_u32_le(&bytes, ptr + 12)? as usize;
        let data_type = read_u16_le(&bytes, ptr + 18)?;
        let data_size = read_u16_le(&bytes, ptr + 20)? as usize;
        let sample_rate = read_u16_le(&bytes, ptr + 22)? as f64;
        let offset = read_i16_le(&bytes, ptr + 24)? as f64;
        let mul = read_i16_le(&bytes, ptr + 26)? as f64;
        let scale = read_i16_le(&bytes, ptr + 28)? as f64;
        let dec_places = read_i16_le(&bytes, ptr + 30)?;
        let raw_name = read_c_str(&bytes, ptr + 32, 32);
        let raw_unit = read_c_str(&bytes, ptr + 72, 12);

        if data_ptr > 0 && data_count > 0 && sample_rate > 0.0 && !raw_name.is_empty() {
            let elem_bytes = if data_size > 0 { data_size } else { 2 };
            let total_bytes = data_count.saturating_mul(elem_bytes);
            if data_ptr.saturating_add(total_bytes) <= bytes.len() {
                let scale_div = if scale.abs() > 1e-9 { scale } else { 1.0 };
                let mul_val = if mul.abs() > 1e-9 { mul } else { 1.0 };
                let dec_factor = 10_f64.powi(-dec_places.clamp(-6, 6) as i32);

                let mut values = Vec::with_capacity(data_count);
                for i in 0..data_count {
                    let off = data_ptr + i * elem_bytes;
                    let raw = match (data_type, elem_bytes) {
                        (0x07, 4) | (_, 4) => read_f32_le(&bytes, off).unwrap_or(0.0) as f64,
                        (_, 2) => read_i16_le(&bytes, off).unwrap_or(0) as f64,
                        _ => read_i32_le(&bytes, off).unwrap_or(0) as f64,
                    };
                    let physical = ((raw / scale_div) * mul_val + offset) * dec_factor;
                    values.push(if physical.is_finite() { physical } else { 0.0 });
                }

                let mapped = map_channel_alias(&raw_name);
                let (id, name, unit, category) = if let Some(spec) = mapped {
                    (
                        spec.id.to_string(),
                        spec.display_name.to_string(),
                        spec.unit.to_string(),
                        spec.category.to_string(),
                    )
                } else {
                    let norm: String = raw_name
                        .to_ascii_lowercase()
                        .chars()
                        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
                        .collect();
                    (
                        format!("motec.{}", norm.trim_matches('_')),
                        raw_name,
                        if raw_unit.is_empty() { "-".to_string() } else { raw_unit },
                        "MoTeC".to_string(),
                    )
                };

                raw_channels.push(RawMotecChannel {
                    id,
                    name,
                    unit,
                    category,
                    sample_rate_hz: sample_rate,
                    values,
                });
            }
        }

        if next_ptr == ptr {
            break;
        }
        ptr = next_ptr;
    }

    if raw_channels.is_empty() {
        return Err(MotecError::NoChannels);
    }

    // Determine session duration from the longest channel
    let session_dur_s = raw_channels
        .iter()
        .map(|c| c.values.len() as f64 / c.sample_rate_hz.max(1.0))
        .fold(0.0_f64, f64::max);

    let ldx_path = path.with_extension("ldx");
    let mut beacons = parse_ldx_beacons(&ldx_path);
    if beacons.is_empty() || *beacons.last().unwrap_or(&0.0) <= 0.1 {
        beacons = vec![session_dur_s];
    }

    // Build lap time boundaries
    let mut boundaries: Vec<(f64, f64)> = Vec::new();
    let mut prev_t = 0.0;
    for &bt in &beacons {
        if bt > prev_t + 5.0 && bt <= session_dur_s + 1.0 {
            boundaries.push((prev_t, bt.min(session_dur_s)));
            prev_t = bt;
        }
    }
    if boundaries.is_empty() {
        boundaries.push((0.0, session_dur_s));
    }

    let speed_ch = raw_channels.iter().find(|c| c.id == "vehicle.speed");
    let total_laps = boundaries.len();
    let mut laps = Vec::with_capacity(total_laps);

    for (idx, &(t_start, t_end)) in boundaries.iter().enumerate() {
        let lap_num = (idx + 1) as u32;
        let lap_time_s = (t_end - t_start).max(0.1);
        let mut ch_map = HashMap::new();
        let mut max_speed = 0.0_f64;
        let mut est_length = 0.0_f64;

        // Estimate lap distance from speed if present
        if let Some(sp) = speed_ch {
            let i0 = (t_start * sp.sample_rate_hz) as usize;
            let i1 = ((t_end * sp.sample_rate_hz) as usize).min(sp.values.len());
            if i1 > i0 {
                let dt = 1.0 / sp.sample_rate_hz;
                for &v in &sp.values[i0..i1] {
                    if v > max_speed { max_speed = v; }
                    est_length += (v.max(0.0) / 3.6) * dt;
                }
            }
        }
        if est_length < 10.0 {
            est_length = lap_time_s * 42.0;
        }

        for ch in &raw_channels {
            let i0 = ((t_start * ch.sample_rate_hz) as usize).min(ch.values.len());
            let i1 = ((t_end * ch.sample_rate_hz) as usize).min(ch.values.len());
            if i1 <= i0 + 1 {
                continue;
            }
            let slice = ch.values[i0..i1].to_vec();
            let dt = 1.0 / ch.sample_rate_hz;
            let time_s: Vec<f64> = (0..slice.len()).map(|k| k as f64 * dt).collect();
            let distance_m: Vec<f64> = (0..slice.len())
                .map(|k| est_length * (k as f64 / (slice.len() - 1).max(1) as f64))
                .collect();

            ch_map.insert(
                ch.id.clone(),
                ChannelData {
                    time_s,
                    distance_m,
                    values: slice,
                },
            );
        }

        let lap_type = if total_laps >= 3 && idx == 0 {
            LapType::OutLap
        } else if total_laps >= 3 && idx + 1 == total_laps {
            LapType::InLap
        } else {
            LapType::FlyingLap
        };

        laps.push(LapData {
            summary: LapSummary {
                lap_number: lap_num,
                lap_type,
                lap_time_s,
                sector_times_s: [lap_time_s / 3.0, lap_time_s / 3.0, lap_time_s / 3.0],
                length_m: est_length,
                max_speed_kmh: max_speed,
                is_valid: lap_type == LapType::FlyingLap,
            },
            channels: ch_map,
        });
    }

    let channels: Vec<ChannelMeta> = raw_channels
        .iter()
        .map(|ch| {
            let mut min_v = f64::INFINITY;
            let mut max_v = f64::NEG_INFINITY;
            for &v in &ch.values {
                if v < min_v { min_v = v; }
                if v > max_v { max_v = v; }
            }
            ChannelMeta {
                id: ch.id.clone(),
                name: ch.name.clone(),
                unit: ch.unit.clone(),
                sample_rate_hz: ch.sample_rate_hz,
                category: ch.category.clone(),
                min_val: if min_v.is_finite() { min_v } else { 0.0 },
                max_val: if max_v.is_finite() { max_v } else { 0.0 },
            }
        })
        .collect();

    let best_lap_number = laps
        .iter()
        .filter(|l| l.summary.lap_type == LapType::FlyingLap)
        .min_by(|a, b| a.summary.lap_time_s.total_cmp(&b.summary.lap_time_s))
        .or_else(|| laps.first())
        .map(|l| l.summary.lap_number);

    let session_name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("MoTeC Session")
        .to_string();

    let lap_summaries: Vec<LapSummary> = laps.iter().map(|l| l.summary.clone()).collect();
    let has_bike = raw_channels.iter().any(|c| c.id.starts_with("bike."));

    Ok(SessionData {
        summary: SessionSummary {
            id: format!("motec-{}", session_name.to_ascii_lowercase().replace(' ', "-")),
            name: session_name,
            track_name,
            vehicle_profile: if has_bike { VehicleProfile::MotoGP } else { VehicleProfile::GT3 },
            source_format: "MoTeC .ld / .ldx".to_string(),
            laps: lap_summaries,
            channels,
            best_lap_number,
        },
        laps,
    })
}
