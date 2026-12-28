use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// Offline local LLM (llama.cpp GGUF) readiness status.
/// Tier 2 only receives channel schema + AST grammar (never raw team telemetry).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LlamaStatus {
    pub available: bool,
    pub model_name: String,
    pub model_path: String,
    pub note: String,
}

pub fn check_local_llama_status() -> LlamaStatus {
    let default_dir = dirs_path();
    let candidate = default_dir.join("qwen2.5-3b-instruct-q4_k_m.gguf");
    let available = candidate.exists();
    LlamaStatus {
        available,
        model_name: "Qwen2.5-3B-Instruct (Q4_K_M GGUF)".to_string(),
        model_path: candidate.to_string_lossy().to_string(),
        note: if available {
            "Local GGUF model detected. Ready for free-form offline motorsport queries.".to_string()
        } else {
            "Tier 1 instant offline engine is active (0 GB). Optional Tier 2 GGUF model can be placed at the path above for free-form queries.".to_string()
        },
    }
}

fn dirs_path() -> PathBuf {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("DriverStudio")
        .join("models")
}
