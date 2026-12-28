use crate::schema::canonical::{
    CANONICAL_SPECS, ChannelData, ChannelMeta, LapData, LapSummary, LapType, SessionData,
    SessionSummary, VehicleProfile,
};
use serde_json::Value;
use std::collections::HashMap;
use std::f64::consts::PI;

const IMOLA_GEOJSON: &str = include_str!("../../data/circuits/imola.geojson");
const MONZA_GEOJSON: &str = include_str!("../../data/circuits/monza.geojson");
const SPA_GEOJSON: &str = include_str!("../../data/circuits/spa.geojson");
const ISTANBUL_GEOJSON: &str = include_str!("../../data/circuits/istanbul.geojson");
const MONACO_GEOJSON: &str = include_str!("../../data/circuits/monaco.geojson");

const TRACK_GRID_N: usize = 900;
const G_ACCEL: f64 = 9.80665;

struct CircuitMeta {
    id_slug: &'static str,
    title: &'static str,
    track_name: &'static str,
    length_m: f64,
    s1_end_m: f64,
    s2_end_m: f64,
    v_max_f1_kmh: f64,
    v_max_gt3_kmh: f64,
    v_max_moto_kmh: f64,
    geojson: &'static str,
}

struct TrackGrid {
    lats: Vec<f64>,
    lons: Vec<f64>,
    curvature: Vec<f64>, // signed 1/m (+ right turn, - left turn)
}

fn resolve_circuit(track: &str) -> CircuitMeta {
    match track.trim().to_ascii_lowercase().as_str() {
        "monza" => CircuitMeta {
            id_slug: "monza",
            title: "Monza High-Speed Test",
            track_name: "Autodromo Nazionale Monza",
            length_m: 5793.0,
            s1_end_m: 1930.0,
            s2_end_m: 3860.0,
            v_max_f1_kmh: 350.0,
            v_max_gt3_kmh: 284.0,
            v_max_moto_kmh: 334.0,
            geojson: MONZA_GEOJSON,
        },
        "spa" | "spa-francorchamps" => CircuitMeta {
            id_slug: "spa",
            title: "Spa-Francorchamps Test",
            track_name: "Circuit de Spa-Francorchamps",
            length_m: 7004.0,
            s1_end_m: 2335.0,
            s2_end_m: 4920.0,
            v_max_f1_kmh: 340.0,
            v_max_gt3_kmh: 276.0,
            v_max_moto_kmh: 322.0,
            geojson: SPA_GEOJSON,
        },
        "istanbul" | "istanbulpark" | "istanbul-park" => CircuitMeta {
            id_slug: "istanbul",
            title: "Istanbul Park Test",
            track_name: "Intercity Istanbul Park",
            length_m: 5338.0,
            s1_end_m: 1780.0,
            s2_end_m: 3680.0,
            v_max_f1_kmh: 330.0,
            v_max_gt3_kmh: 268.0,
            v_max_moto_kmh: 316.0,
            geojson: ISTANBUL_GEOJSON,
        },
        "monaco" => CircuitMeta {
            id_slug: "monaco",
            title: "Monaco Street Circuit Test",
            track_name: "Circuit de Monaco",
            length_m: 3337.0,
            s1_end_m: 1020.0,
            s2_end_m: 2280.0,
            v_max_f1_kmh: 298.0,
            v_max_gt3_kmh: 242.0,
            v_max_moto_kmh: 276.0,
            geojson: MONACO_GEOJSON,
        },
        _ => CircuitMeta {
            id_slug: "imola",
            title: "Imola Official Test",
            track_name: "Autodromo Enzo e Dino Ferrari (Imola)",
            length_m: 4909.0,
            s1_end_m: 1610.0,
            s2_end_m: 3380.0,
            v_max_f1_kmh: 324.0,
            v_max_gt3_kmh: 266.0,
            v_max_moto_kmh: 312.0,
            geojson: IMOLA_GEOJSON,
        },
    }
}

fn parse_geojson_coords(geojson_str: &str) -> Vec<(f64, f64)> {
    let val: Value = serde_json::from_str(geojson_str).expect("valid embedded circuit GeoJSON");
    let coords = val["features"][0]["geometry"]["coordinates"]
        .as_array()
        .expect("LineString coordinates array");

    let mut out: Vec<(f64, f64)> = Vec::with_capacity(coords.len() + 1);
    for pt in coords {
        if let Some(arr) = pt.as_array() {
            if arr.len() >= 2 {
                if let (Some(lon), Some(lat)) = (arr[0].as_f64(), arr[1].as_f64()) {
                    // GeoJSON stores [lon, lat]; internal grid tracks (lat, lon)
                    out.push((lat, lon));
                }
            }
        }
    }
    if out.len() >= 2 {
        let first = out[0];
        let last = *out.last().unwrap();
        if (first.0 - last.0).abs() > 1e-7 || (first.1 - last.1).abs() > 1e-7 {
            out.push(first);
        }
    }
    out
}

/// Resample real OpenStreetMap GeoJSON coordinates uniformly by metric arc length
/// and compute smoothed signed track curvature along the closed circuit loop.
fn build_real_track_grid(circuit: &CircuitMeta) -> TrackGrid {
    let raw = parse_geojson_coords(circuit.geojson);
    let m = raw.len();
    let lat0 = raw[0].0;
    let lon0 = raw[0].1;
    let mid_lat = raw.iter().map(|p| p.0).sum::<f64>() / m as f64;
    let cos_lat = (mid_lat * PI / 180.0).cos();

    let mut xy_raw: Vec<(f64, f64)> = Vec::with_capacity(m);
    let mut cum_d = Vec::with_capacity(m);
    let mut acc = 0.0_f64;

    for i in 0..m {
        let x = (raw[i].1 - lon0) * cos_lat * 111_320.0;
        let y = (raw[i].0 - lat0) * 111_320.0;
        if i > 0 {
            let (px, py) = xy_raw[i - 1];
            acc += (x - px).hypot(y - py);
        }
        xy_raw.push((x, y));
        cum_d.push(acc);
    }

    let raw_total = acc.max(1.0);
    let n = TRACK_GRID_N;
    let mut lats = Vec::with_capacity(n);
    let mut lons = Vec::with_capacity(n);
    let mut xs = Vec::with_capacity(n);
    let mut ys = Vec::with_capacity(n);

    let mut seg = 0usize;
    for i in 0..n {
        let target = if i + 1 == n {
            raw_total
        } else {
            (i as f64 / (n - 1) as f64) * raw_total
        };
        while seg + 1 < m && cum_d[seg + 1] < target {
            seg += 1;
        }
        let next = (seg + 1).min(m - 1);
        let span = (cum_d[next] - cum_d[seg]).max(1e-9);
        let t = ((target - cum_d[seg]) / span).clamp(0.0, 1.0);
        lats.push(raw[seg].0 + t * (raw[next].0 - raw[seg].0));
        lons.push(raw[seg].1 + t * (raw[next].1 - raw[seg].1));
        xs.push(xy_raw[seg].0 + t * (xy_raw[next].0 - xy_raw[seg].0));
        ys.push(xy_raw[seg].1 + t * (xy_raw[next].1 - xy_raw[seg].1));
    }

    // Lock exact closure
    if let (Some(&lat_start), Some(&lon_start), Some(&x_start), Some(&y_start)) =
        (lats.first(), lons.first(), xs.first(), ys.first())
    {
        if let Some(v) = lats.last_mut() { *v = lat_start; }
        if let Some(v) = lons.last_mut() { *v = lon_start; }
        if let Some(v) = xs.last_mut() { *v = x_start; }
        if let Some(v) = ys.last_mut() { *v = y_start; }
    }

    // Compute signed curvature over a ~26 m chord window around the closed loop
    let loop_n = n - 1;
    let ds = circuit.length_m / loop_n as f64;
    let chord_steps = (26.0 / ds).round().clamp(3.0, 9.0) as usize;
    let mut kappa = vec![0.0_f64; n];

    for i in 0..loop_n {
        let i_prev = (i + loop_n - chord_steps) % loop_n;
        let i_next = (i + chord_steps) % loop_n;
        let ax = xs[i] - xs[i_prev];
        let ay = ys[i] - ys[i_prev];
        let bx = xs[i_next] - xs[i];
        let by = ys[i_next] - ys[i];
        let cx = xs[i_next] - xs[i_prev];
        let cy = ys[i_next] - ys[i_prev];
        let denom = (ax.hypot(ay) * bx.hypot(by) * cx.hypot(cy)).max(1.0);
        let cross = ax * by - ay * bx;
        // Negate cross so right turns produce positive kappa and left turns negative
        kappa[i] = (-2.0 * cross / denom).clamp(-0.085, 0.085);
    }
    kappa[n - 1] = kappa[0];

    // Circular smoothing passes to remove discrete polygon vertex jitter
    for _ in 0..3 {
        let prev = kappa.clone();
        for i in 0..loop_n {
            let p = prev[(i + loop_n - 1) % loop_n];
            let c = prev[i];
            let nx = prev[(i + 1) % loop_n];
            kappa[i] = 0.25 * p + 0.5 * c + 0.25 * nx;
        }
        kappa[n - 1] = kappa[0];
    }

    TrackGrid {
        lats,
        lons,
        curvature: kappa,
    }
}

/// 2-pass closed-loop forward/backward lap-time solver driven directly by GeoJSON curvature.
fn solve_speed_profile(
    grid: &TrackGrid,
    circuit: &CircuitMeta,
    profile: VehicleProfile,
    lap_type: LapType,
    lap_offset_factor: f64,
    corner_delta_bias: f64,
) -> Vec<f64> {
    let n = grid.curvature.len();
    let loop_n = n - 1;
    let ds = circuit.length_m / loop_n as f64;

    let (v_max_kmh, min_corner_kmh, base_lat_g, aero_lat_g, accel_g, brake_g) = match profile {
        VehicleProfile::Formula => (circuit.v_max_f1_kmh, 54.0, 2.25, 2.65, 1.52, 4.75),
        VehicleProfile::MotoGP => (circuit.v_max_moto_kmh, 46.0, 1.62, 0.15, 1.28, 1.75),
        _ => (circuit.v_max_gt3_kmh, 50.0, 1.72, 0.55, 0.92, 1.98),
    };

    let scale = if lap_type == LapType::OutLap {
        0.90
    } else if lap_type == LapType::InLap {
        0.92
    } else {
        lap_offset_factor
    };

    let v_max_ms = (v_max_kmh * scale) / 3.6;
    let v_min_ms = (min_corner_kmh * scale) / 3.6;
    let mut v = vec![v_max_ms; n];

    // Step 1: Lateral grip envelope at every curved vertex
    for i in 0..loop_n {
        let abs_k = grid.curvature[i].abs();
        if abs_k > 1e-4 {
            // Fixed-point 2-step estimate for aero-dependent cornering grip
            let mut vk = v_max_ms;
            for _ in 0..2 {
                let spd_ratio = (vk / 82.0).clamp(0.0, 1.15);
                let eff_lat_g = (base_lat_g + aero_lat_g * spd_ratio * spd_ratio) * scale;
                vk = (eff_lat_g * G_ACCEL / abs_k).sqrt().min(v_max_ms);
            }
            let wave = ((i as f64 / loop_n as f64) * PI * 6.0).sin();
            let biased = vk + (corner_delta_bias * 0.45 * wave);
            v[i] = biased.clamp(v_min_ms, v_max_ms);
        }
    }
    v[n - 1] = v[0];

    // Step 2: 2 circular passes of Forward Acceleration + Backward Braking
    for _pass in 0..2 {
        for i in 0..loop_n {
            let next = (i + 1) % loop_n;
            let spd_norm = (v[i] / v_max_ms).clamp(0.0, 1.0);
            let avail_accel = accel_g * G_ACCEL * (1.0 - 0.56 * spd_norm) * scale;
            let v_next_max = (v[i] * v[i] + 2.0 * avail_accel.max(0.4) * ds).sqrt();
            if v[next] > v_next_max {
                v[next] = v_next_max;
            }
        }
        v[n - 1] = v[0];

        for i in (0..loop_n).rev() {
            let next = (i + 1) % loop_n;
            let aero_brake = if profile == VehicleProfile::Formula {
                0.75 * ((v[next] / 85.0).powi(2)).clamp(0.0, 1.2)
            } else {
                0.15 * ((v[next] / 75.0).powi(2)).clamp(0.0, 0.5)
            };
            let avail_brake = (brake_g + aero_brake) * G_ACCEL * scale;
            let v_prev_max = (v[next] * v[next] + 2.0 * avail_brake * ds).sqrt();
            if v[i] > v_prev_max {
                v[i] = v_prev_max;
            }
        }
        v[n - 1] = v[0];
    }

    // Out-lap pit exit ramp & in-lap pit entry slowdown
    for i in 0..n {
        let d = (i as f64 / loop_n as f64) * circuit.length_m;
        if lap_type == LapType::OutLap && d < 420.0 {
            v[i] = v[i].min((80.0 + d * 0.30) / 3.6);
        } else if lap_type == LapType::InLap && d > circuit.length_m - 480.0 {
            v[i] = v[i].min(((135.0 - (d - (circuit.length_m - 480.0)) * 0.14).max(60.0)) / 3.6);
        }
    }

    v
}

fn interp_grid(arr: &[f64], frac: f64) -> f64 {
    let n = arr.len();
    let f = frac.clamp(0.0, 1.0) * (n - 1) as f64;
    let i0 = (f.floor() as usize).min(n - 1);
    let i1 = (i0 + 1).min(n - 1);
    let u = f - i0 as f64;
    arr[i0] + u * (arr[i1] - arr[i0])
}

fn build_lap(
    lap_number: u32,
    lap_type: LapType,
    circuit: &CircuitMeta,
    profile: VehicleProfile,
    lap_offset_factor: f64,
    corner_delta_bias: f64,
    grid: &TrackGrid,
) -> LapData {
    let v_ms_profile = solve_speed_profile(
        grid,
        circuit,
        profile,
        lap_type,
        lap_offset_factor,
        corner_delta_bias,
    );

    let dt = 0.01_f64;
    let mut time_s = Vec::new();
    let mut distance_m = Vec::new();
    let mut speed_kmh = Vec::new();
    let mut throttle = Vec::new();
    let mut brake_p = Vec::new();
    let mut steering = Vec::new();
    let mut rpm = Vec::new();
    let mut gear = Vec::new();
    let mut lat_g = Vec::new();
    let mut long_g = Vec::new();
    let mut gps_lat = Vec::new();
    let mut gps_lon = Vec::new();

    let mut susp_fl = Vec::new();
    let mut susp_fr = Vec::new();
    let mut susp_rl = Vec::new();
    let mut susp_rr = Vec::new();

    let mut t_fl = Vec::new();
    let mut t_fr = Vec::new();
    let mut t_rl = Vec::new();
    let mut t_rr = Vec::new();
    let mut t_fl_in = Vec::new(); let mut t_fl_mid = Vec::new(); let mut t_fl_out = Vec::new();
    let mut t_fr_in = Vec::new(); let mut t_fr_mid = Vec::new(); let mut t_fr_out = Vec::new();
    let mut t_rl_in = Vec::new(); let mut t_rl_mid = Vec::new(); let mut t_rl_out = Vec::new();
    let mut t_rr_in = Vec::new(); let mut t_rr_mid = Vec::new(); let mut t_rr_out = Vec::new();
    let mut p_fl = Vec::new(); let mut p_fr = Vec::new(); let mut p_rl = Vec::new(); let mut p_rr = Vec::new();
    let mut rh_f = Vec::new(); let mut rh_r = Vec::new(); let mut aero_bal = Vec::new();

    let mut lean_angle = Vec::new();
    let mut fork_travel = Vec::new();
    let mut shock_travel = Vec::new();
    let mut tc_interv = Vec::new();

    let mut t = 0.0_f64;
    let mut d = 0.0_f64;
    let mut prev_v_ms = v_ms_profile[0];
    let mut s1_time = None;
    let mut s2_time = None;
    let mut max_speed = 0.0_f64;

    let is_f1 = profile == VehicleProfile::Formula;
    let is_moto = profile == VehicleProfile::MotoGP;

    while d < circuit.length_m {
        let frac = (d / circuit.length_m).clamp(0.0, 1.0);
        let v_ms = interp_grid(&v_ms_profile, frac);
        let v_kmh = v_ms * 3.6;
        let kappa = interp_grid(&grid.curvature, frac);
        let cur_lat = interp_grid(&grid.lats, frac);
        let cur_lon = interp_grid(&grid.lons, frac);

        let max_decel = if is_f1 { -5.4 } else { -2.8 };
        let max_accel = if is_f1 { 2.2 } else { 1.8 };
        let ax_g = if time_s.is_empty() {
            0.25
        } else {
            ((v_ms - prev_v_ms) / dt / G_ACCEL).clamp(max_decel, max_accel)
        };
        prev_v_ms = v_ms;

        let lat_cap = if is_f1 { 4.8 } else { 2.4 };
        let ay_g = ((v_ms * v_ms * kappa) / G_ACCEL).clamp(-lat_cap, lat_cap);

        let v_max_profile = match profile {
            VehicleProfile::Formula => circuit.v_max_f1_kmh,
            VehicleProfile::MotoGP => circuit.v_max_moto_kmh,
            _ => circuit.v_max_gt3_kmh,
        };
        let accel_base_g = if is_f1 { 1.52 } else if is_moto { 1.28 } else { 0.92 };
        let avail_accel_g = (accel_base_g * (1.0 - 0.56 * (v_kmh / v_max_profile).clamp(0.0, 0.98))).max(0.14);
        let thr = if ax_g >= 0.02 {
            ((ax_g / avail_accel_g) * 100.0).clamp(25.0, 100.0)
        } else if v_kmh >= v_max_profile * 0.90 && ax_g > -0.05 && kappa.abs() < 0.004 {
            100.0
        } else if ax_g > -0.14 {
            (28.0 + ax_g * 140.0).clamp(0.0, 48.0)
        } else {
            0.0
        };
        let brk = if ax_g < -0.14 {
            ((-ax_g / if is_f1 { 4.0 } else { 1.95 }) * 100.0).clamp(0.0, 130.0)
        } else {
            0.0
        };

        let steer_gain = if is_f1 { 2600.0 } else { 3000.0 };
        let steer_deg = (kappa * steer_gain).clamp(-135.0, 135.0);

        let (g, cur_rpm) = if is_f1 {
            let g_num = match v_kmh {
                v if v < 85.0 => 1.0,
                v if v < 120.0 => 2.0,
                v if v < 160.0 => 3.0,
                v if v < 200.0 => 4.0,
                v if v < 245.0 => 5.0,
                v if v < 280.0 => 6.0,
                v if v < 318.0 => 7.0,
                _ => 8.0,
            };
            let gmin: [f64; 9] = [0.0, 35.0, 75.0, 110.0, 150.0, 190.0, 235.0, 270.0, 308.0];
            let gmax: [f64; 9] = [60.0, 92.0, 128.0, 168.0, 208.0, 252.0, 288.0, 326.0, 365.0];
            let gi = g_num as usize;
            let span = (gmax[gi] - gmin[gi]).max(10.0);
            let r = (9200.0 + ((v_kmh - gmin[gi]) / span).clamp(0.0, 1.02) * 3400.0).clamp(6500.0, 12800.0);
            (g_num, r)
        } else {
            let g_num = match v_kmh {
                v if v < 92.0 => 2.0,
                v if v < 132.0 => 3.0,
                v if v < 176.0 => 4.0,
                v if v < 224.0 => 5.0,
                _ => 6.0,
            };
            let gmin: [f64; 7] = [0.0, 40.0, 65.0, 105.0, 145.0, 190.0, 235.0];
            let gmax: [f64; 7] = [80.0, 100.0, 140.0, 185.0, 232.0, 275.0, 345.0];
            let gi = g_num as usize;
            let span = (gmax[gi] - gmin[gi]).max(10.0);
            let rpm_base = if is_moto { 9500.0 } else { 4600.0 };
            let rpm_span = if is_moto { 6800.0 } else { 3800.0 };
            let r = (rpm_base + ((v_kmh - gmin[gi]) / span).clamp(0.0, 1.05) * rpm_span).clamp(3200.0, 16800.0);
            (g_num, r)
        };

        let kerb = (d * 0.45).sin() * 1.8 + (d * 1.9).cos() * 0.6;
        let aero_load = (v_kmh / 260.0).powi(2) * (if is_f1 { 18.0 } else { 14.0 });
        let dive = (-ax_g * (if is_f1 { 4.5 } else { 9.0 })).clamp(-8.0, 16.0);
        let roll = ay_g * (if is_f1 { 2.6 } else { 5.5 });

        time_s.push(t);
        distance_m.push(d);
        speed_kmh.push(v_kmh);
        throttle.push(thr);
        brake_p.push(brk);
        steering.push(steer_deg);
        rpm.push(cur_rpm);
        gear.push(g);
        lat_g.push(ay_g);
        long_g.push(ax_g);
        gps_lat.push(cur_lat);
        gps_lon.push(cur_lon);

        susp_fl.push((28.0 + aero_load + dive + roll + kerb).clamp(4.0, 82.0));
        susp_fr.push((28.0 + aero_load + dive - roll + kerb).clamp(4.0, 82.0));
        susp_rl.push((32.0 + aero_load - dive * 0.6 + roll * 0.8 + kerb * 0.8).clamp(4.0, 85.0));
        susp_rr.push((32.0 + aero_load - dive * 0.6 - roll * 0.8 + kerb * 0.8).clamp(4.0, 85.0));

        let temp_base = if lap_type == LapType::OutLap {
            68.0 + frac * 16.0
        } else if is_f1 {
            94.0 + (lap_number as f64) * 0.8
        } else {
            88.0 + (lap_number as f64) * 0.8
        };
        let fl_m = temp_base + ay_g.max(0.0) * 3.5 + brk * 0.04;
        let fr_m = temp_base + (-ay_g).max(0.0) * 4.2 + brk * 0.05;
        let rl_m = temp_base - 2.0 + thr * 0.06;
        let rr_m = temp_base - 1.0 + thr * 0.06;
        t_fl.push(fl_m); t_fr.push(fr_m); t_rl.push(rl_m); t_rr.push(rr_m);

        t_fl_in.push(fl_m + 3.2); t_fl_mid.push(fl_m); t_fl_out.push(fl_m - 2.6 + ay_g.max(0.0) * 2.5);
        t_fr_in.push(fr_m + 3.8); t_fr_mid.push(fr_m); t_fr_out.push(fr_m - 2.4 + (-ay_g).max(0.0) * 2.8);
        t_rl_in.push(rl_m + 2.5); t_rl_mid.push(rl_m); t_rl_out.push(rl_m - 2.0);
        t_rr_in.push(rr_m + 2.8); t_rr_mid.push(rr_m); t_rr_out.push(rr_m - 1.8);

        let p_base = if is_f1 { 1.56 } else { 1.94 };
        let p_hot = if lap_type == LapType::OutLap { p_base - 0.14 + frac * 0.14 } else { p_base + (lap_number as f64) * 0.01 };
        p_fl.push(p_hot + 0.02); p_fr.push(p_hot + 0.04); p_rl.push(p_hot - 0.02); p_rr.push(p_hot - 0.01);

        let f_rh = ((if is_f1 { 36.0 } else { 62.0 }) - aero_load * 0.85 - dive * 0.45).clamp(12.0, 74.0);
        let r_rh = ((if is_f1 { 64.0 } else { 78.0 }) - aero_load * 0.7 + dive * 0.35).clamp(32.0, 92.0);
        rh_f.push(f_rh);
        rh_r.push(r_rh);
        aero_bal.push((41.5 + (r_rh - f_rh) * 0.22).clamp(34.0, 52.0));

        lean_angle.push((ay_g * 29.0).clamp(-61.0, 61.0));
        fork_travel.push((35.0 + dive * 3.8 + kerb * 1.4).clamp(6.0, 118.0));
        shock_travel.push((24.0 + ax_g.max(0.0) * 18.0 + kerb).clamp(5.0, 68.0));
        tc_interv.push(if thr > 85.0 && ay_g.abs() > 1.0 { ((ay_g.abs() - 0.9) * 35.0).clamp(0.0, 65.0) } else { 0.0 });

        if v_kmh > max_speed { max_speed = v_kmh; }
        if s1_time.is_none() && d >= circuit.s1_end_m { s1_time = Some(t); }
        if s2_time.is_none() && d >= circuit.s2_end_m { s2_time = Some(t); }

        t += dt;
        d += v_ms * dt;
    }

    let s1 = s1_time.unwrap_or(t * 0.33);
    let s2 = s2_time.unwrap_or(t * 0.67) - s1;
    let s3 = (t - (s1 + s2)).max(0.1);

    let mut channels = HashMap::new();
    let mut insert_ch = |id: &str, vals: Vec<f64>| {
        channels.insert(id.to_string(), ChannelData { time_s: time_s.clone(), distance_m: distance_m.clone(), values: vals });
    };

    insert_ch("vehicle.speed", speed_kmh);
    insert_ch("driver.throttle", throttle);
    insert_ch("driver.brake_pressure_front", brake_p);
    insert_ch("driver.steering", steering);
    insert_ch("engine.rpm", rpm);
    insert_ch("engine.gear", gear);
    insert_ch("imu.lat_g", lat_g);
    insert_ch("imu.long_g", long_g);
    insert_ch("gps.lat", gps_lat);
    insert_ch("gps.lon", gps_lon);

    if is_moto {
        insert_ch("bike.lean_angle", lean_angle);
        insert_ch("bike.fork_travel", fork_travel);
        insert_ch("bike.shock_travel", shock_travel);
        insert_ch("bike.tc_intervention", tc_interv);
    } else {
        insert_ch("susp.pos_fl", susp_fl); insert_ch("susp.pos_fr", susp_fr);
        insert_ch("susp.pos_rl", susp_rl); insert_ch("susp.pos_rr", susp_rr);
        insert_ch("tyre.temp_fl", t_fl); insert_ch("tyre.temp_fr", t_fr);
        insert_ch("tyre.temp_rl", t_rl); insert_ch("tyre.temp_rr", t_rr);
        insert_ch("tyre.temp_fl_in", t_fl_in); insert_ch("tyre.temp_fl_mid", t_fl_mid); insert_ch("tyre.temp_fl_out", t_fl_out);
        insert_ch("tyre.temp_fr_in", t_fr_in); insert_ch("tyre.temp_fr_mid", t_fr_mid); insert_ch("tyre.temp_fr_out", t_fr_out);
        insert_ch("tyre.temp_rl_in", t_rl_in); insert_ch("tyre.temp_rl_mid", t_rl_mid); insert_ch("tyre.temp_rl_out", t_rl_out);
        insert_ch("tyre.temp_rr_in", t_rr_in); insert_ch("tyre.temp_rr_mid", t_rr_mid); insert_ch("tyre.temp_rr_out", t_rr_out);
        insert_ch("tyre.press_fl", p_fl); insert_ch("tyre.press_fr", p_fr);
        insert_ch("tyre.press_rl", p_rl); insert_ch("tyre.press_rr", p_rr);
        insert_ch("aero.ride_height_f", rh_f); insert_ch("aero.ride_height_r", rh_r);
        insert_ch("aero.balance_pct", aero_bal);
    }

    LapData {
        summary: LapSummary {
            lap_number,
            lap_type,
            lap_time_s: t,
            sector_times_s: [s1, s2, s3],
            length_m: circuit.length_m,
            max_speed_kmh: max_speed,
            is_valid: lap_type == LapType::FlyingLap,
        },
        channels,
    }
}

/// Generate a realistic multi-lap telemetry session backed by real OpenStreetMap GeoJSON geometry.
pub fn generate_circuit_demo(track: &str, profile: VehicleProfile) -> SessionData {
    let circuit = resolve_circuit(track);
    let grid = build_real_track_grid(&circuit);

    let lap_configs: Vec<(u32, LapType, f64, f64)> = match profile {
        VehicleProfile::MotoGP => vec![
            (1, LapType::OutLap, 0.90, 0.0),
            (2, LapType::FlyingLap, 0.985, -1.2),
            (3, LapType::FlyingLap, 1.005, 0.8),
            (4, LapType::InLap, 0.93, 0.0),
        ],
        _ => vec![
            (1, LapType::OutLap, 0.89, 0.0),
            (2, LapType::FlyingLap, 0.978, -1.5),
            (3, LapType::FlyingLap, 1.008, 1.1),
            (4, LapType::FlyingLap, 0.992, 2.3),
            (5, LapType::InLap, 0.92, 0.0),
        ],
    };

    let laps: Vec<LapData> = lap_configs
        .into_iter()
        .map(|(num, ltype, factor, bias)| {
            build_lap(num, ltype, &circuit, profile, factor, bias, &grid)
        })
        .collect();

    let best_lap_number = laps
        .iter()
        .filter(|l| l.summary.lap_type == LapType::FlyingLap)
        .min_by(|a, b| a.summary.lap_time_s.total_cmp(&b.summary.lap_time_s))
        .map(|l| l.summary.lap_number);

    let ref_lap = &laps[0];
    let mut channels = Vec::new();
    for spec in CANONICAL_SPECS {
        if ref_lap.channels.contains_key(spec.id) {
            let mut min_v = f64::INFINITY;
            let mut max_v = f64::NEG_INFINITY;
            for lap in &laps {
                if let Some(lch) = lap.channels.get(spec.id) {
                    for &v in &lch.values {
                        if v < min_v { min_v = v; }
                        if v > max_v { max_v = v; }
                    }
                }
            }
            channels.push(ChannelMeta {
                id: spec.id.to_string(),
                name: spec.display_name.to_string(),
                unit: spec.unit.to_string(),
                sample_rate_hz: 100.0,
                category: spec.category.to_string(),
                min_val: min_v,
                max_val: max_v,
            });
        }
    }

    let profile_label = match profile {
        VehicleProfile::GT3 => "GT3",
        VehicleProfile::Formula => "F1",
        VehicleProfile::MotoGP => "MotoGP",
        VehicleProfile::Custom => "Custom",
    };

    let lap_summaries: Vec<LapSummary> = laps.iter().map(|l| l.summary.clone()).collect();

    SessionData {
        summary: SessionSummary {
            id: format!("demo-{}-{}", circuit.id_slug, profile_label.to_ascii_lowercase()),
            name: format!("{} — {}", circuit.title, profile_label),
            track_name: circuit.track_name.to_string(),
            vehicle_profile: profile,
            source_format: "OpenStreetMap Track GeoJSON (100 Hz)".to_string(),
            laps: lap_summaries,
            channels,
            best_lap_number,
        },
        laps,
    }
}

pub fn generate_imola_demo(profile: VehicleProfile) -> SessionData {
    generate_circuit_demo("imola", profile)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_all_five_real_circuits_and_vehicle_classes() {
        for (slug, expected_len) in [
            ("imola", 4909.0),
            ("monza", 5793.0),
            ("spa", 7004.0),
            ("istanbul", 5338.0),
            ("monaco", 3337.0),
        ] {
            let f1 = generate_circuit_demo(slug, VehicleProfile::Formula);
            assert!((f1.laps[1].summary.length_m - expected_len).abs() < 1.0);
            assert!(
                f1.laps[1].channels["engine.gear"].values.iter().any(|&g| g >= 7.0),
                "{} did not reach gear >= 7 (max speed: {})",
                slug,
                f1.laps[1].summary.max_speed_kmh
            );
            let max_lat = f1.laps[1].channels["imu.lat_g"]
                .values
                .iter()
                .fold(0.0_f64, |acc, &v| acc.max(v.abs()));
            assert!(
                max_lat > 2.8,
                "{} F1 peak lat_g too low: {}",
                slug,
                max_lat
            );
        }
    }
}
