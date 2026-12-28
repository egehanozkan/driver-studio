use crate::math::evaluator::MathChannelSpec;
use crate::parsers::dbc_parser::DbcDatabase;
use crate::schema::canonical::SessionData;
use std::collections::HashMap;
use std::sync::Mutex;

/// Thread-safe in-memory store for loaded telemetry sessions, CAN databases, and custom math channels.
#[derive(Default)]
pub struct TelemetryStore {
    pub sessions: Mutex<HashMap<String, SessionData>>,
    pub dbc_databases: Mutex<Vec<DbcDatabase>>,
    pub math_channels: Mutex<HashMap<String, Vec<MathChannelSpec>>>,
}
