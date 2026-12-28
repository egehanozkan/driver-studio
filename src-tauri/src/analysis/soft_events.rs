use crate::math::evaluator::evaluate_on_lap;
use crate::schema::canonical::LapData;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SoftEventRule {
    pub name: String,
    pub category: String,
    pub condition_expr: String,
    pub peak_channel: String,
    pub unit: String,
    pub min_duration_s: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SoftEventHit {
    pub rule_name: String,
    pub category: String,
    pub start_distance_m: f64,
    pub end_distance_m: f64,
    pub start_time_s: f64,
    pub duration_s: f64,
    pub peak_value: f64,
    pub unit: String,
}

pub fn default_soft_event_rules() -> Vec<SoftEventRule> {
    vec![
        SoftEventRule {
            name: "Heavy Braking Zone".to_string(),
            category: "Braking".to_string(),
            condition_expr: "driver.brake_pressure_front > 70".to_string(),
            peak_channel: "driver.brake_pressure_front".to_string(),
            unit: "bar".to_string(),
            min_duration_s: 0.35,
        },
        SoftEventRule {
            name: "High Lateral Load".to_string(),
            category: "Dynamics".to_string(),
            condition_expr: "abs(imu.lat_g) > 1.55".to_string(),
            peak_channel: "imu.lat_g".to_string(),
            unit: "g".to_string(),
            min_duration_s: 0.25,
        },
        SoftEventRule {
            name: "TC Intervention".to_string(),
            category: "Electronics".to_string(),
            condition_expr: "bike.tc_intervention > 10".to_string(),
            peak_channel: "bike.tc_intervention".to_string(),
            unit: "%".to_string(),
            min_duration_s: 0.15,
        },
        SoftEventRule {
            name: "Extreme Lean Angle".to_string(),
            category: "Rider".to_string(),
            condition_expr: "abs(bike.lean_angle) > 48".to_string(),
            peak_channel: "bike.lean_angle".to_string(),
            unit: "deg".to_string(),
            min_duration_s: 0.2,
        },
        SoftEventRule {
            name: "Full Throttle Straight".to_string(),
            category: "Powertrain".to_string(),
            condition_expr: "driver.throttle > 95".to_string(),
            peak_channel: "vehicle.speed".to_string(),
            unit: "km/h".to_string(),
            min_duration_s: 1.5,
        },
    ]
}

/// Evaluate rule-based Soft Events across a lap (Cosworth Pi Toolbox-style event capture).
pub fn detect_soft_events(lap: &LapData, extra_rule: Option<SoftEventRule>) -> Vec<SoftEventHit> {
    let mut rules = default_soft_event_rules();
    if let Some(custom) = extra_rule {
        rules.insert(0, custom);
    }

    let mut hits = Vec::new();
    for rule in rules {
        let mask = match evaluate_on_lap(&rule.condition_expr, lap) {
            Ok(ch) => ch,
            Err(_) => continue,
        };
        let peak_src = lap.channels.get(&rule.peak_channel);
        let n = mask.values.len();

        let mut in_event = false;
        let mut start_idx = 0usize;
        let mut peak_val = 0.0_f64;

        for i in 0..=n {
            let active = i < n && mask.values[i] > 0.5;
            if active && !in_event {
                in_event = true;
                start_idx = i;
                peak_val = 0.0;
            }
            if active {
                if let Some(p) = peak_src {
                    let v = p.values.get(i).copied().unwrap_or(0.0).abs();
                    if v > peak_val {
                        peak_val = v;
                    }
                }
            }
            if !active && in_event {
                let end_idx = i.saturating_sub(1);
                let dur = mask.time_s[end_idx] - mask.time_s[start_idx];
                if dur >= rule.min_duration_s {
                    hits.push(SoftEventHit {
                        rule_name: rule.name.clone(),
                        category: rule.category.clone(),
                        start_distance_m: mask.distance_m[start_idx],
                        end_distance_m: mask.distance_m[end_idx],
                        start_time_s: mask.time_s[start_idx],
                        duration_s: dur,
                        peak_value: peak_val,
                        unit: rule.unit.clone(),
                    });
                }
                in_event = false;
            }
        }
    }

    hits.sort_by(|a, b| a.start_distance_m.total_cmp(&b.start_distance_m));
    hits
}
