//! (TRM1125G) Ayudante privilegiado Windows · lógica pura para validar y ejecutar órdenes tipadas.
//! Sin Tauri ni E/S del sistema: todo entra por argumento. La usan los comandos de
//! `ayudante_windows.rs` y las pruebas.
//!
//! Contrato: architecture/terminal-entre-neuronas.md y architecture/permisos-y-control-del-dispositivo.md §4.
//! Reglas: permiso apagado por defecto, encendido en el aparato; contraseñas nunca viajan;
//! órdenes selladas (firma, anti-repetición, topes de ritmo); aviso visible; «Terminar» y «Quitar permiso»;
//! registro encadenado; con el aparato bloqueado no entra nada.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Nombre del servicio del ayudante (Windows Service).
pub const SERVICIO_AYUDANTE: &str = "StarSeedAyudante";

/// Versión del contrato de órdenes del ayudante.
pub const VERSION_CONTRATO: u32 = 1;

/// Órdenes tipadas que ofrece el ayudante con privilegios.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrdenAyudante {
    /// Estado de almacenes (discos): Get-Disk, Get-Volume, salud SMART.
    AlmacenesEstado,
    /// Salud de un almacén por su número de serie: SMART, temperatura, ciclos.
    AlmacenSalud,
    /// Formatear un almacén SOLO si su serie está en la lista autorizada (Format-Volume).
    AlmacenFormatear,
    /// Montar un almacén por su identificador (serie) - asignar letra de unidad.
    AlmacenMontar,
    /// Desmontar un almacén por su identificador (serie) - quitar letra de unidad.
    AlmacenDesmontar,
    /// Verificar/repair un almacén (chkdsk, Repair-Volume).
    AlmacenVerificar,
    /// Estado de servicios propios de StarSeed (Windows Services).
    ServiciosEstado,
    /// Iniciar un servicio propio de StarSeed.
    ServicioIniciar,
    /// Parar un servicio propio de StarSeed.
    ServicioParar,
    /// Reiniciar un servicio propio de StarSeed.
    ServicioReiniciar,
    /// Actualizar la app nativa (descarga verificada + instalación firmada).
    ActualizarApp,
    /// Leer logs del sistema / de la app (filtrados, últimas N líneas).
    LogsLeer,
    /// Reiniciar la app StarSeed OS (desde el ayudante, sin contraseña).
    ReiniciarApp,
    /// Ejecutar orden de terminal con privilegios (nivel administrador).
    TerminalAdministrador,
}

/// Resultado de ejecutar una orden del ayudante.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResultadoAyudante {
    pub exito: bool,
    pub salida: Option<String>,
    pub error: Option<String>,
    pub codigo: Option<i32>,
}

/// Parámetros para una orden del ayudante (vienen de la orden firmada).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParametrosOrden {
    pub orden: OrdenAyudante,
    pub args: HashMap<String, String>,
    pub tiempo_max_ms: Option<u64>,
}

/// Límites de ejecución para el ayudante.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct LimitesAyudante {
    pub tiempo_max_ms: u64,
    pub salida_max_bytes: usize,
}

impl Default for LimitesAyudante {
    fn default() -> Self {
        Self {
            tiempo_max_ms: 60_000,    // 60 segundos (operaciones de disco pueden tardar)
            salida_max_bytes: 500_000, // 500 KB
        }
    }
}

/// Decide si una orden del ayudante se permite ejecutar.
///
/// Reglas:
/// - Todas las órdenes requieren que el ayudante esté registrado y activo.
/// - `TerminalAdministrador` es la única que ejecuta shell arbitrario; se audita completa.
/// - `AlmacenFormatear` SOLO si la serie está en la lista autorizada (guardia dura).
/// - Órdenes de servicios solo afectan a `StarSeed*`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecisionAyudante {
    pub permite: bool,
    pub motivo: Option<String>,
    pub requiere_confirmacion: bool,
}

/// Una serie o un nombre de servicio solo lleva letras, cifras y `_ - .`: así nunca
/// se cuela una orden de PowerShell por un argumento (`;`, `|`, comillas, espacios).
pub fn identificador_seguro(texto: &str) -> bool {
    !texto.is_empty()
        && texto.len() <= 64
        && texto.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}

pub fn decidir_orden(
    params: &ParametrosOrden,
    ayudante_registrado: bool,
    series_autorizadas: &[String],
    limites: LimitesAyudante,
) -> DecisionAyudante {
    // Validaciones básicas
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
                requiere_confirmacion: true, // Siempre confirmar formateo
            }
        }
        // Lista cerrada: el ayudante nunca ejecuta shell libre. La variante sigue en el
        // contrato (serialización estable) pero se niega siempre.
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
            DecisionAyudante { permite: true, motivo: None, requiere_confirmacion: false }
        }
        OrdenAyudante::ActualizarApp | OrdenAyudante::ReiniciarApp => {
            DecisionAyudante {
                permite: true,
                motivo: None,
                requiere_confirmacion: true,
            }
        }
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

/// Valida los argumentos para `AlmacenFormatear`.
/// En Windows usa Format-Volume con filesystem (NTFS, ReFS, exFAT, FAT32).
pub fn validar_formatear(args: &HashMap<String, String>) -> Result<(String, String, String), String> {
    let serie = args.get("serie").ok_or("falta 'serie'")?.clone();
    let formato = args.get("formato").unwrap_or(&"NTFS".to_string()).clone();
    let nombre = args.get("nombre").unwrap_or(&"StarSeed".to_string()).clone();
    if !identificador_seguro(&serie) {
        return Err("serie vacía o con caracteres no permitidos".into());
    }
    if !identificador_seguro(&nombre) {
        return Err("nombre de volumen con caracteres no permitidos".into());
    }
    // Validar formato soportado en Windows
    let formato_upper = formato.to_uppercase();
    if !matches!(formato_upper.as_str(), "NTFS" | "REFS" | "EXFAT" | "FAT32" | "FAT") {
        return Err(format!("formato '{}' no soportado en Windows (use NTFS, ReFS, exFAT, FAT32)", formato));
    }
    Ok((serie, formato_upper, nombre))
}

/// Valida los argumentos para `AlmacenMontar` / `AlmacenDesmontar`.
/// En Windows: asignar/quitar letra de unidad via Set-Partition / Remove-PartitionAccessPath.
pub fn validar_montar(args: &HashMap<String, String>) -> Result<String, String> {
    let serie = args.get("serie").cloned().ok_or("falta 'serie'")?;
    if !identificador_seguro(&serie) {
        return Err("serie vacía o con caracteres no permitidos".into());
    }
    Ok(serie)
}

/// Solo el usuario de la sesión de StarSeed OS puede hablar con el ayudante
/// (comparación de SID; un SID vacío nunca vale, ni siquiera contra otro vacío).
pub fn llamador_autorizado(sid_llamador: &str, sid_sesion: &str) -> bool {
    !sid_llamador.is_empty() && !sid_sesion.is_empty() && sid_llamador == sid_sesion
}

/// La ruta del ejecutable entra en un script PowerShell entre comillas: solo se
/// acepta una ruta absoluta de unidad, sin `..` ni caracteres de shell.
pub fn ruta_ejecutable_segura(ruta: &str) -> bool {
    let b = ruta.as_bytes();
    b.len() > 3
        && b.len() <= 260
        && b[0].is_ascii_alphabetic()
        && &ruta[1..3] == r":\"
        && !ruta.contains("..")
        && ruta.to_lowercase().ends_with(".exe")
        && ruta.chars().all(|c| c.is_alphanumeric() || matches!(c, '\\' | '.' | '_' | '-' | ' ' | ':' | '(' | ')'))
}

/// Valida los argumentos para `LogsLeer`.
/// En Windows: Get-WinEvent / Get-EventLog.
pub fn validar_logs(args: &HashMap<String, String>) -> Result<(Option<String>, usize), String> {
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

/// `TerminalAdministrador` ya no existe en la práctica: siempre error (sin shell libre).
pub fn validar_terminal_admin(_args: &HashMap<String, String>) -> Result<String, String> {
    Err("el ayudante no ejecuta shell libre".into())
}

/// Genera el script PowerShell para instalar el servicio Windows.
/// El NSIS installer lo ejecuta con privilegios de administrador (UAC).
pub fn script_instalacion_servicio(ruta_ejecutable: &str) -> Result<String, String> {
    if !ruta_ejecutable_segura(ruta_ejecutable) {
        return Err("ruta del ejecutable no permitida".into());
    }
    Ok(format!(r#"
# Instala el servicio StarSeedAyudante
# Requiere ejecución como Administrador (UAC)

$servicioNombre = "{}"
$ejecutable = "{}"
$descripcion = "Servicio privilegado de StarSeed OS para órdenes de administración (almacenes, servicios, actualizaciones)"

# Verificar si ya existe
if (Get-Service -Name $servicioNombre -ErrorAction SilentlyContinue) {{
    Write-Host "El servicio $servicioNombre ya existe. Desinstalando primero..."
    Stop-Service -Name $servicioNombre -Force -ErrorAction SilentlyContinue
    sc.exe delete $servicioNombre
    Start-Sleep -Seconds 2
}}

# Crear el servicio
New-Service -Name $servicioNombre -BinaryPathName $ejecutable -DisplayName "StarSeed Ayudante" -Description $descripcion -StartupType Automatic -ErrorAction Stop

# Configurar recuperación: reiniciar en fallo
sc.exe failure $servicioNombre reset= 86400 actions= restart/60000/restart/60000/restart/60000

# Iniciar el servicio
Start-Service -Name $servicioNombre -ErrorAction Stop

Write-Host "Servicio $servicioNombre instalado e iniciado correctamente."
"#, SERVICIO_AYUDANTE, ruta_ejecutable))
}

/// Genera el script PowerShell para desinstalar el servicio Windows.
pub fn script_desinstalacion_servicio() -> String {
    format!(r#"
# Desinstala el servicio StarSeedAyudante
# Requiere ejecución como Administrador (UAC)

$servicioNombre = "{}"

if (Get-Service -Name $servicioNombre -ErrorAction SilentlyContinue) {{
    Stop-Service -Name $servicioNombre -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
    sc.exe delete $servicioNombre
    Write-Host "Servicio $servicioNombre desinstalado correctamente."
}} else {{
    Write-Host "El servicio $servicioNombre no existe."
}}
"#, SERVICIO_AYUDANTE)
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
            args: HashMap::new(),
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
            args: HashMap::new(),
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &series(), limites());
        assert!(d.permite);
        assert!(!d.requiere_confirmacion);
    }

    #[test]
    fn almacen_formatear_requiere_serie_autorizada() {
        let mut args = HashMap::new();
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
        let mut args = HashMap::new();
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
            args: HashMap::new(),
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &series(), limites());
        assert!(!d.permite);
        assert!(d.motivo.as_ref().unwrap().contains("falta"));
    }

    #[test]
    fn terminal_admin_se_niega_siempre_no_hay_shell_libre() {
        for cmd in ["Get-Disk", "", "a".repeat(9000).as_str()] {
            let mut args = HashMap::new();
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
        assert!(validar_terminal_admin(&HashMap::new()).is_err());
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
                let mut args = HashMap::new();
                args.insert("serie".into(), serie.to_string());
                let p = ParametrosOrden { orden, args, tiempo_max_ms: None };
                assert!(!decidir_orden(&p, true, &series(), limites()).permite, "{:?} con {:?}", orden, serie);
            }
            let mut args = HashMap::new();
            args.insert("serie".into(), "ABC123DEF456".into());
            let p = ParametrosOrden { orden, args, tiempo_max_ms: None };
            assert!(decidir_orden(&p, true, &series(), limites()).permite);
        }
    }

    #[test]
    fn llamador_solo_el_usuario_de_la_sesion() {
        assert!(llamador_autorizado("S-1-5-21-1-2-3-1001", "S-1-5-21-1-2-3-1001"));
        assert!(!llamador_autorizado("S-1-5-21-1-2-3-1002", "S-1-5-21-1-2-3-1001"));
        assert!(!llamador_autorizado("", ""));
        assert!(!llamador_autorizado("S-1-5-18", "S-1-5-21-1-2-3-1001"));
    }

    #[test]
    fn ruta_del_ejecutable_rechaza_inyeccion() {
        assert!(ruta_ejecutable_segura(r"C:\Program Files\StarSeedOS\ayudante.exe"));
        assert!(!ruta_ejecutable_segura(r#"C:\a"; calc; ""#));
        assert!(!ruta_ejecutable_segura(r"C:\a`b.exe"));
        assert!(!ruta_ejecutable_segura(r"ayudante.exe"));
        assert!(!ruta_ejecutable_segura(r"C:\a\..\b.exe"));
        assert!(!ruta_ejecutable_segura(r"C:\a$x.exe"));
    }

    #[test]
    fn formatear_y_logs_rechazan_argumentos_con_inyeccion() {
        let mut a = HashMap::new();
        a.insert("serie".into(), "ABC123".into());
        a.insert("nombre".into(), "x'; calc".into());
        assert!(validar_formatear(&a).is_err());
        let mut a = HashMap::new();
        a.insert("serie".into(), "A;B".into());
        assert!(validar_formatear(&a).is_err());
        assert!(validar_montar(&HashMap::from([("serie".to_string(), "A|B".to_string())])).is_err());
        assert!(validar_logs(&HashMap::from([("filtro".to_string(), "x; calc".to_string())])).is_err());
    }

    #[test]
    fn servicios_solo_starseed() {
        let mut args = HashMap::new();
        args.insert("servicio".into(), "StarSeedMando".into());
        let params = ParametrosOrden {
            orden: OrdenAyudante::ServicioIniciar,
            args,
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &series(), limites());
        assert!(d.permite);

        let mut args = HashMap::new();
        args.insert("servicio".into(), "OtroServicio".into());
        let params = ParametrosOrden {
            orden: OrdenAyudante::ServicioIniciar,
            args,
            tiempo_max_ms: None,
        };
        let d = decidir_orden(&params, true, &series(), limites());
        assert!(!d.permite);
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
        let mut args = HashMap::new();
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
        let mut args = HashMap::new();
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
        let mut args = HashMap::new();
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
        let mut args = HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        let (s, f, n) = validar_formatear(&args).unwrap();
        assert_eq!(f, "NTFS");
        assert_eq!(n, "StarSeed");
    }

    #[test]
    fn validar_formatear_rechaza_formato_invalido() {
        let mut args = HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        args.insert("formato".into(), "EXT4".into());
        let err = validar_formatear(&args).unwrap_err();
        assert!(err.contains("no soportado"));
    }

    #[test]
    fn validar_montar_ok() {
        let mut args = HashMap::new();
        args.insert("serie".into(), "ABC123".into());
        assert_eq!(validar_montar(&args).unwrap(), "ABC123");
    }

    #[test]
    fn validar_logs_defaults() {
        let args = HashMap::new();
        let (filtro, lineas) = validar_logs(&args).unwrap();
        assert_eq!(filtro, None);
        assert_eq!(lineas, 100);
    }

    #[test]
    fn validar_logs_limite() {
        let mut args = HashMap::new();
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

    #[test]
    fn script_instalacion_contiene_nombre_servicio() {
        assert!(script_instalacion_servicio(r#"C:\a"; calc; ""#).is_err());
        let script = script_instalacion_servicio(r"C:\Program Files\StarSeedOS\ayudante.exe").unwrap();
        assert!(script.contains("StarSeedAyudante"));
        assert!(script.contains("New-Service"));
        assert!(script.contains("StartupType Automatic"));
        assert!(script.contains(r"C:\Program Files\StarSeedOS\ayudante.exe"));
    }

    #[test]
    fn script_desinstalacion_contiene_nombre_servicio() {
        let script = script_desinstalacion_servicio();
        assert!(script.contains("StarSeedAyudante"));
        assert!(script.contains("sc.exe delete"));
    }
}