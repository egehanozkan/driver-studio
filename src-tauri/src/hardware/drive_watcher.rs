use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// Telemetry session file automatically discovered on an external SD card or USB drive.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectedDriveSession {
    pub drive_letter: String,
    pub file_path: String,
    pub file_name: String,
    pub format: String,
    pub size_bytes: u64,
}

fn classify_extension(ext: &str) -> Option<&'static str> {
    match ext.to_ascii_lowercase().as_str() {
        "ld" => Some("MoTeC .ld"),
        "ldx" => Some("MoTeC .ldx"),
        "ibt" => Some("iRacing .ibt"),
        "csv" | "tsv" => Some("CSV / TSV"),
        "dbc" => Some("CAN .dbc"),
        _ => None,
    }
}

fn scan_dir(dir: &Path, drive_letter: &str, depth: usize, out: &mut Vec<DetectedDriveSession>) {
    if depth > 2 || out.len() >= 100 {
        return;
    }
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            let name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            // Skip system folders on removable media
            if matches!(name.as_str(), "system volume information" | "$recycle.bin") {
                continue;
            }
            scan_dir(&path, drive_letter, depth + 1, out);
        } else if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            if let Some(format) = classify_extension(ext) {
                let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
                let file_name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("unknown")
                    .to_string();
                out.push(DetectedDriveSession {
                    drive_letter: drive_letter.to_string(),
                    file_path: path.to_string_lossy().to_string(),
                    file_name,
                    format: format.to_string(),
                    size_bytes,
                });
            }
        }
    }
}

/// Scan mounted Windows secondary drives (`D:\`..`Z:\`) up to depth 2 for motorsport telemetry logs.
pub fn scan_removable_drives() -> Vec<DetectedDriveSession> {
    let mut found = Vec::new();
    for letter in b'D'..=b'Z' {
        let root_str = format!("{}:\\", letter as char);
        let root = PathBuf::from(&root_str);
        if root.exists() && root.is_dir() {
            scan_dir(&root, &root_str, 0, &mut found);
        }
    }
    found
}
