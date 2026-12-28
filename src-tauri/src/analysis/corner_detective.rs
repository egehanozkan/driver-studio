use crate::math::resampler::resample_on_grid;
use crate::schema::canonical::LapData;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CornerDeltaReport {
    pub corner_name: String,
    pub start_dist_m: f64,
    pub end_dist_m: f64,
    pub apex_dist_m: f64,
    pub ref_min_speed_kmh: f64,
    pub comp_min_speed_kmh: f64,
    pub min_speed_delta_kmh: f64,
    pub brake_point_delta_m: f64,
    pub time_loss_s: f64,
    pub insight: String,
}

struct CornerZone {
    name: &'static str,
    start_m: f64,
    end_m: f64,
}

fn imola_zones() -> Vec<CornerZone> {
    vec![
        CornerZone { name: "T2–T4 Tamburello", start_m: 430.0, end_m: 930.0 },
        CornerZone { name: "T5–T6 Villeneuve", start_m: 1180.0, end_m: 1520.0 },
        CornerZone { name: "T7 Tosa Hairpin", start_m: 1530.0, end_m: 1880.0 },
        CornerZone { name: "T9 Piratella", start_m: 2100.0, end_m: 2420.0 },
        CornerZone { name: "T11–T13 Acque Minerali", start_m: 2560.0, end_m: 3080.0 },
        CornerZone { name: "T14–T15 Variante Alta", start_m: 3320.0, end_m: 3740.0 },
        CornerZone { name: "T17–T18 Rivazza", start_m: 4050.0, end_m: 4580.0 },
    ]
}

fn monza_zones() -> Vec<CornerZone> {
    vec![
        CornerZone { name: "T1–T2 Variante del Rettifilo", start_m: 980.0, end_m: 1320.0 },
        CornerZone { name: "T3 Curva Grande", start_m: 1450.0, end_m: 2050.0 },
        CornerZone { name: "T4–T5 Variante della Roggia", start_m: 2150.0, end_m: 2480.0 },
        CornerZone { name: "T6–T7 Lesmo 1 & 2", start_m: 2700.0, end_m: 3450.0 },
        CornerZone { name: "T8–T10 Variante Ascari", start_m: 4100.0, end_m: 4650.0 },
        CornerZone { name: "T11 Curva Parabolica", start_m: 5050.0, end_m: 5560.0 },
    ]
}

fn spa_zones() -> Vec<CornerZone> {
    vec![
        CornerZone { name: "T1 La Source", start_m: 220.0, end_m: 540.0 },
        CornerZone { name: "T2–T4 Eau Rouge / Raidillon", start_m: 820.0, end_m: 1280.0 },
        CornerZone { name: "T5–T7 Les Combes", start_m: 2350.0, end_m: 2780.0 },
        CornerZone { name: "T10–T11 Pouhon", start_m: 3950.0, end_m: 4460.0 },
        CornerZone { name: "T14–T15 Stavelot", start_m: 5150.0, end_m: 5580.0 },
        CornerZone { name: "T18–T19 Bus Stop Chicane", start_m: 6550.0, end_m: 6900.0 },
    ]
}

fn istanbul_zones() -> Vec<CornerZone> {
    vec![
        CornerZone { name: "T1–T2 First Corner", start_m: 290.0, end_m: 620.0 },
        CornerZone { name: "T3–T6 Technical S", start_m: 820.0, end_m: 1460.0 },
        CornerZone { name: "T7 Hairpin", start_m: 1620.0, end_m: 1960.0 },
        CornerZone { name: "T8 Diabolica (4-Apex)", start_m: 2100.0, end_m: 3020.0 },
        CornerZone { name: "T9–T10 Chicane", start_m: 3200.0, end_m: 3560.0 },
        CornerZone { name: "T12–T14 Stadium Complex", start_m: 4440.0, end_m: 5050.0 },
    ]
}

fn monaco_zones() -> Vec<CornerZone> {
    vec![
        CornerZone { name: "T1 Sainte Devote", start_m: 140.0, end_m: 380.0 },
        CornerZone { name: "T3–T4 Massenet / Casino", start_m: 720.0, end_m: 980.0 },
        CornerZone { name: "T6 Fairmont Hairpin", start_m: 1080.0, end_m: 1320.0 },
        CornerZone { name: "T8 Portier", start_m: 1360.0, end_m: 1600.0 },
        CornerZone { name: "T10–T11 Nouvelle Chicane", start_m: 1980.0, end_m: 2220.0 },
        CornerZone { name: "T12–T16 Tabac / Swimming Pool", start_m: 2280.0, end_m: 2820.0 },
        CornerZone { name: "T18–T19 La Rascasse / Noghes", start_m: 2880.0, end_m: 3240.0 },
    ]
}

fn detect_braking_onset(lap: &LapData, start_m: f64, end_m: f64) -> Option<f64> {
    let brk = lap.channels.get("driver.brake_pressure_front")?;
    for i in 0..brk.distance_m.len() {
        let d = brk.distance_m[i];
        if d >= start_m && d <= end_m && brk.values[i] > 15.0 {
            return Some(d);
        }
    }
    None
}

/// Analyze corner-by-corner time loss, apex speed delta, and braking point delta.
pub fn analyze_corners(
    track_name: &str,
    ref_lap: &LapData,
    comp_lap: &LapData,
) -> Vec<CornerDeltaReport> {
    let ref_spd = match ref_lap.channels.get("vehicle.speed") {
        Some(c) if !c.distance_m.is_empty() => c,
        _ => return Vec::new(),
    };
    let comp_spd = match comp_lap.channels.get("vehicle.speed") {
        Some(c) if !c.distance_m.is_empty() => c,
        _ => return Vec::new(),
    };

    let lower_track = track_name.to_ascii_lowercase();
    let zones: Vec<(String, f64, f64)> = if lower_track.contains("imola") {
        imola_zones()
            .into_iter()
            .map(|z| (z.name.to_string(), z.start_m, z.end_m))
            .collect()
    } else if lower_track.contains("monza") {
        monza_zones()
            .into_iter()
            .map(|z| (z.name.to_string(), z.start_m, z.end_m))
            .collect()
    } else if lower_track.contains("spa") {
        spa_zones()
            .into_iter()
            .map(|z| (z.name.to_string(), z.start_m, z.end_m))
            .collect()
    } else if lower_track.contains("istanbul") {
        istanbul_zones()
            .into_iter()
            .map(|z| (z.name.to_string(), z.start_m, z.end_m))
            .collect()
    } else if lower_track.contains("monaco") {
        monaco_zones()
            .into_iter()
            .map(|z| (z.name.to_string(), z.start_m, z.end_m))
            .collect()
    } else if let Some(lat_g) = ref_lap.channels.get("imu.lat_g") {
        // Generic lateral-G corner segmentation for any imported circuit
        let mut auto = Vec::new();
        let mut in_corner = false;
        let mut s_m = 0.0;
        let mut idx = 1usize;
        for i in 0..lat_g.values.len() {
            let active = lat_g.values[i].abs() > 0.65;
            if active && !in_corner {
                in_corner = true;
                s_m = (lat_g.distance_m[i] - 50.0).max(0.0);
            } else if !active && in_corner {
                let e_m = lat_g.distance_m[i];
                if e_m - s_m >= 90.0 {
                    auto.push((format!("Turn {}", idx), s_m, e_m));
                    idx += 1;
                }
                in_corner = false;
            }
        }
        auto
    } else {
        // Fallback: split lap into 6 equal segments
        let len = ref_lap.summary.length_m.max(600.0);
        (0..6)
            .map(|i| {
                let s = len * (i as f64) / 6.0;
                let e = len * ((i + 1) as f64) / 6.0;
                (format!("Segment {}", i + 1), s, e)
            })
            .collect()
    };

    let mut reports = Vec::with_capacity(zones.len());
    for (name, start_m, end_m) in zones {
        let mut ref_min = f64::INFINITY;
        let mut apex_d = start_m;
        for i in 0..ref_spd.distance_m.len() {
            let d = ref_spd.distance_m[i];
            if d >= start_m && d <= end_m && ref_spd.values[i] < ref_min {
                ref_min = ref_spd.values[i];
                apex_d = d;
            }
        }
        let mut comp_min = f64::INFINITY;
        for i in 0..comp_spd.distance_m.len() {
            let d = comp_spd.distance_m[i];
            if d >= start_m && d <= end_m && comp_spd.values[i] < comp_min {
                comp_min = comp_spd.values[i];
            }
        }
        if !ref_min.is_finite() || !comp_min.is_finite() {
            continue;
        }

        let r_t0 = resample_on_grid(&ref_spd.distance_m, &ref_spd.time_s, &[start_m])[0];
        let r_t1 = resample_on_grid(&ref_spd.distance_m, &ref_spd.time_s, &[end_m])[0];
        let c_t0 = resample_on_grid(&comp_spd.distance_m, &comp_spd.time_s, &[start_m])[0];
        let c_t1 = resample_on_grid(&comp_spd.distance_m, &comp_spd.time_s, &[end_m])[0];
        let time_loss_s = (c_t1 - c_t0) - (r_t1 - r_t0);

        let r_brk = detect_braking_onset(ref_lap, start_m, end_m).unwrap_or(start_m);
        let c_brk = detect_braking_onset(comp_lap, start_m, end_m).unwrap_or(start_m);
        let brake_point_delta_m = c_brk - r_brk; // negative = braked earlier

        let min_speed_delta = comp_min - ref_min;
        let insight = if time_loss_s <= -0.02 {
            format!("Faster by {:.3} s ({:+.1} km/h apex)", time_loss_s.abs(), min_speed_delta)
        } else if brake_point_delta_m < -8.0 {
            format!("Braked {:.0} m earlier — carry more entry speed", brake_point_delta_m.abs())
        } else if min_speed_delta < -2.0 {
            format!("Overslowed apex by {:.1} km/h", min_speed_delta.abs())
        } else if time_loss_s > 0.02 {
            "Slower exit traction / throttle pickup".to_string()
        } else {
            "Matched reference pace".to_string()
        };

        reports.push(CornerDeltaReport {
            corner_name: name,
            start_dist_m: start_m,
            end_dist_m: end_m,
            apex_dist_m: apex_d,
            ref_min_speed_kmh: ref_min,
            comp_min_speed_kmh: comp_min,
            min_speed_delta_kmh: min_speed_delta,
            brake_point_delta_m,
            time_loss_s,
            insight,
        });
    }

    reports
}
