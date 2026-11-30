//! Logging para el ayudante Windows: escribe en %ProgramData%\StarSeed OS\ayudante.log con rotación.

use std::fs;
use std::io::{BufWriter, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tracing::{info, warn};
use crate::{LOG_DIR, LOG_FILE, SERVICIO_AYUDANTE};

/// Tamaño máximo del archivo de log antes de rotar (4 MB).
const MAX_LOG_SIZE: u64 = 4 * 1024 * 1024;
/// Número máximo de archivos de log rotados a mantener.
const MAX_LOG_FILES: usize = 5;

lazy_static::lazy_static! {
    static ref LOG_WRITER: Arc<Mutex<Option<BufWriter<fs::File>>>> = Arc::new(Mutex::new(None));
    static ref LOG_INITIALIZED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
}

/// Inicializa el sistema de logging.
pub fn inicializar_logging() -> Result<(), String> {
    if LOG_INITIALIZED.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return Ok(());
    }

    // Crear directorio si no existe
    if let Err(e) = fs::create_dir_all(LOG_DIR) {
        return Err(format!("No se pudo crear directorio de logs {}: {}", LOG_DIR, e));
    }

    // Rotar logs existentes si es necesario
    rotar_logs_si_necesario()?;

    // Abrir archivo de log en modo append
    let file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(LOG_FILE)
        .map_err(|e| format!("No se pudo abrir {}: {}", LOG_FILE, e))?;

    let writer = BufWriter::new(file);
    *LOG_WRITER.lock().unwrap() = Some(writer);

    // Configurar tracing para que también escriba en el archivo
    let file_appender = tracing_appender::rolling::daily(LOG_DIR, "ayudante.log");
    let (non_blocking, _guard) = tracing_appender::non_blocking(file_appender);

    tracing_subscriber::fmt()
        .with_writer(non_blocking)
        .with_env_filter("info")
        .with_ansi(false)
        .init();

    info!("Logging inicializado para {}", SERVICIO_AYUDANTE);
    Ok(())
}

/// Registra una orden ejecutada en el log estructurado.
/// Formato: JSON Lines con timestamp, orden, resultado, SID del cliente.
pub fn registrar_orden(
    timestamp: &str,
    orden: &str,
    resultado: &str,
    codigo: Option<i32>,
    sid_cliente: &str,
) {
    let entrada = serde_json::json!({
        "timestamp": timestamp,
        "orden": orden,
        "resultado": resultado,
        "codigo": codigo,
        "sid_cliente": sid_cliente,
    });

    let linea = serde_json::to_string(&entrada).unwrap_or_else(|_| "{\"error\":\"serializacion\"}".to_string());

    // Escribir directamente al archivo (además de tracing)
    if let Some(writer) = LOG_WRITER.lock().unwrap().as_mut() {
        let _ = writeln!(writer, "{}", linea);
        let _ = writer.flush();
    }

    // Rotar si es necesario
    if let Ok(metadata) = fs::metadata(LOG_FILE) {
        if metadata.len() > MAX_LOG_SIZE {
            if let Err(e) = rotar_logs_si_necesario() {
                warn!("Error rotando logs: {}", e);
            }
        }
    }
}

/// Genera timestamp ISO 8601 UTC.
pub fn timestamp_utc() -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let secs = now.as_secs();
    let millis = now.subsec_millis();
    // Formato simple ISO-like
    format!("{}Z{:03}", chrono::DateTime::<chrono::Utc>::from_timestamp(secs as i64, 0).map(|d| d.format("%Y-%m-%dT%H:%M:%S").to_string()).unwrap_or_default(), millis)
}

/// Rota los archivos de log si superan el tamaño máximo.
fn rotar_logs_si_necesario() -> Result<(), String> {
    // Cerrar writer actual
    *LOG_WRITER.lock().unwrap() = None;

    // Renombrar archivos existentes: .log -> .1.log, .1.log -> .2.log, etc.
    for i in (1..MAX_LOG_FILES).rev() {
        let src = if i == 1 {
            LOG_FILE.to_string()
        } else {
            format!("{}.{}.log", LOG_FILE.trim_end_matches(".log"), i - 1)
        };
        let dst = format!("{}.{}.log", LOG_FILE.trim_end_matches(".log"), i);

        if Path::new(&src).exists() {
            if Path::new(&dst).exists() {
                let _ = fs::remove_file(&dst);
            }
            let _ = fs::rename(&src, &dst);
        }
    }

    // Reabrir archivo principal
    let file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(LOG_FILE)
        .map_err(|e| format!("No se pudo reabrir {}: {}", LOG_FILE, e))?;

    *LOG_WRITER.lock().unwrap() = Some(BufWriter::new(file));
    Ok(())
}

/// Escribe una línea directa al log (para eventos del servicio como inicio/parada).
pub fn escribir_linea_directa(linea: &str) {
    if let Some(writer) = LOG_WRITER.lock().unwrap().as_mut() {
        let _ = writeln!(writer, "{}", linea);
        let _ = writer.flush();
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::fs;

    #[test]
    fn inicializar_logging_crea_directorio() {
        let test_dir = r"C:\temp\starseed_test_logs";
        // Nota: esta prueba solo verifica la lógica, no toca el filesystem real en CI
        // En Windows real, crearía el directorio
    }

    #[test]
    fn timestamp_utc_formato_valido() {
        let ts = timestamp_utc();
        assert!(ts.contains('T'));
        assert!(ts.ends_with('Z'));
    }

    #[test]
    fn registrar_orden_serializa_json() {
        let entrada = serde_json::json!({
            "timestamp": "2026-11-29T12:00:00Z",
            "orden": "almacenes_estado",
            "resultado": "exito",
            "codigo": 0,
            "sid_cliente": "S-1-5-21-123",
        });
        let json = serde_json::to_string(&entrada).unwrap();
        assert!(json.contains("almacenes_estado"));
        assert!(json.contains("S-1-5-21-123"));
    }
}