/// Linearly resample a monotonically increasing series `(src_x, src_y)` onto `target_x`.
/// Out-of-bounds targets are clamped to the nearest endpoint value.
pub fn resample_on_grid(src_x: &[f64], src_y: &[f64], target_x: &[f64]) -> Vec<f64> {
    let n = src_x.len().min(src_y.len());
    if n == 0 {
        return vec![0.0; target_x.len()];
    }
    if n == 1 {
        return vec![src_y[0]; target_x.len()];
    }

    let mut out = Vec::with_capacity(target_x.len());
    let mut i = 0usize;

    for &tx in target_x {
        if tx <= src_x[0] {
            out.push(src_y[0]);
            continue;
        }
        if tx >= src_x[n - 1] {
            out.push(src_y[n - 1]);
            continue;
        }

        // Advance pointer monotonically; if target_x is non-monotonic, fall back to binary search.
        if i > 0 && src_x[i] > tx {
            i = src_x[..n].partition_point(|&x| x <= tx).saturating_sub(1);
        }
        while i + 1 < n && src_x[i + 1] < tx {
            i += 1;
        }

        let x0 = src_x[i];
        let x1 = src_x[i + 1];
        let dx = x1 - x0;
        if dx <= 1e-12 {
            out.push(src_y[i]);
        } else {
            let t = (tx - x0) / dx;
            out.push(src_y[i] + t * (src_y[i + 1] - src_y[i]));
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aligns_heterogeneous_rates_linearly() {
        // 20 Hz coarse signal -> 100 Hz grid
        let src_x = vec![0.0, 0.05, 0.10, 0.15];
        let src_y = vec![0.0, 10.0, 20.0, 5.0];
        let target_x = vec![0.0, 0.025, 0.05, 0.075, 0.10, 0.125, 0.15];
        let res = resample_on_grid(&src_x, &src_y, &target_x);
        assert!((res[1] - 5.0).abs() < 1e-9);
        assert!((res[3] - 15.0).abs() < 1e-9);
        assert!((res[5] - 12.5).abs() < 1e-9);
    }

    #[test]
    fn clamps_out_of_bounds_points() {
        let src_x = vec![10.0, 20.0];
        let src_y = vec![100.0, 200.0];
        let target_x = vec![0.0, 15.0, 30.0];
        let res = resample_on_grid(&src_x, &src_y, &target_x);
        assert_eq!(res, vec![100.0, 150.0, 200.0]);
    }
}
