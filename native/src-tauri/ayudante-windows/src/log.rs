//! Logging for StarSeed Ayudante Windows Service
//!
//! Writes to %ProgramData%\StarSeed OS\ayudante.log with rotation.

use std::fs::{self, File, OpenOptions};
use std::io::{Write, BufWriter};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tracing::{error, info};

const LOG_DIR: &str = r"C:\ProgramData\StarSeed OS";
const LOG_FILE: &str = "ayudante.log";
const MAX_LOG_SIZE: u64 = 10 * 1024 * 1024; // 10 MB
const MAX_LOG_FILES: u32 = 5;

pub struct AyudanteLog {
    writer: Arc<Mutex<BufWriter<File>>>,
    current_size: Arc<Mutex<u64>>,
    log_path: PathBuf,
}

impl AyudanteLog {
    pub fn new() -> Result<Self, Box<dyn std::error::Error>> {
        let log_dir = Path::new(LOG_DIR);
        if !log_dir.exists() {
            fs::create_dir_all(log_dir)?;
        }

        let log_path = log_dir.join(LOG_FILE);
        
        // Open or create log file
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)?;
        
        let current_size = file.metadata()?.len();
        let writer = Arc::new(Mutex::new(BufWriter::new(file)));
        
        Ok(Self {
            writer,
            current_size: Arc::new(Mutex::new(current_size)),
            log_path,
        })
    }

    /// Log an order execution (time, order, result, client SID)
    pub fn log_order(&self, orden: &str, sid_cliente: &str, resultado: &str, exito: bool) {
        let timestamp = current_timestamp();
        let entry = format!(
            "{{\"t\":\"{}\",\"orden\":\"{}\",\"sid\":\"{}\",\"resultado\":\"{}\",\"exito\":{}}}\n",
            timestamp, escape_json(orden), escape_json(sid_cliente), escape_json(resultado), exito
        );

        if let Err(e) = self.write_entry(&entry) {
            error!("Failed to write log entry: {}", e);
        }

        // Check rotation
        self.rotate_if_needed();
    }

    /// Log a generic event
    pub fn log_event(&self, evento: &str, detalle: &str) {
        let timestamp = current_timestamp();
        let entry = format!(
            "{{\"t\":\"{}\",\"evento\":\"{}\",\"detalle\":\"{}\"}}\n",
            timestamp, escape_json(evento), escape_json(detalle)
        );

        if let Err(e) = self.write_entry(&entry) {
            error!("Failed to write log entry: {}", e);
        }

        self.rotate_if_needed();
    }

    fn write_entry(&self, entry: &str) -> Result<(), std::io::Error> {
        let mut writer = self.writer.lock().unwrap();
        writer.write_all(entry.as_bytes())?;
        writer.flush()?;
        
        let mut size = self.current_size.lock().unwrap();
        *size += entry.len() as u64;
        
        Ok(())
    }

    fn rotate_if_needed(&self) {
        let size = *self.current_size.lock().unwrap();
        if size >= MAX_LOG_SIZE {
            if let Err(e) = self.rotate() {
                error!("Log rotation failed: {}", e);
            }
        }
    }

    fn rotate(&self) -> Result<(), std::io::Error> {
        // Close current writer
        {
            let mut writer = self.writer.lock().unwrap();
            writer.flush()?;
        }

        // Rotate existing files
        for i in (1..MAX_LOG_FILES).rev() {
            let old = self.log_path.with_extension(format!("log.{}", i));
            let new = self.log_path.with_extension(format!("log.{}", i + 1));
            if old.exists() {
                if new.exists() {
                    fs::remove_file(&new)?;
                }
                fs::rename(&old, &new)?;
            }
        }

        // Move current to .1
        let rotated = self.log_path.with_extension("log.1");
        if rotated.exists() {
            fs::remove_file(&rotated)?;
        }
        fs::rename(&self.log_path, &rotated)?;

        // Create new log file
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.log_path)?;
        
        *self.writer.lock().unwrap() = BufWriter::new(file);
        *self.current_size.lock().unwrap() = 0;

        info!("Log rotated");
        Ok(())
    }
}

fn current_timestamp() -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let secs = now.as_secs();
    let millis = now.subsec_millis();
    
    // Format as ISO 8601 with milliseconds
    let datetime = chrono::DateTime::<chrono::Utc>::from_timestamp(secs as i64, millis * 1_000_000)
        .unwrap_or_default();
    datetime.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

fn escape_json(s: &str) -> String {
    s.replace('\\', "\\\\")
     .replace('"', "\\\"")
     .replace('\n', "\\n")
     .replace('\r', "\\r")
     .replace('\t', "\\t")
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::fs;

    #[test]
    fn log_creation() {
        let temp_dir = std::env::temp_dir().join("starseed_test_log");
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).unwrap();
        
        // Test timestamp format
        let ts = current_timestamp();
        assert!(ts.contains('T'));
        assert!(ts.ends_with('Z'));
    }

    #[test]
    fn json_escape() {
        assert_eq!(escape_json("simple"), "simple");
        assert_eq!(escape_json("with \"quotes\""), "with \\\"quotes\\\"");
        assert_eq!(escape_json("line\nbreak"), "line\\nbreak");
        assert_eq!(escape_json("tab\there"), "tab\\there");
    }
}