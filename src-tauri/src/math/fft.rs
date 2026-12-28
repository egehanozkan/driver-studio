use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FftSpectrumData {
    pub channel_id: String,
    pub sample_rate_hz: f64,
    pub freq_hz: Vec<f64>,
    pub magnitude: Vec<f64>,
    pub dominant_hz: f64,
}

/// Iterative in-place radix-2 Cooley-Tukey FFT.
fn fft_radix2(re: &mut [f64], im: &mut [f64]) {
    let n = re.len();
    let mut j = 0usize;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }

    let mut len = 2usize;
    while len <= n {
        let ang = -2.0 * PI / (len as f64);
        let wlen_re = ang.cos();
        let wlen_im = ang.sin();
        let half = len >> 1;

        for i in (0..n).step_by(len) {
            let mut w_re = 1.0_f64;
            let mut w_im = 0.0_f64;
            for k in 0..half {
                let u_re = re[i + k];
                let u_im = im[i + k];
                let v_re = re[i + k + half] * w_re - im[i + k + half] * w_im;
                let v_im = re[i + k + half] * w_im + im[i + k + half] * w_re;
                re[i + k] = u_re + v_re;
                im[i + k] = u_im + v_im;
                re[i + k + half] = u_re - v_re;
                im[i + k + half] = u_im - v_im;

                let next_w_re = w_re * wlen_re - w_im * wlen_im;
                w_im = w_re * wlen_im + w_im * wlen_re;
                w_re = next_w_re;
            }
        }
        len <<= 1;
    }
}

/// Compute single-sided Hann-windowed FFT amplitude spectrum (DC removed) for suspension/vibration analysis.
pub fn compute_fft_spectrum(channel_id: &str, values: &[f64], sample_rate_hz: f64) -> FftSpectrumData {
    let raw_n = values.len().min(4096);
    if raw_n < 16 || sample_rate_hz <= 0.0 {
        return FftSpectrumData {
            channel_id: channel_id.to_string(),
            sample_rate_hz,
            freq_hz: Vec::new(),
            magnitude: Vec::new(),
            dominant_hz: 0.0,
        };
    }

    // Power-of-two FFT length
    let mut n = 1usize;
    while n * 2 <= raw_n {
        n *= 2;
    }

    let mean = values[..n].iter().sum::<f64>() / (n as f64);
    let mut re = vec![0.0_f64; n];
    let mut im = vec![0.0_f64; n];

    for i in 0..n {
        let hann = 0.5 * (1.0 - (2.0 * PI * i as f64 / (n - 1) as f64).cos());
        re[i] = (values[i] - mean) * hann;
    }

    fft_radix2(&mut re, &mut im);

    let bins = n / 2;
    let mut freq_hz = Vec::with_capacity(bins);
    let mut magnitude = Vec::with_capacity(bins);
    let mut dominant_hz = 0.0_f64;
    let mut peak_mag = 0.0_f64;

    let norm = 2.0 / (n as f64);
    for k in 1..bins {
        let f = k as f64 * sample_rate_hz / (n as f64);
        let mag = (re[k].hypot(im[k])) * norm;
        freq_hz.push(f);
        magnitude.push(mag);
        if mag > peak_mag {
            peak_mag = mag;
            dominant_hz = f;
        }
    }

    FftSpectrumData {
        channel_id: channel_id.to_string(),
        sample_rate_hz,
        freq_hz,
        magnitude,
        dominant_hz,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_known_sine_frequency() {
        let fs = 100.0;
        let target_f = 12.5;
        let signal: Vec<f64> = (0..512)
            .map(|i| (2.0 * PI * target_f * (i as f64) / fs).sin())
            .collect();
        let spec = compute_fft_spectrum("test.vib", &signal, fs);
        assert!((spec.dominant_hz - target_f).abs() < 0.6);
    }
}
