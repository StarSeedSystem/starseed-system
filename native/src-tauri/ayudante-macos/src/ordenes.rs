//! Órdenes tipadas del ayudante privilegiado macOS.
//! Lista cerrada que coincide con `OrdenAyudante` en `ayudante_macos_logica.rs`.

use serde::{Deserialize, Serialize};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::time::timeout;

/// Órdenes que acepta el ayudante (coincide con `ayudante_macos_logica.rs::OrdenAyudante`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case", tag = "orden", content = "args")]
pub enum OrdenAyudante {
    /// Estado de almacenes (discos).
    AlmacenesEstado,
    /// Salud de un almacén por su serie.
    AlmacenSalud { serie: String },
    /// Formatear un almacén (solo series autorizadas).
    AlmacenFormatear { serie: String, formato: Option<String>, nombre: Option<String> },
    /// Montar un almacén por su serie.
    AlmacenMontar { serie: String },
    /// Desmontar un almacén por su serie.
    AlmacenDesmontar { serie: String },
    /// Verificar/reparar un almacén.
    AlmacenVerificar { serie: String },
    /// Estado de servicios StarSeed.
    ServiciosEstado,
    /// Iniciar un servicio StarSeed.
    ServicioIniciar { servicio: String },
    /// Parar un servicio StarSeed.
    ServicioParar { servicio: String },
    /// Reiniciar un servicio StarSeed.
    ServicioReiniciar { servicio: String },
    /// Actualizar la app.
    ActualizarApp,
    /// Leer logs del sistema.
    LogsLeer { filtro: Option<String>, lineas: Option<usize> },
    /// Reiniciar la app.
    ReiniciarApp,
    /// Terminal administrador (shell con privilegios).
    TerminalAdministrador { orden: String },
}

/// Resultado de ejecutar una orden.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EjecutarResultado {
    pub exito: bool,
    pub salida: Option<String>,
    pub error: Option<String>,
    pub codigo: Option<i32>,
}

impl EjecutarResultado {
    fn ok(salida: String) -> Self {
        Self { exito: true, salida: Some(salida), error: None, codigo: Some(0) }
    }
    fn error(err: String) -> Self {
        Self { exito: false, salida: None, error: Some(err), codigo: None }
    }
    fn error_con_codigo(err: String, codigo: i32) -> Self {
        Self { exito: false, salida: None, error: Some(err), codigo: Some(codigo) }
    }
}

/// Límites de ejecución.
#[derive(Debug, Clone)]
pub struct LimitesEjecucion {
    pub tiempo_max_ms: u64,
    pub salida_max_bytes: usize,
}

impl Default for LimitesEjecucion {
    fn default() -> Self {
        Self { tiempo_max_ms: 60_000, salida_max_bytes: 500_000 }
    }
}

/// Ejecuta una orden y devuelve el resultado.
pub async fn ejecutar_orden(orden: OrdenAyudante, servidor: &crate::servidor::ServidorAyudante) -> EjecutarResultado {
    let limites = LimitesEjecucion::default();

    match orden {
        OrdenAyudante::AlmacenesEstado => ejecutar_almacenes_estado(limites).await,
        OrdenAyudante::AlmacenSalud { serie } => ejecutar_almacen_salud(&serie, limites).await,
        // Formatear borra: solo las series que la persona autorizó (lo que ya decía la lista de órdenes).
        OrdenAyudante::AlmacenFormatear { serie, .. } if !servidor.serie_autorizada(&serie) => {
            EjecutarResultado::error(format!("la serie {serie} no está autorizada para formatear"))
        }
        OrdenAyudante::AlmacenFormatear { serie, formato, nombre } => {
            ejecutar_almacen_formatear(&serie, formato.as_deref().unwrap_or("APFS"), nombre.as_deref().unwrap_or("StarSeed"), limites).await
        }
        OrdenAyudante::AlmacenMontar { serie } => ejecutar_almacen_montar(&serie, limites).await,
        OrdenAyudante::AlmacenDesmontar { serie } => ejecutar_almacen_desmontar(&serie, limites).await,
        OrdenAyudante::AlmacenVerificar { serie } => ejecutar_almacen_verificar(&serie, limites).await,
        OrdenAyudante::ServiciosEstado => ejecutar_servicios_estado(limites).await,
        OrdenAyudante::ServicioIniciar { servicio } => ejecutar_servicio_iniciar(&servicio, limites).await,
        OrdenAyudante::ServicioParar { servicio } => ejecutar_servicio_parar(&servicio, limites).await,
        OrdenAyudante::ServicioReiniciar { servicio } => ejecutar_servicio_reiniciar(&servicio, limites).await,
        OrdenAyudante::ActualizarApp => ejecutar_actualizar_app(limites).await,
        OrdenAyudante::LogsLeer { filtro, lineas } => ejecutar_logs_leer(filtro.as_deref(), lineas.unwrap_or(100), limites).await,
        OrdenAyudante::ReiniciarApp => ejecutar_reiniciar_app(limites).await,
        // (SUP1206C) Cerrada aquí: sin una firma que macOS pueda comprobar, una orden libre como root quedaría al
        // alcance de quien cambie el ejecutable de la app. La terminal de la app (permisos de la persona) sigue igual.
        OrdenAyudante::TerminalAdministrador { .. } => EjecutarResultado::error(
            "la terminal de administrador está cerrada en el ayudante hasta que la app vaya firmada".into(),
        ),
    }
}

// ─── Implementación de cada orden ───

async fn ejecutar_con_timeout(
    mut cmd: Command,
    limites: LimitesEjecucion,
) -> EjecutarResultado {
    let tiempo_max = Duration::from_millis(limites.tiempo_max_ms);

    let mut child = match cmd.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn() {
        Ok(c) => c,
        Err(e) => return EjecutarResultado::error(format!("spawn: {e}")),
    };

    let stdout = child.stdout.take().expect("stdout");
    let stderr = child.stderr.take().expect("stderr");

    let mut stdout_buf = String::new();
    let mut stderr_buf = String::new();

    let mut stdout_reader = BufReader::new(stdout).lines();
    let mut stderr_reader = BufReader::new(stderr).lines();

    // Usar select para leer ambos streams con timeout
    let resultado = timeout(tiempo_max, async {
        loop {
            tokio::select! {
                linea = stdout_reader.next_line() => {
                    match linea {
                        Ok(Some(l)) => {
                            if stdout_buf.len() + l.len() + 1 > limites.salida_max_bytes {
                                stdout_buf.push_str("… [truncado]");
                                break;
                            }
                            stdout_buf.push_str(&l);
                            stdout_buf.push('\n');
                        }
                        Ok(None) => break,
                        Err(_) => break,
                    }
                }
                linea = stderr_reader.next_line() => {
                    match linea {
                        Ok(Some(l)) => {
                            if stderr_buf.len() + l.len() + 1 > limites.salida_max_bytes {
                                stderr_buf.push_str("… [truncado]");
                                break;
                            }
                            stderr_buf.push_str(&l);
                            stderr_buf.push('\n');
                        }
                        Ok(None) => break,
                        Err(_) => break,
                    }
                }
                else => break,
            }
        }
    }).await;

    match resultado {
        Ok(_) => {}
        Err(_) => {
            let _ = child.kill().await;
            return EjecutarResultado::error("tiempo agotado".into());
        }
    }

    let status = match child.wait().await {
        Ok(s) => s,
        Err(e) => return EjecutarResultado::error(format!("wait: {e}")),
    };

    let codigo = status.code();
    let exito = codigo == Some(0);

    let salida = if stdout_buf.is_empty() { None } else { Some(stdout_buf) };
    let error = if stderr_buf.is_empty() { None } else { Some(stderr_buf) };

    EjecutarResultado { exito, salida, error, codigo }
}

async fn ejecutar_almacenes_estado(limites: LimitesEjecucion) -> EjecutarResultado {
    let mut cmd = Command::new("diskutil");
    cmd.arg("list");
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_almacen_salud(serie: &str, limites: LimitesEjecucion) -> EjecutarResultado {
    let mut cmd = Command::new("diskutil");
    cmd.args(["info", "-plist", serie]);
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_almacen_formatear(serie: &str, formato: &str, nombre: &str, limites: LimitesEjecucion) -> EjecutarResultado {
    let mut cmd = Command::new("diskutil");
    cmd.args(["eraseDisk", formato, nombre, serie]);
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_almacen_montar(serie: &str, limites: LimitesEjecucion) -> EjecutarResultado {
    let mut cmd = Command::new("diskutil");
    cmd.args(["mount", serie]);
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_almacen_desmontar(serie: &str, limites: LimitesEjecucion) -> EjecutarResultado {
    let mut cmd = Command::new("diskutil");
    cmd.args(["unmount", serie]);
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_almacen_verificar(serie: &str, limites: LimitesEjecucion) -> EjecutarResultado {
    let mut cmd = Command::new("diskutil");
    cmd.args(["verifyDisk", serie]);
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_servicios_estado(limites: LimitesEjecucion) -> EjecutarResultado {
    let mut cmd = Command::new("launchctl");
    cmd.args(["list", "com.starseed.*"]);
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_servicio_iniciar(servicio: &str, limites: LimitesEjecucion) -> EjecutarResultado {
    if !servicio.starts_with("com.starseed.") {
        return EjecutarResultado::error("solo servicios com.starseed.*".into());
    }
    let mut cmd = Command::new("launchctl");
    cmd.args(["bootstrap", "system", &format!("/Library/LaunchDaemons/{}.plist", servicio)]);
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_servicio_parar(servicio: &str, limites: LimitesEjecucion) -> EjecutarResultado {
    if !servicio.starts_with("com.starseed.") {
        return EjecutarResultado::error("solo servicios com.starseed.*".into());
    }
    let mut cmd = Command::new("launchctl");
    cmd.args(["bootout", "system", servicio]);
    ejecutar_con_timeout(cmd, limites).await
}

async fn ejecutar_servicio_reiniciar(servicio: &str, limites: LimitesEjecucion) -> EjecutarResultado {
    let r = ejecutar_servicio_parar(servicio, limites.clone()).await;
    if !r.exito { return r; }
    tokio::time::sleep(Duration::from_millis(500)).await;
    ejecutar_servicio_iniciar(servicio, limites).await
}

async fn ejecutar_actualizar_app(_limites: LimitesEjecucion) -> EjecutarResultado {
    EjecutarResultado::ok("actualización gestionada por el updater de la app; use reiniciar_app si hay una instalación pendiente".into())
}

async fn ejecutar_logs_leer(filtro: Option<&str>, lineas: usize, limites: LimitesEjecucion) -> EjecutarResultado {
    let mut cmd = Command::new("log");
    let min = ((lineas as f64 / 10.0).ceil() as u64).max(1);
    cmd.args(["show", "--style", "compact", "--last", &format!("{}m", min)]);
    if let Some(f) = filtro { cmd.args(["--predicate", f]); }
    let mut r = ejecutar_con_timeout(cmd, limites).await;
    if r.exito {
        if let Some(ref mut salida) = r.salida {
            let lineas_vec: Vec<&str> = salida.lines().rev().take(lineas).collect();
            *salida = lineas_vec.into_iter().rev().collect::<Vec<_>>().join("\n");
        }
    }
    r
}

async fn ejecutar_reiniciar_app(limites: LimitesEjecucion) -> EjecutarResultado {
    let bundle_id = "app.starseed.os";
    let mut cmd = Command::new("launchctl");
    cmd.args(["bootout", "gui/$(id -u)", bundle_id]);
    let _ = ejecutar_con_timeout(cmd, limites.clone()).await;
    tokio::time::sleep(Duration::from_millis(500)).await;
    let mut cmd = Command::new("open");
    cmd.args(["-b", bundle_id]);
    ejecutar_con_timeout(cmd, limites).await
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn orden_ayudante_serializa() {
        let o = OrdenAyudante::AlmacenesEstado;
        let json = serde_json::to_string(&o).unwrap();
        // serde omite "args":{} para variantes unitarias con externally_tagged
        assert_eq!(json, r#"{"orden":"almacenes_estado"}"#);
    }

    #[test]
    fn orden_con_args_serializa() {
        let o = OrdenAyudante::AlmacenSalud { serie: "ABC123".into() };
        let json = serde_json::to_string(&o).unwrap();
        assert!(json.contains("almacen_salud"));
        assert!(json.contains("ABC123"));
    }

    #[test]
    fn orden_formatear_serializa() {
        let o = OrdenAyudante::AlmacenFormatear {
            serie: "ABC123".into(),
            formato: Some("APFS".into()),
            nombre: Some("Disco1".into()),
        };
        let json = serde_json::to_string(&o).unwrap();
        assert!(json.contains("almacen_formatear"));
    }

    #[test]
    fn resultado_serializa() {
        let r = EjecutarResultado::ok("hola".into());
        let json = serde_json::to_string(&r).unwrap();
        assert!(json.contains("\"exito\":true"));
        assert!(json.contains("hola"));
    }
}