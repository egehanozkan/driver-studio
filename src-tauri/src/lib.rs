pub mod ai;
pub mod analysis;
pub mod hardware;
pub mod math;
pub mod parsers;
pub mod schema;
pub mod state;

use ai::tier1_nlp::{CopilotResponse, interpret_prompt_tier1};
use ai::tier2_llama::{LlamaStatus, check_local_llama_status};
use analysis::corner_detective::{CornerDeltaReport, analyze_corners};
use analysis::reports::{
    ChannelsReportData, DamperChannelHist, GGDiagramData, SplitReportData, build_channels_report,
    build_damper_histograms, build_gg_diagram, build_split_report,
};
use analysis::soft_events::{SoftEventHit, SoftEventRule, detect_soft_events};
use hardware::drive_watcher::{DetectedDriveSession, scan_removable_drives as scan_drives_impl};
use math::delta::compute_distance_delta;
use math::evaluator::{MathChannelSpec, apply_math_channel_to_session};
use math::fft::{FftSpectrumData, compute_fft_spectrum};
use math::lttb::lttb_indices;
use math::resampler::resample_on_grid;
use parsers::csv_parser::parse_csv_file;
use parsers::dbc_parser::{DbcDatabase, generate_demo_dbc, parse_dbc_file};
use parsers::demo_imola::{generate_circuit_demo, generate_imola_demo};
use parsers::iracing_ibt::parse_iracing_ibt_file;
use parsers::motec_ld::parse_motec_ld_file;
use schema::canonical::{CANONICAL_SPECS, SessionSummary, TrackMapData, VehicleProfile};
use state::TelemetryStore;
use std::path::PathBuf;
use tauri::State;
use tauri::ipc::Response;

/// Pack `[u32 num_points][u32 num_series][f64 x...][f64 series_0...]...` in little-endian bytes
/// so the frontend can construct zero-copy `Float64Array` views directly for uPlot.
fn pack_binary_series(x: &[f64], series: &[Vec<f64>]) -> Vec<u8> {
    let num_points = x.len();
    let num_series = series.len();
    let total_f64 = num_points * (1 + num_series);
    let mut buf = Vec::with_capacity(8 + total_f64 * 8);

    buf.extend_from_slice(&(num_points as u32).to_le_bytes());
    buf.extend_from_slice(&(num_series as u32).to_le_bytes());

    for &val in x {
        buf.extend_from_slice(&val.to_le_bytes());
    }
    for s in series {
        for &val in s {
            buf.extend_from_slice(&val.to_le_bytes());
        }
    }
    buf
}

#[tauri::command]
fn load_demo_session(profile: String, state: State<TelemetryStore>) -> Result<SessionSummary, String> {
    let vp = VehicleProfile::from_str_loose(&profile);
    let session = generate_imola_demo(vp);
    let summary = session.summary.clone();
    let mut guard = state.sessions.lock().map_err(|e| e.to_string())?;
    guard.insert(summary.id.clone(), session);
    Ok(summary)
}

#[tauri::command]
fn load_demo_circuit(
    track: String,
    profile: String,
    state: State<TelemetryStore>,
) -> Result<SessionSummary, String> {
    let vp = VehicleProfile::from_str_loose(&profile);
    let session = generate_circuit_demo(&track, vp);
    let summary = session.summary.clone();
    let mut guard = state.sessions.lock().map_err(|e| e.to_string())?;
    guard.insert(summary.id.clone(), session);
    Ok(summary)
}

#[tauri::command]
fn import_iracing_ibt(path: String, state: State<TelemetryStore>) -> Result<SessionSummary, String> {
    let session = parse_iracing_ibt_file(&PathBuf::from(path)).map_err(|e| e.to_string())?;
    let summary = session.summary.clone();
    let mut guard = state.sessions.lock().map_err(|e| e.to_string())?;
    guard.insert(summary.id.clone(), session);
    Ok(summary)
}

#[tauri::command]
fn import_csv_session(path: String, state: State<TelemetryStore>) -> Result<SessionSummary, String> {
    let session = parse_csv_file(&PathBuf::from(path)).map_err(|e| e.to_string())?;
    let summary = session.summary.clone();
    let mut guard = state.sessions.lock().map_err(|e| e.to_string())?;
    guard.insert(summary.id.clone(), session);
    Ok(summary)
}

#[tauri::command]
fn import_motec_ld(path: String, state: State<TelemetryStore>) -> Result<SessionSummary, String> {
    let session = parse_motec_ld_file(&PathBuf::from(path)).map_err(|e| e.to_string())?;
    let summary = session.summary.clone();
    let mut guard = state.sessions.lock().map_err(|e| e.to_string())?;
    guard.insert(summary.id.clone(), session);
    Ok(summary)
}

#[tauri::command]
fn import_dbc_file(path: String, state: State<TelemetryStore>) -> Result<DbcDatabase, String> {
    let db = parse_dbc_file(&PathBuf::from(path)).map_err(|e| e.to_string())?;
    let mut guard = state.dbc_databases.lock().map_err(|e| e.to_string())?;
    guard.retain(|d| d.name != db.name);
    guard.push(db.clone());
    Ok(db)
}

#[tauri::command]
fn load_demo_dbc(state: State<TelemetryStore>) -> Result<DbcDatabase, String> {
    let db = generate_demo_dbc();
    let mut guard = state.dbc_databases.lock().map_err(|e| e.to_string())?;
    guard.retain(|d| d.name != db.name);
    guard.push(db.clone());
    Ok(db)
}

#[tauri::command]
fn list_dbc_databases(state: State<TelemetryStore>) -> Result<Vec<DbcDatabase>, String> {
    let guard = state.dbc_databases.lock().map_err(|e| e.to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
fn scan_removable_drives() -> Vec<DetectedDriveSession> {
    scan_drives_impl()
}

#[tauri::command]
fn list_sessions(state: State<TelemetryStore>) -> Result<Vec<SessionSummary>, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    Ok(guard.values().map(|s| s.summary.clone()).collect())
}

#[tauri::command]
fn update_sector_gates(
    session_id: String,
    s1_dist_m: f64,
    s2_dist_m: f64,
    state: State<TelemetryStore>,
) -> Result<SessionSummary, String> {
    let mut guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get_mut(&session_id).ok_or("Session not found")?;

    for lap in &mut session.laps {
        if let Some(spd) = lap.channels.get("vehicle.speed") {
            let t_s1 = resample_on_grid(&spd.distance_m, &spd.time_s, &[s1_dist_m])[0];
            let t_s2 = resample_on_grid(&spd.distance_m, &spd.time_s, &[s2_dist_m])[0];
            let total = lap.summary.lap_time_s;
            let s1 = t_s1.clamp(0.1, total);
            let s2 = (t_s2 - s1).clamp(0.1, total);
            let s3 = (total - s1 - s2).max(0.1);
            lap.summary.sector_times_s = [s1, s2, s3];
        }
    }

    session.summary.laps = session.laps.iter().map(|l| l.summary.clone()).collect();
    Ok(session.summary.clone())
}

#[tauri::command]
fn remap_channel(
    session_id: String,
    source_channel_id: String,
    target_canonical_id: String,
    state: State<TelemetryStore>,
) -> Result<SessionSummary, String> {
    let spec = CANONICAL_SPECS
        .iter()
        .find(|s| s.id == target_canonical_id)
        .ok_or("Target canonical channel not found")?;

    let mut guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get_mut(&session_id).ok_or("Session not found")?;

    for lap in &mut session.laps {
        if let Some(ch_data) = lap.channels.remove(&source_channel_id) {
            lap.channels.insert(spec.id.to_string(), ch_data);
        }
    }

    if let Some(meta) = session.summary.channels.iter_mut().find(|c| c.id == source_channel_id) {
        meta.id = spec.id.to_string();
        meta.name = spec.display_name.to_string();
        meta.unit = spec.unit.to_string();
        meta.category = spec.category.to_string();
    }

    Ok(session.summary.clone())
}

#[tauri::command]
fn create_math_channel(
    session_id: String,
    spec: MathChannelSpec,
    state: State<TelemetryStore>,
) -> Result<SessionSummary, String> {
    let mut sessions = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = sessions.get_mut(&session_id).ok_or("Session not found")?;
    apply_math_channel_to_session(session, &spec).map_err(|e| e.to_string())?;

    let mut math_store = state.math_channels.lock().map_err(|e| e.to_string())?;
    let list = math_store.entry(session_id).or_default();
    list.retain(|m| m.id != spec.id);
    list.push(spec);

    Ok(session.summary.clone())
}

#[tauri::command]
fn list_math_channels(session_id: String, state: State<TelemetryStore>) -> Result<Vec<MathChannelSpec>, String> {
    let guard = state.math_channels.lock().map_err(|e| e.to_string())?;
    Ok(guard.get(&session_id).cloned().unwrap_or_default())
}

#[tauri::command]
fn get_fft_spectrum(
    session_id: String,
    lap_number: u32,
    channel_id: String,
    state: State<TelemetryStore>,
) -> Result<FftSpectrumData, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    let lap = session
        .laps
        .iter()
        .find(|l| l.summary.lap_number == lap_number)
        .ok_or("Lap not found")?;
    let ch = lap.channels.get(&channel_id).ok_or("Channel not found")?;

    let fs = if ch.time_s.len() >= 2 && *ch.time_s.last().unwrap() > 0.0 {
        ((ch.time_s.len() - 1) as f64 / *ch.time_s.last().unwrap()).round()
    } else {
        100.0
    };

    Ok(compute_fft_spectrum(&channel_id, &ch.values, fs))
}

#[tauri::command]
fn detect_session_soft_events(
    session_id: String,
    lap_number: u32,
    extra_rule: Option<SoftEventRule>,
    state: State<TelemetryStore>,
) -> Result<Vec<SoftEventHit>, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    let lap = session
        .laps
        .iter()
        .find(|l| l.summary.lap_number == lap_number)
        .ok_or("Lap not found")?;
    Ok(detect_soft_events(lap, extra_rule))
}

#[tauri::command]
fn run_offline_copilot(
    session_id: String,
    lap_number: u32,
    prompt: String,
    state: State<TelemetryStore>,
) -> Result<(CopilotResponse, Option<SessionSummary>), String> {
    let mut sessions = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = sessions.get_mut(&session_id).ok_or("Session not found")?;
    let available: Vec<String> = session.summary.channels.iter().map(|c| c.id.clone()).collect();

    let (mut response, math_spec) = interpret_prompt_tier1(&prompt, &available);

    if let Some(spec) = math_spec {
        apply_math_channel_to_session(session, &spec).map_err(|e| e.to_string())?;
        let mut math_store = state.math_channels.lock().map_err(|e| e.to_string())?;
        let list = math_store.entry(session_id.clone()).or_default();
        list.retain(|m| m.id != spec.id);
        list.push(spec);
        return Ok((response, Some(session.summary.clone())));
    }

    if response.action_type == "show_events" {
        if let Some(lap) = session.laps.iter().find(|l| l.summary.lap_number == lap_number) {
            let hits = detect_soft_events(lap, None);
            response.soft_events_count = Some(hits.len());
            response.summary = format!("Detected {} Soft Events on Lap {}. Opening Events & FFT view.", hits.len(), lap_number);
        }
    }

    Ok((response, None))
}

#[tauri::command]
fn get_llama_status() -> LlamaStatus {
    check_local_llama_status()
}

#[tauri::command]
fn get_lap_series_binary(
    session_id: String,
    lap_number: u32,
    channel_ids: Vec<String>,
    axis: String,
    min_x: Option<f64>,
    max_x: Option<f64>,
    max_points: usize,
    state: State<TelemetryStore>,
) -> Result<Response, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    let lap = session
        .laps
        .iter()
        .find(|l| l.summary.lap_number == lap_number)
        .ok_or("Lap not found")?;

    let first_ch = channel_ids
        .first()
        .and_then(|id| lap.channels.get(id))
        .or_else(|| lap.channels.values().next())
        .ok_or("No channels available in lap")?;

    let use_time = axis.eq_ignore_ascii_case("time");
    let raw_x = if use_time { &first_ch.time_s } else { &first_ch.distance_m };

    let lo = min_x.unwrap_or(f64::NEG_INFINITY);
    let hi = max_x.unwrap_or(f64::INFINITY);

    let mut start_idx = raw_x.partition_point(|&v| v < lo);
    let mut end_idx = raw_x.partition_point(|&v| v <= hi);
    if start_idx > 0 { start_idx -= 1; }
    if end_idx < raw_x.len() { end_idx += 1; }
    if end_idx <= start_idx {
        return Ok(Response::new(pack_binary_series(&[], &[])));
    }

    let slice_x = &raw_x[start_idx..end_idx];

    let mut aligned_series: Vec<Vec<f64>> = Vec::with_capacity(channel_ids.len());
    for cid in &channel_ids {
        if let Some(ch) = lap.channels.get(cid) {
            let ch_x = if use_time { &ch.time_s } else { &ch.distance_m };
            if ch_x.len() == raw_x.len() && ch_x[start_idx] == slice_x[0] {
                aligned_series.push(ch.values[start_idx..end_idx].to_vec());
            } else {
                aligned_series.push(resample_on_grid(ch_x, &ch.values, slice_x));
            }
        } else {
            aligned_series.push(vec![0.0; slice_x.len()]);
        }
    }

    let target = max_points.max(64);
    if slice_x.len() <= target || aligned_series.is_empty() {
        return Ok(Response::new(pack_binary_series(slice_x, &aligned_series)));
    }

    let indices = lttb_indices(slice_x, &aligned_series[0], target);
    let dx: Vec<f64> = indices.iter().map(|&i| slice_x[i]).collect();
    let ds: Vec<Vec<f64>> = aligned_series
        .iter()
        .map(|s| indices.iter().map(|&i| s[i]).collect())
        .collect();

    Ok(Response::new(pack_binary_series(&dx, &ds)))
}

#[tauri::command]
fn get_delta_binary(
    session_id: String,
    ref_lap: u32,
    comp_lap: u32,
    max_points: usize,
    state: State<TelemetryStore>,
) -> Result<Response, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    let ref_l = session
        .laps
        .iter()
        .find(|l| l.summary.lap_number == ref_lap)
        .ok_or("Reference lap not found")?;
    let comp_l = session
        .laps
        .iter()
        .find(|l| l.summary.lap_number == comp_lap)
        .ok_or("Comparison lap not found")?;

    let (dist, dt, dv) = compute_distance_delta(ref_l, comp_l, max_points.clamp(64, 4000));
    Ok(Response::new(pack_binary_series(&dist, &[dt, dv])))
}

#[tauri::command]
fn get_track_map(
    session_id: String,
    lap_number: u32,
    state: State<TelemetryStore>,
) -> Result<TrackMapData, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    let lap = session
        .laps
        .iter()
        .find(|l| l.summary.lap_number == lap_number)
        .ok_or("Lap not found")?;

    let lat_ch = lap.channels.get("gps.lat").ok_or("GPS latitude channel not found")?;
    let lon_ch = lap.channels.get("gps.lon").ok_or("GPS longitude channel not found")?;
    let speed_ch = lap.channels.get("vehicle.speed");

    let step = (lat_ch.distance_m.len() / 600).max(1);
    let mut dist = Vec::new();
    let mut lat = Vec::new();
    let mut lon = Vec::new();
    let mut spd = Vec::new();

    for i in (0..lat_ch.distance_m.len()).step_by(step) {
        dist.push(lat_ch.distance_m[i]);
        lat.push(lat_ch.values[i]);
        lon.push(lon_ch.values.get(i).copied().unwrap_or(0.0));
        spd.push(speed_ch.and_then(|s| s.values.get(i).copied()).unwrap_or(0.0));
    }

    let len = lap.summary.length_m;
    let total_t = lap.summary.lap_time_s.max(1.0);
    let s1 = len * (lap.summary.sector_times_s[0] / total_t);
    let s2 = len * ((lap.summary.sector_times_s[0] + lap.summary.sector_times_s[1]) / total_t);

    Ok(TrackMapData {
        track_name: session.summary.track_name.clone(),
        lap_number,
        distance_m: dist,
        lat,
        lon,
        speed_kmh: spd,
        sector_splits_m: [s1, s2],
    })
}

#[tauri::command]
fn get_corner_detective(
    session_id: String,
    ref_lap: u32,
    comp_lap: u32,
    state: State<TelemetryStore>,
) -> Result<Vec<CornerDeltaReport>, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    let r = session.laps.iter().find(|l| l.summary.lap_number == ref_lap).ok_or("Reference lap not found")?;
    let c = session.laps.iter().find(|l| l.summary.lap_number == comp_lap).ok_or("Comparison lap not found")?;
    Ok(analyze_corners(&session.summary.track_name, r, c))
}

#[tauri::command]
fn get_split_report(session_id: String, state: State<TelemetryStore>) -> Result<SplitReportData, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    Ok(build_split_report(session))
}

#[tauri::command]
fn get_channels_report(session_id: String, state: State<TelemetryStore>) -> Result<ChannelsReportData, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    Ok(build_channels_report(session))
}

#[tauri::command]
fn get_damper_histogram(
    session_id: String,
    lap_number: u32,
    state: State<TelemetryStore>,
) -> Result<Vec<DamperChannelHist>, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    let lap = session.laps.iter().find(|l| l.summary.lap_number == lap_number).ok_or("Lap not found")?;
    Ok(build_damper_histograms(lap))
}

#[tauri::command]
fn get_gg_diagram(
    session_id: String,
    ref_lap: u32,
    comp_lap: Option<u32>,
    state: State<TelemetryStore>,
) -> Result<GGDiagramData, String> {
    let guard = state.sessions.lock().map_err(|e| e.to_string())?;
    let session = guard.get(&session_id).ok_or("Session not found")?;
    let r = session.laps.iter().find(|l| l.summary.lap_number == ref_lap).ok_or("Reference lap not found")?;
    let c = comp_lap.and_then(|num| session.laps.iter().find(|l| l.summary.lap_number == num));
    Ok(build_gg_diagram(r, c))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .manage(TelemetryStore::default())
        .invoke_handler(tauri::generate_handler![
            load_demo_session,
            load_demo_circuit,
            import_csv_session,
            import_iracing_ibt,
            import_motec_ld,
            import_dbc_file,
            load_demo_dbc,
            list_dbc_databases,
            scan_removable_drives,
            list_sessions,
            update_sector_gates,
            remap_channel,
            create_math_channel,
            list_math_channels,
            get_fft_spectrum,
            detect_session_soft_events,
            run_offline_copilot,
            get_llama_status,
            get_lap_series_binary,
            get_delta_binary,
            get_track_map,
            get_corner_detective,
            get_split_report,
            get_channels_report,
            get_damper_histogram,
            get_gg_diagram,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Driver Studio");
}
