/// Largest-Triangle-Three-Buckets (LTTB) downsampling that preserves visual peaks and valleys.
/// Returns the selected sample indices in ascending order.
pub fn lttb_indices(x: &[f64], y: &[f64], threshold: usize) -> Vec<usize> {
    let n = x.len().min(y.len());
    if n == 0 {
        return Vec::new();
    }
    if threshold >= n || threshold <= 2 {
        return (0..n).collect();
    }

    let mut sampled = Vec::with_capacity(threshold);
    sampled.push(0);

    let every = (n - 2) as f64 / (threshold - 2) as f64;
    let mut a = 0usize;

    for i in 0..(threshold - 2) {
        // Compute average point in the next bucket
        let avg_range_start = (((i + 1) as f64 * every) as usize + 1).min(n - 1);
        let avg_range_end = (((i + 2) as f64 * every) as usize + 1).min(n);

        let mut avg_x = 0.0;
        let mut avg_y = 0.0;
        let avg_len = (avg_range_end.saturating_sub(avg_range_start)).max(1) as f64;

        for idx in avg_range_start..avg_range_end {
            avg_x += x[idx];
            avg_y += y[idx];
        }
        avg_x /= avg_len;
        avg_y /= avg_len;

        // Find point in current bucket forming largest triangle area
        let range_offs = ((i as f64 * every) as usize + 1).min(n - 1);
        let range_to = (((i + 1) as f64 * every) as usize + 1).min(n - 1);

        let point_ax = x[a];
        let point_ay = y[a];

        let mut max_area = -1.0;
        let mut next_a = range_offs;

        for idx in range_offs..range_to {
            let area = ((point_ax - avg_x) * (y[idx] - point_ay)
                - (point_ax - x[idx]) * (avg_y - point_ay))
                .abs()
                * 0.5;
            if area > max_area {
                max_area = area;
                next_a = idx;
            }
        }

        sampled.push(next_a);
        a = next_a;
    }

    sampled.push(n - 1);
    sampled
}

/// Convenience wrapper returning downsampled `(x, y)` vectors.
pub fn lttb_downsample(x: &[f64], y: &[f64], threshold: usize) -> (Vec<f64>, Vec<f64>) {
    let indices = lttb_indices(x, y, threshold);
    let mut ox = Vec::with_capacity(indices.len());
    let mut oy = Vec::with_capacity(indices.len());
    for idx in indices {
        ox.push(x[idx]);
        oy.push(y[idx]);
    }
    (ox, oy)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_length_and_sharp_peak() {
        let n = 5000;
        let x: Vec<f64> = (0..n).map(|i| i as f64).collect();
        let mut y = vec![10.0; n];
        y[1234] = 250.0;
        y[3456] = -80.0;

        let (dx, dy) = lttb_downsample(&x, &y, 300);
        assert_eq!(dx.len(), 300);
        assert_eq!(dy.len(), 300);
        assert!(dy.iter().any(|&v| (v - 250.0).abs() < 1e-6));
        assert!(dy.iter().any(|&v| (v - (-80.0)).abs() < 1e-6));
    }
}
