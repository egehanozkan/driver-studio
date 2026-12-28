use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Vehicle class profile used to select default engineering worksheets and channel expectations.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum VehicleProfile {
    GT3,
    Formula,
    MotoGP,
    Custom,
}

impl VehicleProfile {
    pub fn from_str_loose(value: &str) -> Self {
        match value.trim().to_ascii_lowercase().as_str() {
            "gt3" | "gt" | "car" => Self::GT3,
            "formula" | "openwheel" | "f1" | "f3" | "f4" => Self::Formula,
            "motogp" | "moto" | "sbk" | "superbike" | "bike" | "2w" => Self::MotoGP,
            _ => Self::Custom,
        }
    }
}

/// FIA-standard lap classification.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LapType {
    OutLap,
    FlyingLap,
    InLap,
}

/// Metadata describing a telemetry channel within a session.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelMeta {
    pub id: String,
    pub name: String,
    pub unit: String,
    pub sample_rate_hz: f64,
    pub category: String,
    pub min_val: f64,
    pub max_val: f64,
}

/// Summary statistics for a single lap.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LapSummary {
    pub lap_number: u32,
    pub lap_type: LapType,
    pub lap_time_s: f64,
    pub sector_times_s: [f64; 3],
    pub length_m: f64,
    pub max_speed_kmh: f64,
    pub is_valid: bool,
}

/// High-level summary returned to the UI when a session is loaded.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionSummary {
    pub id: String,
    pub name: String,
    pub track_name: String,
    pub vehicle_profile: VehicleProfile,
    pub source_format: String,
    pub laps: Vec<LapSummary>,
    pub channels: Vec<ChannelMeta>,
    pub best_lap_number: Option<u32>,
}

/// Sampled telemetry series for a single channel on a single lap.
#[derive(Debug, Clone)]
pub struct ChannelData {
    pub time_s: Vec<f64>,
    pub distance_m: Vec<f64>,
    pub values: Vec<f64>,
}

/// Complete telemetry payload for a single lap.
#[derive(Debug, Clone)]
pub struct LapData {
    pub summary: LapSummary,
    pub channels: HashMap<String, ChannelData>,
}

/// Full in-memory session storage.
#[derive(Debug, Clone)]
pub struct SessionData {
    pub summary: SessionSummary,
    pub laps: Vec<LapData>,
}

/// Track map GPS trace and sector gate markers for a lap.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackMapData {
    pub track_name: String,
    pub lap_number: u32,
    pub distance_m: Vec<f64>,
    pub lat: Vec<f64>,
    pub lon: Vec<f64>,
    pub speed_kmh: Vec<f64>,
    pub sector_splits_m: [f64; 2],
}

/// Canonical channel specification for auto-mapping heterogeneous logger exports.
#[derive(Debug, Clone, Copy)]
pub struct CanonicalSpec {
    pub id: &'static str,
    pub display_name: &'static str,
    pub unit: &'static str,
    pub category: &'static str,
}

pub const CANONICAL_SPECS: &[CanonicalSpec] = &[
    CanonicalSpec { id: "vehicle.speed", display_name: "Vehicle Speed", unit: "km/h", category: "Vehicle" },
    CanonicalSpec { id: "driver.throttle", display_name: "Throttle Position", unit: "%", category: "Driver" },
    CanonicalSpec { id: "driver.brake_pressure_front", display_name: "Brake Pressure Front", unit: "bar", category: "Driver" },
    CanonicalSpec { id: "driver.steering", display_name: "Steering Angle", unit: "deg", category: "Driver" },
    CanonicalSpec { id: "engine.rpm", display_name: "Engine RPM", unit: "rpm", category: "Powertrain" },
    CanonicalSpec { id: "engine.gear", display_name: "Gear", unit: "-", category: "Powertrain" },
    CanonicalSpec { id: "imu.lat_g", display_name: "Lateral Acceleration", unit: "g", category: "Dynamics" },
    CanonicalSpec { id: "imu.long_g", display_name: "Longitudinal Acceleration", unit: "g", category: "Dynamics" },
    CanonicalSpec { id: "gps.lat", display_name: "GPS Latitude", unit: "deg", category: "GPS" },
    CanonicalSpec { id: "gps.lon", display_name: "GPS Longitude", unit: "deg", category: "GPS" },
    CanonicalSpec { id: "susp.pos_fl", display_name: "Damper Pos FL", unit: "mm", category: "Suspension" },
    CanonicalSpec { id: "susp.pos_fr", display_name: "Damper Pos FR", unit: "mm", category: "Suspension" },
    CanonicalSpec { id: "susp.pos_rl", display_name: "Damper Pos RL", unit: "mm", category: "Suspension" },
    CanonicalSpec { id: "susp.pos_rr", display_name: "Damper Pos RR", unit: "mm", category: "Suspension" },
    CanonicalSpec { id: "tyre.temp_fl", display_name: "Tyre Temp FL", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_fr", display_name: "Tyre Temp FR", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_rl", display_name: "Tyre Temp RL", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_rr", display_name: "Tyre Temp RR", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_fl_in", display_name: "Tyre Temp FL Inner", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_fl_mid", display_name: "Tyre Temp FL Mid", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_fl_out", display_name: "Tyre Temp FL Outer", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_fr_in", display_name: "Tyre Temp FR Inner", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_fr_mid", display_name: "Tyre Temp FR Mid", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_fr_out", display_name: "Tyre Temp FR Outer", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_rl_in", display_name: "Tyre Temp RL Inner", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_rl_mid", display_name: "Tyre Temp RL Mid", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_rl_out", display_name: "Tyre Temp RL Outer", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_rr_in", display_name: "Tyre Temp RR Inner", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_rr_mid", display_name: "Tyre Temp RR Mid", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.temp_rr_out", display_name: "Tyre Temp RR Outer", unit: "C", category: "Tyres" },
    CanonicalSpec { id: "tyre.press_fl", display_name: "Tyre Pressure FL", unit: "bar", category: "Tyres" },
    CanonicalSpec { id: "tyre.press_fr", display_name: "Tyre Pressure FR", unit: "bar", category: "Tyres" },
    CanonicalSpec { id: "tyre.press_rl", display_name: "Tyre Pressure RL", unit: "bar", category: "Tyres" },
    CanonicalSpec { id: "tyre.press_rr", display_name: "Tyre Pressure RR", unit: "bar", category: "Tyres" },
    CanonicalSpec { id: "aero.ride_height_f", display_name: "Ride Height Front", unit: "mm", category: "Aero" },
    CanonicalSpec { id: "aero.ride_height_r", display_name: "Ride Height Rear", unit: "mm", category: "Aero" },
    CanonicalSpec { id: "aero.balance_pct", display_name: "Aero Balance (Front)", unit: "%", category: "Aero" },
    CanonicalSpec { id: "bike.lean_angle", display_name: "Lean Angle", unit: "deg", category: "Rider/Chassis" },
    CanonicalSpec { id: "bike.fork_travel", display_name: "Front Fork Travel", unit: "mm", category: "Suspension" },
    CanonicalSpec { id: "bike.shock_travel", display_name: "Rear Shock Travel", unit: "mm", category: "Suspension" },
    CanonicalSpec { id: "bike.tc_intervention", display_name: "TC Intervention", unit: "%", category: "Electronics" },
];

/// Map heterogeneous logger channel names (MoTeC, Bosch, Marelli, AiM, iRacing, ACC) to canonical IDs.
pub fn map_channel_alias(raw_name: &str) -> Option<&'static CanonicalSpec> {
    let norm: String = raw_name
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();

    let canonical_id = match norm.as_str() {
        "speed" | "corrspeed" | "vcar" | "gpsspeed" | "vehiclespeed" | "groundspeed" | "vx" => "vehicle.speed",
        "throttle" | "throttlepos" | "aps" | "rpedal" | "pps" | "tps" | "accel" => "driver.throttle",
        "brakepressure" | "brakepresf" | "pbrakef" | "brake" | "brakepos" | "brakepressurefront" | "pbrake" => "driver.brake_pressure_front",
        "steering" | "steeringangle" | "steerangle" | "steeredangle" | "sas" | "steer" => "driver.steering",
        "rpm" | "enginerpm" | "nengine" | "nmot" | "engspeed" => "engine.rpm",
        "gear" | "ngar" | "gearselected" | "currentgear" => "engine.gear",
        "latg" | "glat" | "ay" | "lataccel" | "lateralacceleration" | "accy" => "imu.lat_g",
        "longg" | "glong" | "ax" | "longaccel" | "longitudinalacceleration" | "accx" => "imu.long_g",
        "lat" | "latitude" | "gpslat" | "gpslatitude" => "gps.lat",
        "lon" | "lng" | "longitude" | "gpslon" | "gpslng" | "gpslongitude" => "gps.lon",
        "suspposfl" | "damperfl" | "damperposfl" | "susptravelfl" | "flshockdefl" => "susp.pos_fl",
        "suspposfr" | "damperfr" | "damperposfr" | "susptravelfr" | "frshockdefl" => "susp.pos_fr",
        "suspposrl" | "damperrl" | "damperposrl" | "susptravelrl" | "rlshockdefl" => "susp.pos_rl",
        "suspposrr" | "damperrr" | "damperposrr" | "susptravelrr" | "rrshockdefl" => "susp.pos_rr",
        "tyretempfl" | "tiretempfl" | "ttirefl" => "tyre.temp_fl",
        "tyretempfr" | "tiretempfr" | "ttirefr" => "tyre.temp_fr",
        "tyretemprl" | "tiretemprl" | "ttirerl" => "tyre.temp_rl",
        "tyretemprr" | "tiretemprr" | "ttirerr" => "tyre.temp_rr",
        "lftempcl" | "tyretempflin" => "tyre.temp_fl_in",
        "lftempcm" | "tyretempflmid" => "tyre.temp_fl_mid",
        "lftempcr" | "tyretempflout" => "tyre.temp_fl_out",
        "rftempcl" | "tyretempfrin" => "tyre.temp_fr_in",
        "rftempcm" | "tyretempfrmid" => "tyre.temp_fr_mid",
        "rftempcr" | "tyretempfrout" => "tyre.temp_fr_out",
        "lrtempcl" | "tyretemprlin" => "tyre.temp_rl_in",
        "lrtempcm" | "tyretemprlmid" => "tyre.temp_rl_mid",
        "lrtempcr" | "tyretemprlout" => "tyre.temp_rl_out",
        "rrtempcl" | "tyretemprrin" => "tyre.temp_rr_in",
        "rrtempcm" | "tyretemprrmid" => "tyre.temp_rr_mid",
        "rrtempcr" | "tyretemprrout" => "tyre.temp_rr_out",
        "lfpressure" | "tyrepressfl" | "tirepressfl" => "tyre.press_fl",
        "rfpressure" | "tyrepressfr" | "tirepressfr" => "tyre.press_fr",
        "lrpressure" | "tyrepressrl" | "tirepressrl" => "tyre.press_rl",
        "rrpressure" | "tyrepressrr" | "tirepressrr" => "tyre.press_rr",
        "cfh" | "frontrideheight" | "rideheightf" => "aero.ride_height_f",
        "crh" | "rearrideheight" | "rideheightr" => "aero.ride_height_r",
        "aerobalance" | "aerobal" => "aero.balance_pct",
        "steeringwheelangle" => "driver.steering",
        "leanangle" | "rollangle" | "bankangle" | "bikeleanangle" => "bike.lean_angle",
        "forktravel" | "frontforktravel" | "forkpos" => "bike.fork_travel",
        "shocktravel" | "rearshocktravel" | "shockpos" => "bike.shock_travel",
        "tc" | "tcintervention" | "tractioncontrol" | "tccut" => "bike.tc_intervention",
        _ => return None,
    };

    CANONICAL_SPECS.iter().find(|spec| spec.id == canonical_id)
}
