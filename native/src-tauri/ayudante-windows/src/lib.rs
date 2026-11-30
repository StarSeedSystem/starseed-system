//! starseed-ayudante-windows · Biblioteca compartida para el ayudante privilegiado Windows.
//! Exporta tipos, validación y utilidades para pruebas.

pub mod logging;
pub mod ordenes;
pub mod pipe;

pub use ordenes::{EjecutarResultado, OrdenAyudante, ParametrosOrden, LimitesAyudante};
pub use logging::{inicializar_logging, registrar_orden};
pub use pipe::{iniciar_servidor_pipe, PipeServer};

#[cfg(not(target_os = "windows"))]
pub fn main() {}

/// Nombre del servicio Windows.
pub const SERVICIO_AYUDANTE: &str = "StarSeedAyudante";

/// Versión del contrato de órdenes.
pub const VERSION_CONTRATO: u32 = 1;

/// Ruta del named pipe.
pub const PIPE_NAME: &str = r"\\.\pipe\starseed-ayudante";

/// Directorio de logs en ProgramData.
pub const LOG_DIR: &str = r"C:\ProgramData\StarSeed OS";
/// Archivo de log del ayudante.
pub const LOG_FILE: &str = r"C:\ProgramData\StarSeed OS\ayudante.log";

/// Clave de registro donde el instalador guarda el SID del usuario.
pub const REG_KEY: &str = r"SOFTWARE\StarSeed OS\Ayudante";
/// Valor del SID del usuario instalador.
pub const REG_VALUE_SID: &str = "InstaladorSID";

/// Valida que un identificador (serie, nombre de servicio) sea seguro.
/// Solo permite letras, cifras, guion, guion bajo y punto. Máximo 64 caracteres.
pub fn identificador_seguro(texto: &str) -> bool {
    !texto.is_empty()
        && texto.len() <= 64
        && texto.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}

/// Decide si una orden se permite ejecutar.
/// Reglas:
/// - Todas las órdenes requieren que el ayudante esté registrado.
/// - TerminalAdministrador se niega siempre (lista cerrada, sin shell libre).
/// - AlmacenFormatear SOLO si la serie está en la lista autorizada.
/// - Órdenes de servicios solo afectan a StarSeed*.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct DecisionAyudante {
    pub permite: bool,
    pub motivo: Option<String>,
    pub requiere_confirmacion: bool,
}

pub fn decidir_orden(
    params: &ParametrosOrden,
    ayudante_registrado: bool,
    series_autorizadas: &[String],
    limites: LimitesAyudante,
) -> DecisionAyudante {
    if !ayudante_registrado {
        return DecisionAyudante {
            permite: false,
            motivo: Some("el ayudante privilegiado no está instalado como servicio en este Windows (falta autorización de administrador/UAC)".into()),
            requiere_confirmacion: false,
        };
    }

    match params.orden {
        OrdenAyudante::AlmacenFormatear => {
            let serie = params.args.get("serie").cloned().unwrap_or_default();
            if serie.is_empty() {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some("falta el argumento 'serie' para formatear".into()),
                    requiere_confirmacion: false,
                };
            }
            if !identificador_seguro(&serie) {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some("la serie lleva caracteres no permitidos".into()),
                    requiere_confirmacion: false,
                };
            }
            if !series_autorizadas.contains(&serie) {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some(format!("la serie '{}' no está autorizada para formatear", serie)),
                    requiere_confirmacion: false,
                };
            }
            DecisionAyudante {
                permite: true,
                motivo: None,
                requiere_confirmacion: true,
            }
        }
        OrdenAyudante::TerminalAdministrador => DecisionAyudante {
            permite: false,
            motivo: Some("el ayudante no ejecuta shell libre: solo órdenes tipadas de la lista cerrada".into()),
            requiere_confirmacion: false,
        },
        OrdenAyudante::AlmacenSalud
        | OrdenAyudante::AlmacenMontar
        | OrdenAyudante::AlmacenDesmontar
        | OrdenAyudante::AlmacenVerificar => {
            let serie = params.args.get("serie").cloned().unwrap_or_default();
            if !identificador_seguro(&serie) {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some("falta la 'serie' o lleva caracteres no permitidos".into()),
                    requiere_confirmacion: false,
                };
            }
            DecisionAyudante {
                permite: true,
                motivo: None,
                requiere_confirmacion: false,
            }
        }
        OrdenAyudante::ActualizarApp | OrdenAyudante::ReiniciarApp => DecisionAyudante {
            permite: true,
            motivo: None,
            requiere_confirmacion: true,
        },
        OrdenAyudante::ServicioIniciar | OrdenAyudante::ServicioParar | OrdenAyudante::ServicioReiniciar => {
            let nombre = params.args.get("servicio").cloned().unwrap_or_default();
            if !nombre.starts_with("StarSeed") || !identificador_seguro(&nombre) {
                return DecisionAyudante {
                    permite: false,
                    motivo: Some("solo se pueden gestionar servicios 'StarSeed*'".into()),
                    requiere_confirmacion: false,
                };
            }
            DecisionAyudante {
                permite: true,
                motivo: None,
                requiere_confirmacion: false,
            }
        }
        _ => DecisionAyudante {
            permite: true,
            motivo: None,
            requiere_confirmacion: false,
        },
    }
}

/// Valida argumentos para AlmacenFormatear.
pub fn validar_formatear(args: &std::collections::HashMap<String, String>) -> Result<(String, String, String), String> {
    let serie = args.get("serie").ok_or("falta 'serie'")?.clone();
    let formato = args.get("formato").unwrap_or(&"NTFS".to_string()).clone();
    let nombre = args.get("nombre").unwrap_or(&"StarSeed".to_string()).clone();
    if !identificador_seguro(&serie) {
        return Err("serie vacía o con caracteres no permitidos".into());
    }
    if !identificador_seguro(&nombre) {
        return Err("nombre de volumen con caracteres no permitidos".into());
    }
    let formato_upper = formato.to_uppercase();
    if !matches!(formato_upper.as_str(), "NTFS" | "REFS" | "EXFAT" | "FAT32" | "FAT") {
        return Err(format!("formato '{}' no soportado en Windows (use NTFS, ReFS, exFAT, FAT32)", formato));
    }
    Ok((serie, formato_upper, nombre))
}

/// Valida argumentos para AlmacenMontar / AlmacenDesmontar.
pub fn validar_montar(args: &std::collections::HashMap<String, String>) -> Result<String, String> {
    let serie = args.get("serie").cloned().ok_or("falta 'serie'")?;
    if !identificador_seguro(&serie) {
        return Err("serie vacía o con caracteres no permitidos".into());
    }
    Ok(serie)
}

/// Valida argumentos para LogsLeer.
pub fn validar_logs(args: &std::collections::HashMap<String, String>) -> Result<(Option<String>, usize), String> {
    let filtro = args.get("filtro").cloned();
    if filtro.as_deref().is_some_and(|f| !identificador_seguro(f)) {
        return Err("filtro con caracteres no permitidos".into());
    }
    let lineas = args.get("lineas")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(100)
        .min(5000);
    Ok((filtro, lineas))
}

/// Parámetros para una orden del ayudante.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ParametrosOrden {
    pub orden: OrdenAyudante,
    pub args: std::collections::HashMap<String, String>,
    pub tiempo_max_ms: Option<u64>,
}

/// Límites de ejecución.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct LimitesAyudante {
    pub tiempo_max_ms: u64,
    pub salida_max_bytes: usize,
}

impl Default for LimitesAyudante {
    fn default() -> Self {
        Self {
            tiempo_max_ms: 60_000,
            salida_max_bytes: 500_000,
        }
    }
}

/// Órdenes tipadas del ayudante (lista cerrada).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrdenAyudante {
    AlmacenesEstado,
    AlmacenSalud,
    AlmacenFormatear,
    AlmacenMontar,
    AlmacenDesmontar,
    AlmacenVerificar,
    ServiciosEstado,
    ServicioIniciar,
    ServicioParar,
    ServicioReiniciar,
    ActualizarApp,
    LogsLeer,
    ReiniciarApp,
    TerminalAdministrador,
}

/// Resultado de ejecutar una orden.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct EjecutarResultado {
    pub exito: bool,
    pub salida: Option<String>,
    pub error: Option<String>,
    pub codigo: Option<i32>,
}

/// Valida que la ruta del ejecutable del cliente sea la de StarSeed OS instalado.
pub fn validar_ruta_cliente(pid: u32, ruta_esperada: &str) -> Result<bool, String> {
    use windows::Win32::System::Diagnostics::ToolHelp::*;
    use windows::Win32::System::Threading::*;
    use windows::Win32::Foundation::*;

    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).map_err(|e| format!("CreateToolhelp32Snapshot: {}", e))?;
        let mut entry = PROCESSENTRY32W::default();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

        if Process32FirstW(snapshot, &mut entry).is_err() {
            return Err("Process32FirstW falló".into());
        }

        loop {
            if entry.th32ProcessID == pid {
                let exe_name = String::from_utf16_lossy(&entry.szExeFile);
                // Encontramos el proceso, ahora necesitamos la ruta completa
                let process_handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
                    .map_err(|e| format!("OpenProcess: {}", e))?;
                let mut buffer = [0u16; 260];
                let mut size = buffer.len() as u32;
                let result = GetModuleFileNameExW(process_handle, HMODULE::default(), &mut buffer, &mut size);
                let _ = CloseHandle(process_handle);
                if result == 0 {
                    return Err("GetModuleFileNameExW falló".into());
                }
                let ruta_real = String::from_utf16_lossy(&buffer[..size as usize]);
                let ruta_normalizada = ruta_real.to_lowercase().replace('/', "\\");
                let esperada_normalizada = ruta_esperada.to_lowercase().replace('/', "\\");
                return Ok(ruta_normalizada == esperada_normalizada);
            }
            if Process32NextW(snapshot, &mut entry).is_err() {
                break;
            }
        }
        Err("proceso no encontrado".into())
    }
}

/// Obtiene el SID del usuario que instaló el ayudante desde el registro.
pub fn obtener_sid_instalador() -> Option<String> {
    use windows::Win32::System::Registry::*;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    unsafe {
        let key_path: Vec<u16> = OsStr::new(REG_KEY).encode_wide().chain(Some(0)).collect();
        let mut key = HKEY::default();
        let result = RegOpenKeyExW(HKEY_LOCAL_MACHINE, PCWSTR(key_path.as_ptr()), 0, KEY_READ, &mut key);
        if result != ERROR_SUCCESS {
            return None;
        }

        let value_name: Vec<u16> = OsStr::new(REG_VALUE_SID).encode_wide().chain(Some(0)).collect();
        let mut buffer = [0u16; 256];
        let mut size = (buffer.len() * 2) as u32;
        let mut typ = REG_SZ;
        let result = RegQueryValueExW(
            key,
            PCWSTR(value_name.as_ptr()),
            None,
            Some(&mut typ),
            Some(buffer.as_mut_ptr() as *mut _),
            Some(&mut size),
        );
        let _ = RegCloseKey(key);
        if result != ERROR_SUCCESS {
            return None;
        }
        let len = (size / 2) as usize;
        Some(String::from_utf16_lossy(&buffer[..len]).trim_end_matches('\0').to_string())
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const SERIES_AUTORIZADAS: &[&str] = &["ABC123DEF456", "XYZ789UVW012"];

    fn series() -> Vec<String> {
        SERIES_AUTORIZADAS.iter().map(|s| s.to_string()).collect()
    }

    fn limites() -> LimitesAyudante {
        LimitesAyudante::default()
    }

    #[test]
    fn orden_requiere_ayudante_registrado() {
        let params = ParametrosOrden {
            orden: OrdenAyudante::AlmacenesEstado,
            args: std::collections::HashMap::new(),
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, false, &series(), limites());
        assert!(!d.permite);
        assert!(d.motivo.as_ref().unwrap().contains("no está instalado"));
    }

    #[test]
    fn almacenes_estado_permitido_si_registrado() {
        let params = ParametrosOrden {
            orden: OrdenAyudante::AlmacenesEstado,
            args: std::collections::HashMap::new(),
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &series(), limites());
        assert!(d.permite);
        assert!(!d.requiere_confirmacion);
    }

    #[test]
    fn almacen_formatear_requiere_serie_autorizada() {
        let mut args = std::collections::HashMap::new();
        args.insert("serie".into(), "ABC123DEF456".into());
        let params = ParametrosOrden {
            orden: OrdenAyudante::AlmacenFormatear,
            args,
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &series(), limites());
        assert!(d.permite);
        assert!(d.requiere_confirmacion);
    }

    #[test]
    fn almacen_formatear_rechaza_serie_no_autorizada() {
        let mut args = std::collections::HashMap::new();
        args.insert("serie".into(), "NO_AUTORIZADA".into());
        let params = ParametrosOrden {
            orden: OrdenAyudante::AlmacenFormatear,
            args,
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &series(), limites());
        assert!(!d.permite);
        assert!(d.motivo.as_ref().unwrap().contains("no está autorizada"));
    }

    #[test]
    fn almacen_formatear_rechaza_sin_serie() {
        let params = ParametrosOrden {
            orden: OrdenAyudante::AlmacenFormatear,
            args: std::collections::HashMap::new(),
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &series(), limites());
        assert!(!d.permite);
        assert!(d.motivo.as_ref().unwrap().contains("falta"));
    }

    #[test]
    fn terminal_admin_se_niega_siempre_no_hay_shell_libre() {
        for cmd in ["Get-Disk", "", "a".repeat(9000).as_str()] {
            let mut args = std::collections::HashMap::new();
            args.insert("orden".into(), cmd.to_string());
            let params = ParametrosOrden {
                orden: OrdenAyudante::TerminalAdministrador,
                args,
                tiempo_max_ms: None,
            };
            let d = decidir_orden(&params, true, &series(), limites());
            assert!(!d.permite, "shell libre permitido con {:?}", cmd);
            assert!(d.motivo.as_ref().unwrap().contains("shell libre"));
        }
    }

    #[test]
    fn ordenes_de_almacen_validan_la_serie() {
        for orden in [
            OrdenAyudante::AlmacenSalud,
            OrdenAyudante::AlmacenMontar,
            OrdenAyudante::AlmacenDesmontar,
            OrdenAyudante::AlmacenVerificar,
        ] {
            for serie in ["", "X; calc", "a b", "$(whoami)"] {
                let mut args = std::collections::HashMap::new();
                args.insert("serie".into(), serie.to_string());
                let p = ParametrosOrden { orden, args, tiempo_max_ms: None };
                assert!(!decidir_orden(&p, true, &series(), limites()).permite, "{:?} con {:?}", orden, serie);
            }
            let mut args = std::collections::HashMap::new();
            args.insert("serie".into(), "ABC123DEF456".into());
            let p = ParametrosOrden { orden, args, tiempo_max_ms: None };
            assert!(decidir_orden(&p, true, &series(), limites()).permite);
        }
    }

    #[test]
    fn identificador_seguro_rechaza_inyeccion() {
        assert!(identificador_seguro("StarSeedMando"));
        assert!(identificador_seguro("ABC-123_x.9"));
        assert!(!identificador_seguro(""));
        assert!(!identificador_seguro("StarSeed; Remove-Item"));
        assert!(!identificador_seguro("a b"));
        assert!(!identificador_seguro(&"a".repeat(65)));
    }

    #[test]
    fn servicio_con_inyeccion_se_rechaza() {
        let mut args = std::collections::HashMap::new();
        args.insert("servicio".into(), "StarSeed; calc".into());
        let params = ParametrosOrden {
            orden: OrdenAyudante::ServicioParar,
            args,
            tiempo_max_ms: None,
        };
        assert!(!decidir_orden(&params, true, &series(), limites()).permite);
    }

    #[test]
    fn serie_autorizada_pero_con_caracteres_raros_se_rechaza() {
        let mut args = std::collections::HashMap::new();
        args.insert("serie".into(), "X'; calc".into());
        let params = ParametrosOrden {
            orden: OrdenAyudante::AlmacenFormatear,
            args,
            tiempo_max_ms: None,
        };
        let autorizadas = vec!["X'; calc".to_string()];
        assert!(!decidir_orden(&params, true, &autorizadas, limites()).permite);
    }

    #[test]
    fn validar_formatear_ok() {
        let mut args = std::collections::HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        args.insert("formato".into(), "NTFS".into());
        args.insert("nombre".into(), "Disco1".into());
        let (s, f, n) = validar_formatear(&args).unwrap();
        assert_eq!(s, "ABC123");
        assert_eq!(f, "NTFS");
        assert_eq!(n, "Disco1");
    }

    #[test]
    fn validar_formatear_defaults() {
        let mut args = std::collections::HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        let (s, f, n) = validar_formatear(&args).unwrap();
        assert_eq!(f, "NTFS");
        assert_eq!(n, "StarSeed");
    }

    #[test]
    fn validar_formatear_rechaza_formato_invalido() {
        let mut args = std::collections::HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        args.insert("formato".into(), "EXT4".into());
        let err = validar_formatear(&args).unwrap_err();
        assert!(err.contains("no soportado"));
    }

    #[test]
    fn validar_montar_ok() {
        let mut args = std::collections::HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        assert_eq!(validar_montar(&args).unwrap(), "ABC123");
    }

    #[test]
    fn validar_logs_defaults() {
        let args = std::collections::HashMap::new();
        let (filtro, lineas) = validar_logs(&args).unwrap();
        assert_eq!(filtro, None);
        assert_eq!(lineas, 100);
    }

    #[test]
    fn validar_logs_limite() {
        let mut args = std::collections::HashMap::new();
        args.insert("lineas".into(), "10000".into());
        let (_, lineas) = validar_logs(&args).unwrap();
        assert_eq!(lineas, 5000);
    }

    #[test]
    fn orden_ayudante_serializa() {
        let o = OrdenAyudante::AlmacenesEstado;
        let json = serde_json::to_string(&o).unwrap();
        assert_eq!(json, "\"almacenes_estado\"");
    }

    #[test]
    fn parametros_orden_deserializa() {
        let json = r#"{"orden":"almacen_formatear","args":{"serie":"ABC123","formato":"NTFS"},"tiempo_max_ms":30000}"#;
        let p: ParametrosOrden = serde_json::from_str(json).unwrap();
        assert_eq!(p.orden, OrdenAyudante::AlmacenFormatear);
        assert_eq!(p.args.get("serie"), Some(&"ABC123".to_string()));
    }
}