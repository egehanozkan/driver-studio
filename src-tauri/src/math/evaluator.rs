use crate::math::ast::{BinOp, Expr, parse_expression};
use crate::math::resampler::resample_on_grid;
use crate::schema::canonical::{ChannelData, ChannelMeta, LapData, SessionData};
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum EvalError {
    #[error("Expression parse error: {0}")]
    Parse(String),
    #[error("Unknown channel referenced: {0}")]
    UnknownChannel(String),
    #[error("Invalid function call '{0}': {1}")]
    InvalidCall(String, String),
    #[error("Lap contains no reference time grid")]
    EmptyLap,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MathChannelSpec {
    pub id: String,
    pub name: String,
    pub unit: String,
    pub expression: String,
    pub description: String,
}

fn eval_expr(expr: &Expr, lap: &LapData, time_grid: &[f64]) -> Result<Vec<f64>, EvalError> {
    let n = time_grid.len();
    match expr {
        Expr::Number(val) => Ok(vec![*val; n]),
        Expr::Channel(name) => {
            let ch = lap
                .channels
                .get(name)
                .ok_or_else(|| EvalError::UnknownChannel(name.clone()))?;
            if ch.time_s.len() == n && ch.time_s[0] == time_grid[0] {
                Ok(ch.values.clone())
            } else {
                Ok(resample_on_grid(&ch.time_s, &ch.values, time_grid))
            }
        }
        Expr::Neg(inner) => Ok(eval_expr(inner, lap, time_grid)?.into_iter().map(|v| -v).collect()),
        Expr::Binary(op, lhs, rhs) => {
            let lv = eval_expr(lhs, lap, time_grid)?;
            let rv = eval_expr(rhs, lap, time_grid)?;
            let out = lv
                .iter()
                .zip(rv.iter())
                .map(|(&a, &b)| {
                    let v = match op {
                        BinOp::Add => a + b,
                        BinOp::Sub => a - b,
                        BinOp::Mul => a * b,
                        BinOp::Div => if b.abs() > 1e-12 { a / b } else { 0.0 },
                        BinOp::Pow => a.powf(b),
                        BinOp::Gt => if a > b { 1.0 } else { 0.0 },
                        BinOp::Lt => if a < b { 1.0 } else { 0.0 },
                        BinOp::Ge => if a >= b { 1.0 } else { 0.0 },
                        BinOp::Le => if a <= b { 1.0 } else { 0.0 },
                        BinOp::Eq => if (a - b).abs() < 1e-9 { 1.0 } else { 0.0 },
                        BinOp::Ne => if (a - b).abs() >= 1e-9 { 1.0 } else { 0.0 },
                    };
                    if v.is_finite() { v } else { 0.0 }
                })
                .collect();
            Ok(out)
        }
        Expr::Call(func, args) => match func.as_str() {
            "abs" if args.len() == 1 => {
                Ok(eval_expr(&args[0], lap, time_grid)?.into_iter().map(f64::abs).collect())
            }
            "sqrt" if args.len() == 1 => Ok(eval_expr(&args[0], lap, time_grid)?
                .into_iter()
                .map(|v| v.max(0.0).sqrt())
                .collect()),
            "min" if args.len() == 2 => {
                let a = eval_expr(&args[0], lap, time_grid)?;
                let b = eval_expr(&args[1], lap, time_grid)?;
                Ok(a.into_iter().zip(b).map(|(x, y)| x.min(y)).collect())
            }
            "max" if args.len() == 2 => {
                let a = eval_expr(&args[0], lap, time_grid)?;
                let b = eval_expr(&args[1], lap, time_grid)?;
                Ok(a.into_iter().zip(b).map(|(x, y)| x.max(y)).collect())
            }
            "clamp" if args.len() == 3 => {
                let x = eval_expr(&args[0], lap, time_grid)?;
                let lo = eval_expr(&args[1], lap, time_grid)?;
                let hi = eval_expr(&args[2], lap, time_grid)?;
                Ok(x.into_iter()
                    .zip(lo.into_iter().zip(hi))
                    .map(|(v, (l, h))| v.clamp(l, h))
                    .collect())
            }
            "if" if args.len() == 3 => {
                let c = eval_expr(&args[0], lap, time_grid)?;
                let t_val = eval_expr(&args[1], lap, time_grid)?;
                let f_val = eval_expr(&args[2], lap, time_grid)?;
                Ok(c.into_iter()
                    .zip(t_val.into_iter().zip(f_val))
                    .map(|(cond, (tv, fv))| if cond > 0.5 { tv } else { fv })
                    .collect())
            }
            "deriv" if args.len() == 1 => {
                let y = eval_expr(&args[0], lap, time_grid)?;
                let mut out = vec![0.0; n];
                for i in 1..n {
                    let dt = (time_grid[i] - time_grid[i - 1]).max(1e-6);
                    out[i] = (y[i] - y[i - 1]) / dt;
                }
                if n > 1 {
                    out[0] = out[1];
                }
                Ok(out)
            }
            "integ" if args.len() == 1 => {
                let y = eval_expr(&args[0], lap, time_grid)?;
                let mut out = vec![0.0; n];
                for i in 1..n {
                    let dt = (time_grid[i] - time_grid[i - 1]).max(0.0);
                    out[i] = out[i - 1] + 0.5 * (y[i] + y[i - 1]) * dt;
                }
                Ok(out)
            }
            "delay" if args.len() == 2 => {
                let y = eval_expr(&args[0], lap, time_grid)?;
                let shift_vec = eval_expr(&args[1], lap, time_grid)?;
                let shift = shift_vec.first().copied().unwrap_or(0.0).round() as isize;
                let mut out = vec![0.0; n];
                for i in 0..n {
                    let src = (i as isize - shift).clamp(0, (n.saturating_sub(1)) as isize) as usize;
                    out[i] = y[src];
                }
                Ok(out)
            }
            "lowpass" if args.len() == 2 => {
                let y = eval_expr(&args[0], lap, time_grid)?;
                let cutoff_hz = eval_expr(&args[1], lap, time_grid)?
                    .first()
                    .copied()
                    .unwrap_or(5.0)
                    .max(0.1);
                let mut out = vec![0.0; n];
                if n > 0 {
                    out[0] = y[0];
                    for i in 1..n {
                        let dt = (time_grid[i] - time_grid[i - 1]).max(1e-5);
                        let rc = 1.0 / (2.0 * PI * cutoff_hz);
                        let alpha = (dt / (rc + dt)).clamp(0.0, 1.0);
                        out[i] = out[i - 1] + alpha * (y[i] - out[i - 1]);
                    }
                }
                Ok(out)
            }
            "movavg" if args.len() == 2 => {
                let y = eval_expr(&args[0], lap, time_grid)?;
                let win = eval_expr(&args[1], lap, time_grid)?
                    .first()
                    .copied()
                    .unwrap_or(5.0)
                    .max(1.0)
                    .round() as usize;
                let mut out = vec![0.0; n];
                let mut sum = 0.0;
                for i in 0..n {
                    sum += y[i];
                    if i >= win {
                        sum -= y[i - win];
                    }
                    let count = (i + 1).min(win) as f64;
                    out[i] = sum / count;
                }
                Ok(out)
            }
            _ => Err(EvalError::InvalidCall(
                func.clone(),
                format!("unsupported function or wrong arg count ({})", args.len()),
            )),
        },
    }
}

/// Evaluate a math expression across a single lap and return `(time_s, distance_m, values)`.
pub fn evaluate_on_lap(expression: &str, lap: &LapData) -> Result<ChannelData, EvalError> {
    let ast = parse_expression(expression).map_err(|e| EvalError::Parse(e.to_string()))?;
    let ref_ch = lap
        .channels
        .get("vehicle.speed")
        .or_else(|| lap.channels.values().next())
        .ok_or(EvalError::EmptyLap)?;

    let values = eval_expr(&ast, lap, &ref_ch.time_s)?;
    Ok(ChannelData {
        time_s: ref_ch.time_s.clone(),
        distance_m: ref_ch.distance_m.clone(),
        values,
    })
}

/// Compute and attach a custom Math Channel across every lap in a session.
pub fn apply_math_channel_to_session(
    session: &mut SessionData,
    spec: &MathChannelSpec,
) -> Result<ChannelMeta, EvalError> {
    let mut min_v = f64::INFINITY;
    let mut max_v = f64::NEG_INFINITY;
    let mut sample_rate = 100.0;

    for lap in &mut session.laps {
        let ch = evaluate_on_lap(&spec.expression, lap)?;
        if ch.time_s.len() >= 2 && *ch.time_s.last().unwrap() > 0.0 {
            sample_rate = ((ch.time_s.len() - 1) as f64 / *ch.time_s.last().unwrap()).round();
        }
        for &v in &ch.values {
            if v < min_v { min_v = v; }
            if v > max_v { max_v = v; }
        }
        lap.channels.insert(spec.id.clone(), ch);
    }

    let meta = ChannelMeta {
        id: spec.id.clone(),
        name: spec.name.clone(),
        unit: spec.unit.clone(),
        sample_rate_hz: sample_rate,
        category: "Math Channel".to_string(),
        min_val: if min_v.is_finite() { min_v } else { 0.0 },
        max_val: if max_v.is_finite() { max_v } else { 0.0 },
    };

    session.summary.channels.retain(|c| c.id != meta.id);
    session.summary.channels.push(meta.clone());
    Ok(meta)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parsers::demo_imola::generate_imola_demo;
    use crate::schema::canonical::VehicleProfile;

    #[test]
    fn evaluates_combined_g_and_conditional_math() {
        let session = generate_imola_demo(VehicleProfile::GT3);
        let lap = &session.laps[1];
        let comb = evaluate_on_lap("sqrt(imu.lat_g^2 + imu.long_g^2)", lap).unwrap();
        assert!(comb.values.iter().any(|&v| v > 1.2));

        let gated = evaluate_on_lap("if(driver.throttle > 80, vehicle.speed, 0)", lap).unwrap();
        assert!(gated.values.iter().any(|&v| v == 0.0));
        assert!(gated.values.iter().any(|&v| v > 150.0));

        let vel = evaluate_on_lap("deriv(susp.pos_fl)", lap).unwrap();
        assert_eq!(vel.values.len(), lap.channels["vehicle.speed"].values.len());
    }
}
