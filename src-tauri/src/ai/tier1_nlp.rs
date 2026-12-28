use crate::math::evaluator::MathChannelSpec;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopilotResponse {
    pub tier: String,
    pub intent: String,
    pub summary: String,
    pub formula: Option<String>,
    pub channel_name: Option<String>,
    pub unit: Option<String>,
    pub action_type: String, // "create_math_channel" | "open_fft" | "show_events" | "switch_worksheet" | "info"
    pub created_channel_id: Option<String>,
    pub target_worksheet: Option<String>,
    pub soft_events_count: Option<usize>,
}

/// Deterministic zero-download Tier 1 Motorsport NLP translator (<5 ms, 100% offline).
/// Maps natural-language engineering requests into validated Math Channel AST expressions or UI actions.
pub fn interpret_prompt_tier1(prompt: &str, available_channels: &[String]) -> (CopilotResponse, Option<MathChannelSpec>) {
    let lower = prompt.trim().to_ascii_lowercase();
    let has = |cid: &str| available_channels.iter().any(|c| c == cid);

    // Explicit formula input: "formula: <expr>"
    if let Some(idx) = lower.find("formula:") {
        let expr = prompt[idx + 8..].trim().to_string();
        let spec = MathChannelSpec {
            id: format!("math.custom_{}", expr.len()),
            name: "Custom Math Channel".to_string(),
            unit: "-".to_string(),
            expression: expr.clone(),
            description: "User-supplied explicit formula expression".to_string(),
        };
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Explicit Formula Evaluation".to_string(),
                summary: "Compiled your explicit math expression into a deterministic Rust AST channel.".to_string(),
                formula: Some(expr),
                channel_name: Some(spec.name.clone()),
                unit: Some(spec.unit.clone()),
                action_type: "create_math_channel".to_string(),
                created_channel_id: Some(spec.id.clone()),
                target_worksheet: None,
                soft_events_count: None,
            },
            Some(spec),
        );
    }

    // Combined G / Friction circle magnitude
    if (lower.contains("combined") && lower.contains('g'))
        || lower.contains("total g")
        || lower.contains("friction")
        || lower.contains("g-g")
    {
        let expr = "sqrt(imu.lat_g^2 + imu.long_g^2)".to_string();
        let spec = MathChannelSpec {
            id: "math.combined_g".to_string(),
            name: "Combined G-Force".to_string(),
            unit: "g".to_string(),
            expression: expr.clone(),
            description: "Resultant tyre grip vector magnitude sqrt(lat_g^2 + long_g^2)".to_string(),
        };
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Combined Grip Vector".to_string(),
                summary: "Created Combined G-Force math channel and pinned it to the active worksheet.".to_string(),
                formula: Some(expr),
                channel_name: Some(spec.name.clone()),
                unit: Some(spec.unit.clone()),
                action_type: "create_math_channel".to_string(),
                created_channel_id: Some(spec.id.clone()),
                target_worksheet: None,
                soft_events_count: None,
            },
            Some(spec),
        );
    }

    // Damper velocity (derivative of suspension position or front fork travel)
    if lower.contains("damper vel") || lower.contains("shock vel") || lower.contains("fork vel") {
        let src = if has("susp.pos_fl") {
            ("susp.pos_fl", "Damper Velocity FL", "math.damper_vel_fl")
        } else {
            ("bike.fork_travel", "Front Fork Velocity", "math.fork_vel")
        };
        let expr = format!("deriv({})", src.0);
        let spec = MathChannelSpec {
            id: src.2.to_string(),
            name: src.1.to_string(),
            unit: "mm/s".to_string(),
            expression: expr.clone(),
            description: "Time derivative of suspension travel for bump/rebound analysis".to_string(),
        };
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Damper Velocity Derivation".to_string(),
                summary: format!("Computed {} via deriv({}) and pinned it to Analyze.", src.1, src.0),
                formula: Some(expr),
                channel_name: Some(spec.name.clone()),
                unit: Some(spec.unit.clone()),
                action_type: "create_math_channel".to_string(),
                created_channel_id: Some(spec.id.clone()),
                target_worksheet: None,
                soft_events_count: None,
            },
            Some(spec),
        );
    }

    // Low-pass filtered speed or brake trace
    if lower.contains("lowpass") || lower.contains("low-pass") || lower.contains("smooth") || lower.contains("filter") {
        let target_ch = if lower.contains("brake") {
            ("driver.brake_pressure_front", "Brake Pressure (Filtered)", "bar", "math.brake_lp")
        } else if lower.contains("steer") {
            ("driver.steering", "Steering Angle (Filtered)", "deg", "math.steer_lp")
        } else if lower.contains("susp") || lower.contains("damper") {
            ("susp.pos_fl", "Damper Pos FL (Filtered)", "mm", "math.susp_lp")
        } else {
            ("vehicle.speed", "Vehicle Speed (Filtered)", "km/h", "math.speed_lp")
        };
        let expr = format!("lowpass({}, 4)", target_ch.0);
        let spec = MathChannelSpec {
            id: target_ch.3.to_string(),
            name: target_ch.1.to_string(),
            unit: target_ch.2.to_string(),
            expression: expr.clone(),
            description: "4 Hz first-order low-pass noise reduction filter".to_string(),
        };
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Signal Smoothing Filter".to_string(),
                summary: format!("Applied 4 Hz low-pass filter to {} and pinned the channel.", target_ch.0),
                formula: Some(expr),
                channel_name: Some(spec.name.clone()),
                unit: Some(spec.unit.clone()),
                action_type: "create_math_channel".to_string(),
                created_channel_id: Some(spec.id.clone()),
                target_worksheet: None,
                soft_events_count: None,
            },
            Some(spec),
        );
    }

    // Conditional throttle > 80% speed / brake-throttle overlap
    if lower.contains("overlap") || (lower.contains("throttle") && lower.contains("brake")) {
        let expr = "if(driver.brake_pressure_front > 5, driver.throttle, 0)".to_string();
        let spec = MathChannelSpec {
            id: "math.brake_throttle_overlap".to_string(),
            name: "Brake/Throttle Overlap".to_string(),
            unit: "%".to_string(),
            expression: expr.clone(),
            description: "Flags simultaneous braking (>5 bar) and throttle application".to_string(),
        };
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Trail Braking / Overlap Detection".to_string(),
                summary: "Created Brake/Throttle Overlap math channel to inspect pedal overlap.".to_string(),
                formula: Some(expr),
                channel_name: Some(spec.name.clone()),
                unit: Some(spec.unit.clone()),
                action_type: "create_math_channel".to_string(),
                created_channel_id: Some(spec.id.clone()),
                target_worksheet: None,
                soft_events_count: None,
            },
            Some(spec),
        );
    }

    // Full throttle gated speed
    if lower.contains("throttle") && (lower.contains("80") || lower.contains("90") || lower.contains("full") || lower.contains("speed")) {
        let expr = "if(driver.throttle > 80, vehicle.speed, 0)".to_string();
        let spec = MathChannelSpec {
            id: "math.speed_high_throttle".to_string(),
            name: "Speed (Throttle > 80%)".to_string(),
            unit: "km/h".to_string(),
            expression: expr.clone(),
            description: "Vehicle speed gated to full-power acceleration windows".to_string(),
        };
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Conditional Speed Gating".to_string(),
                summary: "Created gated speed channel active when throttle exceeds 80%.".to_string(),
                formula: Some(expr),
                channel_name: Some(spec.name.clone()),
                unit: Some(spec.unit.clone()),
                action_type: "create_math_channel".to_string(),
                created_channel_id: Some(spec.id.clone()),
                target_worksheet: None,
                soft_events_count: None,
            },
            Some(spec),
        );
    }

    // FFT / Vibration spectrum
    if lower.contains("fft") || lower.contains("frequency") || lower.contains("vibration") || lower.contains("resonance") {
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Open Frequency Spectrum (FFT)".to_string(),
                summary: "Switched to the Frequency (FFT) & Soft Events worksheet for resonance analysis.".to_string(),
                formula: None,
                channel_name: None,
                unit: None,
                action_type: "open_fft".to_string(),
                created_channel_id: None,
                target_worksheet: Some("fft-events".to_string()),
                soft_events_count: None,
            },
            None,
        );
    }

    // Soft Events request
    if lower.contains("event") || lower.contains("alarm") || lower.contains("lock-up") || lower.contains("lockup") || lower.contains("heavy braking") {
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Detect Soft Events".to_string(),
                summary: "Running rule-based Soft Events detector on the active lap.".to_string(),
                formula: Some("driver.brake_pressure_front > 70".to_string()),
                channel_name: None,
                unit: None,
                action_type: "show_events".to_string(),
                created_channel_id: None,
                target_worksheet: Some("fft-events".to_string()),
                soft_events_count: None,
            },
            None,
        );
    }

    // Braking effort / power proxy
    if lower.contains("brake") && (lower.contains("power") || lower.contains("energy") || lower.contains("work")) {
        let expr = "driver.brake_pressure_front * vehicle.speed".to_string();
        let spec = MathChannelSpec {
            id: "math.braking_power_idx".to_string(),
            name: "Braking Power Index".to_string(),
            unit: "bar·km/h".to_string(),
            expression: expr.clone(),
            description: "Thermal braking load proxy (front brake pressure × speed)".to_string(),
        };
        return (
            CopilotResponse {
                tier: "Tier 1 (Instant Offline Engine)".to_string(),
                intent: "Braking Energy Proxy".to_string(),
                summary: "Created Braking Power Index channel to compare thermal load in braking zones.".to_string(),
                formula: Some(expr),
                channel_name: Some(spec.name.clone()),
                unit: Some(spec.unit.clone()),
                action_type: "create_math_channel".to_string(),
                created_channel_id: Some(spec.id.clone()),
                target_worksheet: None,
                soft_events_count: None,
            },
            Some(spec),
        );
    }

    // Fallback guidance
    (
        CopilotResponse {
            tier: "Tier 1 (Instant Offline Engine)".to_string(),
            intent: "Prompt Help".to_string(),
            summary: "Try: 'combined G force', 'damper velocity', 'lowpass filter brake', 'brake throttle overlap', 'FFT vibration', or explicit 'formula: abs(imu.lat_g) * 10'.".to_string(),
            formula: None,
            channel_name: None,
            unit: None,
            action_type: "info".to_string(),
            created_channel_id: None,
            target_worksheet: None,
            soft_events_count: None,
        },
        None,
    )
}
