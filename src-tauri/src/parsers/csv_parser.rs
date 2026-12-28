use crate::schema::canonical::{
    ChannelData, ChannelMeta, LapData, LapSummary, LapType, SessionData, SessionSummary,
    VehicleProfile, map_channel_alias,
};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum CsvImportError {
    #[error("Failed to read telemetry file: {0}")]
    Io(#[from] std::io::Error),
    #[error("CSV parse error: {0}")]
    Csv(#[from] csv::Error),
    #[error("Telemetry file is empty or missing headers")]
    EmptyFile,
    #[error("No numeric telemetry channels found in CSV")]
    NoNumericChannels,
}

fn detect_delimiter(header_line: &str) -> u8 {
    let comma = header_line.matches(',').count();
    let semi = header_line.matches(';').count();
    let tab = header_line.matches('\t').count();
    if tab >= comma && tab >= semi && tab > 0 {
        b'\t'
    } else if semi > comma {
        b';'
    } else {
        b','
    }
}

fn normalize_col_id(raw: &str) -> String {
    let norm: String = raw
        .trim()
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    format!("custom.{}", norm.trim_matches('_'))
}

fn is_time_col(name: &str) -> bool {
    let n = name.trim().to_ascii_lowercase();
    matches!(n.as_str(), "time" | "time_s" | "t" | "timestamp" | "elapsed" | "sessiontime")
}

fn is_distance_col(name: &str) -> bool {
    let n = name.trim().to_ascii_lowercase();
    matches!(n.as_str(), "distance" | "distance_m" | "dist" | "lapdist" | "lapdistance")
}

fn is_lap_col(name: &str) -> bool {
    let n = name.trim().to_ascii_lowercase();
    matches!(n.as_str(), "lap" | "lapnumber" | "lap_no" | "lapnum")
}

/// Parse a generic motorsport CSV/TSV export into canonical Driver Studio telemetry structures.
pub fn parse_csv_file(path: &Path) -> Result<SessionData, CsvImportError> {
    let content = fs::read_to_string(path)?;
    parse_csv_str(
        &content,
        path.file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Imported CSV Session"),
    )
}

pub fn parse_csv_str(content: &str, session_name: &str) -> Result<SessionData, CsvImportError> {
    let first_line = content.lines().find(|l| !l.trim().is_empty()).ok_or(CsvImportError::EmptyFile)?;
    let delim = detect_delimiter(first_line);

    let mut rdr = csv::ReaderBuilder::new()
        .delimiter(delim)
        .flexible(true)
        .from_reader(content.as_bytes());

    let headers: Vec<String> = rdr.headers()?.iter().map(|h| h.trim().to_string()).collect();
    if headers.is_empty() {
        return Err(CsvImportError::EmptyFile);
    }

    let time_idx = headers.iter().position(|h| is_time_col(h));
    let dist_idx = headers.iter().position(|h| is_distance_col(h));
    let lap_idx = headers.iter().position(|h| is_lap_col(h));

    // Map remaining columns to canonical or custom channel IDs
    struct ColBinding {
        idx: usize,
        id: String,
        name: String,
        unit: String,
        category: String,
    }

    let mut bindings = Vec::new();
    for (idx, h) in headers.iter().enumerate() {
        if Some(idx) == time_idx || Some(idx) == dist_idx || Some(idx) == lap_idx {
            continue;
        }
        if let Some(spec) = map_channel_alias(h) {
            bindings.push(ColBinding {
                idx,
                id: spec.id.to_string(),
                name: spec.display_name.to_string(),
                unit: spec.unit.to_string(),
                category: spec.category.to_string(),
            });
        } else {
            bindings.push(ColBinding {
                idx,
                id: normalize_col_id(h),
                name: h.clone(),
                unit: "-".to_string(),
                category: "Imported".to_string(),
            });
        }
    }

    if bindings.is_empty() {
        return Err(CsvImportError::NoNumericChannels);
    }

    // Group rows by lap number
    struct LapBuffer {
        time_s: Vec<f64>,
        dist_m: Vec<f64>,
        cols: Vec<Vec<f64>>,
    }

    let mut lap_order: Vec<u32> = Vec::new();
    let mut lap_buffers: HashMap<u32, LapBuffer> = HashMap::new();
    let mut row_counter = 0usize;

    for record in rdr.records() {
        let rec = match record {
            Ok(r) => r,
            Err(_) => continue,
        };
        let lap_num = lap_idx
            .and_then(|i| rec.get(i))
            .and_then(|s| s.trim().parse::<f64>().ok())
            .map(|v| v.max(1.0) as u32)
            .unwrap_or(1);

        let raw_t = time_idx
            .and_then(|i| rec.get(i))
            .and_then(|s| s.trim().parse::<f64>().ok())
            .unwrap_or(row_counter as f64 * 0.02);

        let raw_d = dist_idx
            .and_then(|i| rec.get(i))
            .and_then(|s| s.trim().parse::<f64>().ok())
            .unwrap_or(f64::NAN);

        let entry = lap_buffers.entry(lap_num).or_insert_with(|| {
            lap_order.push(lap_num);
            LapBuffer {
                time_s: Vec::new(),
                dist_m: Vec::new(),
                cols: vec![Vec::new(); bindings.len()],
            }
        });

        entry.time_s.push(raw_t);
        entry.dist_m.push(raw_d);
        for (b_idx, binding) in bindings.iter().enumerate() {
            let val = rec
                .get(binding.idx)
                .and_then(|s| s.trim().parse::<f64>().ok())
                .unwrap_or(0.0);
            entry.cols[b_idx].push(val);
        }
        row_counter += 1;
    }

    if lap_buffers.is_empty() {
        return Err(CsvImportError::EmptyFile);
    }

    let speed_binding_pos = bindings.iter().position(|b| b.id == "vehicle.speed");
    let total_laps = lap_order.len();
    let mut laps = Vec::with_capacity(total_laps);

    for (pos, &lap_num) in lap_order.iter().enumerate() {
        let buf = lap_buffers.remove(&lap_num).unwrap();
        let n = buf.time_s.len();
        if n < 2 {
            continue;
        }
        let t0 = buf.time_s[0];
        let rel_time: Vec<f64> = buf.time_s.iter().map(|&t| (t - t0).max(0.0)).collect();

        // Build monotonic distance_m: use column if valid, else integrate vehicle.speed
        let has_valid_dist = buf.dist_m.iter().all(|d| d.is_finite());
        let rel_dist: Vec<f64> = if has_valid_dist {
            let d0 = buf.dist_m[0];
            buf.dist_m.iter().map(|&d| (d - d0).max(0.0)).collect()
        } else if let Some(sp_i) = speed_binding_pos {
            let mut dist = Vec::with_capacity(n);
            dist.push(0.0);
            for i in 1..n {
                let dt = (rel_time[i] - rel_time[i - 1]).max(0.0);
                let v_ms = (buf.cols[sp_i][i] + buf.cols[sp_i][i - 1]) * 0.5 / 3.6;
                dist.push(dist[i - 1] + v_ms.max(0.0) * dt);
            }
            dist
        } else {
            (0..n).map(|i| i as f64 * 5.0).collect()
        };

        let lap_time_s = *rel_time.last().unwrap_or(&0.0);
        let length_m = *rel_dist.last().unwrap_or(&0.0);
        let max_speed_kmh = speed_binding_pos
            .map(|i| buf.cols[i].iter().copied().fold(0.0_f64, f64::max))
            .unwrap_or(0.0);

        let lap_type = if total_laps >= 3 && pos == 0 {
            LapType::OutLap
        } else if total_laps >= 3 && pos + 1 == total_laps {
            LapType::InLap
        } else {
            LapType::FlyingLap
        };

        let mut ch_map = HashMap::new();
        for (b_idx, binding) in bindings.iter().enumerate() {
            ch_map.insert(
                binding.id.clone(),
                ChannelData {
                    time_s: rel_time.clone(),
                    distance_m: rel_dist.clone(),
                    values: buf.cols[b_idx].clone(),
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
            channels: ch_map,
        });
    }

    let best_lap_number = laps
        .iter()
        .filter(|l| l.summary.lap_type == LapType::FlyingLap)
        .min_by(|a, b| a.summary.lap_time_s.total_cmp(&b.summary.lap_time_s))
        .or_else(|| laps.first())
        .map(|l| l.summary.lap_number);

    let has_bike_channels = bindings.iter().any(|b| b.id.starts_with("bike."));
    let vehicle_profile = if has_bike_channels {
        VehicleProfile::MotoGP
    } else {
        VehicleProfile::Custom
    };

    let sample_rate_hz = laps
        .first()
        .and_then(|l| l.channels.values().next())
        .and_then(|c| {
            if c.time_s.len() >= 2 && *c.time_s.last().unwrap() > 0.0 {
                Some(((c.time_s.len() - 1) as f64 / *c.time_s.last().unwrap()).round())
            } else {
                None
            }
        })
        .unwrap_or(50.0);

    let channels: Vec<ChannelMeta> = bindings
        .iter()
        .map(|b| {
            let mut min_v = f64::INFINITY;
            let mut max_v = f64::NEG_INFINITY;
            for lap in &laps {
                if let Some(ch) = lap.channels.get(&b.id) {
                    for &v in &ch.values {
                        if v < min_v { min_v = v; }
                        if v > max_v { max_v = v; }
                    }
                }
            }
            ChannelMeta {
                id: b.id.clone(),
                name: b.name.clone(),
                unit: b.unit.clone(),
                sample_rate_hz,
                category: b.category.clone(),
                min_val: if min_v.is_finite() { min_v } else { 0.0 },
                max_val: if max_v.is_finite() { max_v } else { 0.0 },
            }
        })
        .collect();

    let lap_summaries: Vec<LapSummary> = laps.iter().map(|l| l.summary.clone()).collect();

    Ok(SessionData {
        summary: SessionSummary {
            id: format!("csv-{}", session_name.to_ascii_lowercase().replace(' ', "-")),
            name: session_name.to_string(),
            track_name: "Imported Circuit".to_string(),
            vehicle_profile,
            source_format: "Universal CSV".to_string(),
            laps: lap_summaries,
            channels,
            best_lap_number,
        },
        laps,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_semicolon_csv_with_aliases_and_lap_split() {
        let csv_data = "\
Lap;Time;Corr Speed;Throttle Pos;pBrakeF
1;0.0;100.0;80;0
1;0.5;118.0;100;0
1;1.0;90.0;0;60
2;1.5;120.0;90;0
2;2.0;140.0;100;0
2;2.5;110.0;10;45
";
        let session = parse_csv_str(csv_data, "Test Session").unwrap();
        assert_eq!(session.laps.len(), 2);
        assert!(session.laps[0].channels.contains_key("vehicle.speed"));
        assert!(session.laps[0].channels.contains_key("driver.throttle"));
        assert!(session.laps[0].channels.contains_key("driver.brake_pressure_front"));
        assert!(session.laps[1].summary.length_m > 10.0);
    }
}
