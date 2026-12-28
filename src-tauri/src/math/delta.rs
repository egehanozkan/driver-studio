use crate::math::resampler::resample_on_grid;
use crate::schema::canonical::LapData;

/// Compute distance-aligned Delta Time (`comp_time - ref_time` in seconds; positive = comparison lap is slower)
/// and Speed Delta (`comp_speed - ref_speed` in km/h) across `num_points` evenly spaced distance samples.
pub fn compute_distance_delta(
    ref_lap: &LapData,
    comp_lap: &LapData,
    num_points: usize,
) -> (Vec<f64>, Vec<f64>, Vec<f64>) {
    let ref_speed = match ref_lap.channels.get("vehicle.speed") {
        Some(ch) if !ch.distance_m.is_empty() => ch,
        _ => return (Vec::new(), Vec::new(), Vec::new()),
    };
    let comp_speed = match comp_lap.channels.get("vehicle.speed") {
        Some(ch) if !ch.distance_m.is_empty() => ch,
        _ => return (Vec::new(), Vec::new(), Vec::new()),
    };

    let ref_max_d = *ref_speed.distance_m.last().unwrap_or(&0.0);
    let comp_max_d = *comp_speed.distance_m.last().unwrap_or(&0.0);
    let max_d = ref_max_d.min(comp_max_d);
    if max_d <= 1.0 || num_points < 2 {
        return (Vec::new(), Vec::new(), Vec::new());
    }

    let grid_d: Vec<f64> = (0..num_points)
        .map(|i| max_d * (i as f64) / ((num_points - 1) as f64))
        .collect();

    let ref_t = resample_on_grid(&ref_speed.distance_m, &ref_speed.time_s, &grid_d);
    let comp_t = resample_on_grid(&comp_speed.distance_m, &comp_speed.time_s, &grid_d);
    let ref_v = resample_on_grid(&ref_speed.distance_m, &ref_speed.values, &grid_d);
    let comp_v = resample_on_grid(&comp_speed.distance_m, &comp_speed.values, &grid_d);

    let delta_time: Vec<f64> = comp_t.iter().zip(ref_t.iter()).map(|(c, r)| c - r).collect();
    let delta_speed: Vec<f64> = comp_v.iter().zip(ref_v.iter()).map(|(c, r)| c - r).collect();

    (grid_d, delta_time, delta_speed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parsers::demo_imola::generate_imola_demo;
    use crate::schema::canonical::VehicleProfile;

    #[test]
    fn self_delta_is_zero_and_slower_lap_positive() {
        let session = generate_imola_demo(VehicleProfile::GT3);
        let best_num = session.summary.best_lap_number.unwrap();
        let best_lap = session.laps.iter().find(|l| l.summary.lap_number == best_num).unwrap();
        let slower_lap = session
            .laps
            .iter()
            .find(|l| l.summary.lap_number != best_num && l.summary.lap_time_s > best_lap.summary.lap_time_s)
            .unwrap();

        let (d_self, dt_self, _) = compute_distance_delta(best_lap, best_lap, 500);
        assert_eq!(d_self.len(), 500);
        assert!(dt_self.iter().all(|&v| v.abs() < 1e-9));

        let (_, dt_slow, _) = compute_distance_delta(best_lap, slower_lap, 500);
        let end_delta = *dt_slow.last().unwrap();
        let expected_diff = slower_lap.summary.lap_time_s - best_lap.summary.lap_time_s;
        assert!((end_delta - expected_diff).abs() < 0.25);
    }
}
