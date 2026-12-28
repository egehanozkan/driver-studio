use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum DbcError {
    #[error("Failed to read DBC file: {0}")]
    Io(#[from] std::io::Error),
    #[error("No CAN messages (BO_) found in DBC file")]
    EmptyDatabase,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbcSignal {
    pub name: String,
    pub start_bit: u32,
    pub bit_length: u32,
    pub byte_order: String, // "Intel (LE)" | "Motorola (BE)"
    pub signed: bool,
    pub scale: f64,
    pub offset: f64,
    pub min_val: f64,
    pub max_val: f64,
    pub unit: String,
    pub receiver: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbcMessage {
    pub id_dec: u32,
    pub id_hex: String,
    pub name: String,
    pub dlc: u8,
    pub sender: String,
    pub signals: Vec<DbcSignal>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbcDatabase {
    pub name: String,
    pub source_path: String,
    pub messages: Vec<DbcMessage>,
}

fn parse_signal_line(line: &str) -> Option<DbcSignal> {
    // Format: SG_ <Name> : <StartBit>|<Length>@<ByteOrder><Sign> (<Scale>,<Offset>) [<Min>|<Max>] "<Unit>" <Receiver>
    let rest = line.trim().strip_prefix("SG_ ")?;
    let (name_part, after_colon) = rest.split_once(':')?;
    let name = name_part.trim().to_string();
    let after = after_colon.trim();

    let (bit_spec, after_bits) = after.split_once(' ')?;
    let (start_s, len_order) = bit_spec.split_once('|')?;
    let (len_s, order_sign) = len_order.split_once('@')?;
    let start_bit = start_s.trim().parse::<u32>().ok()?;
    let bit_length = len_s.trim().parse::<u32>().ok()?;
    let byte_order = if order_sign.starts_with('0') {
        "Motorola (BE)".to_string()
    } else {
        "Intel (LE)".to_string()
    };
    let signed = order_sign.ends_with('-');

    let (scale_part, after_scale) = after_bits.trim().strip_prefix('(')?.split_once(')')?;
    let (scale_s, offset_s) = scale_part.split_once(',')?;
    let scale = scale_s.trim().parse::<f64>().unwrap_or(1.0);
    let offset = offset_s.trim().parse::<f64>().unwrap_or(0.0);

    let (range_part, after_range) = after_scale.trim().strip_prefix('[')?.split_once(']')?;
    let (min_s, max_s) = range_part.split_once('|')?;
    let min_val = min_s.trim().parse::<f64>().unwrap_or(0.0);
    let max_val = max_s.trim().parse::<f64>().unwrap_or(0.0);

    let after_quote = after_range.trim().strip_prefix('"')?;
    let (unit_part, receiver_part) = after_quote.split_once('"')?;
    let unit = unit_part.to_string();
    let receiver = receiver_part.trim().to_string();

    Some(DbcSignal {
        name,
        start_bit,
        bit_length,
        byte_order,
        signed,
        scale,
        offset,
        min_val,
        max_val,
        unit,
        receiver,
    })
}

/// Parse a standard Vector CAN `.dbc` text database.
pub fn parse_dbc_str(content: &str, name: &str, source_path: &str) -> Result<DbcDatabase, DbcError> {
    let mut messages: Vec<DbcMessage> = Vec::new();
    let mut current: Option<DbcMessage> = None;

    for raw_line in content.lines() {
        let line = raw_line.trim();
        if let Some(rest) = line.strip_prefix("BO_ ") {
            if let Some(msg) = current.take() {
                messages.push(msg);
            }
            let parts: Vec<&str> = rest.split_whitespace().collect();
            if parts.len() >= 4 {
                if let Ok(id_dec) = parts[0].parse::<u32>() {
                    let msg_name = parts[1].trim_end_matches(':').to_string();
                    let dlc = parts[2].parse::<u8>().unwrap_or(8);
                    let sender = parts[3].to_string();
                    current = Some(DbcMessage {
                        id_dec,
                        id_hex: format!("0x{:03X}", id_dec),
                        name: msg_name,
                        dlc,
                        sender,
                        signals: Vec::new(),
                    });
                }
            }
        } else if line.starts_with("SG_ ") {
            if let (Some(msg), Some(sig)) = (current.as_mut(), parse_signal_line(line)) {
                msg.signals.push(sig);
            }
        }
    }

    if let Some(msg) = current {
        messages.push(msg);
    }

    if messages.is_empty() {
        return Err(DbcError::EmptyDatabase);
    }

    Ok(DbcDatabase {
        name: name.to_string(),
        source_path: source_path.to_string(),
        messages,
    })
}

pub fn parse_dbc_file(path: &Path) -> Result<DbcDatabase, DbcError> {
    let content = fs::read_to_string(path)?;
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("CAN Database");
    parse_dbc_str(&content, name, &path.to_string_lossy())
}

/// Built-in FIA GT3 / Formula motorsport CAN DBC sample for instant inspection.
pub fn generate_demo_dbc() -> DbcDatabase {
    let sample = r#"
BO_ 256 ENGINE_FAST_1: 8 ECU
 SG_ Engine_RPM : 0|16@1+ (0.25,0) [0|16000] "rpm" LOGGER,DASH
 SG_ Throttle_Pos : 16|16@1+ (0.01,0) [0|100] "%" LOGGER,ABS
 SG_ Gear_Selected : 32|8@1+ (1,0) [0|8] "-" LOGGER,DASH
 SG_ Oil_Pressure : 40|16@1+ (0.01,0) [0|12] "bar" LOGGER,ECU

BO_ 512 BRAKE_CHASSIS_1: 8 ABS_UNIT
 SG_ Brake_Pres_Front : 0|16@1+ (0.05,0) [0|200] "bar" LOGGER,ECU
 SG_ Brake_Pres_Rear : 16|16@1+ (0.05,0) [0|200] "bar" LOGGER,ECU
 SG_ Steering_Angle : 32|16@1- (0.1,0) [-720|720] "deg" LOGGER,ABS
 SG_ ABS_Active : 48|8@1+ (1,0) [0|1] "-" LOGGER,DASH

BO_ 768 IMU_6DOF: 8 IMU_BOX
 SG_ Acc_Lat_G : 0|16@1- (0.001,0) [-6|6] "g" LOGGER,ECU
 SG_ Acc_Long_G : 16|16@1- (0.001,0) [-6|6] "g" LOGGER,ECU
 SG_ Yaw_Rate : 32|16@1- (0.01,0) [-250|250] "deg/s" LOGGER,ABS

BO_ 1024 WHEEL_SPEEDS: 8 ABS_UNIT
 SG_ WheelSpeed_FL : 0|16@1+ (0.01,0) [0|360] "km/h" LOGGER,ECU
 SG_ WheelSpeed_FR : 16|16@1+ (0.01,0) [0|360] "km/h" LOGGER,ECU
 SG_ WheelSpeed_RL : 32|16@1+ (0.01,0) [0|360] "km/h" LOGGER,ECU
 SG_ WheelSpeed_RR : 48|16@1+ (0.01,0) [0|360] "km/h" LOGGER,ECU
"#;
    parse_dbc_str(sample, "FIA GT3 / Formula Reference Bus", "built-in://gt3-reference.dbc")
        .expect("built-in demo DBC must parse cleanly")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_demo_dbc_messages_and_signals() {
        let db = generate_demo_dbc();
        assert_eq!(db.messages.len(), 4);
        assert_eq!(db.messages[0].id_hex, "0x100");
        assert_eq!(db.messages[0].signals[0].name, "Engine_RPM");
        assert!((db.messages[0].signals[0].scale - 0.25).abs() < 1e-9);
    }
}
