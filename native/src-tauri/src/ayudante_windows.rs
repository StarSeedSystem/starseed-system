//! (TRM1129W) Ayudante privilegiado Windows · cliente de la tubería con nombre.
//! Contrato: architecture/ayudante-privilegiado-estado.md §5.5, architecture/terminal-entre-neuronas.md y
//! architecture/permisos-y-control-del-dispositivo.md §4.
//!
//! La app NO ejecuta PowerShell ni shell: abre `\\.\pipe\starseed-ayudante` (el servicio con ACL propia),
//! envía UNA orden tipada por línea JSON y espera la respuesta con un tope de tiempo. La decisión y la
//! validación se hacen con `ayudante_windows_logica`, y antes de enviar nada se exige «acceso al equipo»
//! desde Rust (`acceso_equipo::exigir`). El registro de cómo se atendió cada orden vive en el servicio
//! (`%ProgramData%\StarSeed OS\ayudante.log`); aquí se anota el lado de la app en el registro encadenado.

use crate::acceso_equipo;
use crate::acceso_equipo_logica as ael;
use crate::ayudante_windows_logica as al;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Webview};

/// Tubería con nombre del servicio. La ACL y el rechazo de clientes remotos los pone el servicio.
pub const TUBERIA_AYUDANTE: &str = r"\\.\pipe\starseed-ayudante";

/// Tope de ejecución de una orden (15 min: operaciones de disco pueden tardar).
pub const TIEMPO_ORDEN_MAX_MS: u64 = 15 * 60 * 1000;

/// Margen extra sobre el tope de la orden para esperar la respuesta del servicio.
const MARGEN_TUBERIA_MS: u64 = 5_000;

static AYUDANTE_INSTALADO: AtomicBool = AtomicBool::new(false);
static INSTALANDO: AtomicBool = AtomicBool::new(false);
static EJECUTANDO: AtomicBool = AtomicBool::new(false);

fn tomar_ejecucion() -> bool {
    !EJECUTANDO.swap(true, Ordering::SeqCst)
}

fn soltar_ejecucion() {
    EJECUTANDO.store(false, Ordering::SeqCst);
}

/// Parámetros que manda la web para ejecutar una orden tipada.
#[derive(Debug, Deserialize)]
pub struct EjecutarParams {
    orden: al::OrdenAyudante,
    args: HashMap<String, String>,
    tiempo_max_ms: Option<u64>,
}

/// Resultado que devuelve el ayudante (mismo formato JSON que `ayudante_windows_logica`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EjecutarResultado {
    exito: bool,
    salida: Option<String>,
    error: Option<String>,
    codigo: Option<i32>,
}

/// Estado actual del ayudante (para la web).
#[derive(Serialize, Clone)]
pub struct EstadoAyudante {
    pub instalado: bool,
    pub disponible: bool,
    pub motivo: String,
    pub version_contrato: u32,
}

// ─── Utilidades puras (se prueban en cualquier sistema) ───

/// Tope de ejecución pedido, acotado a un rango razonable.
pub fn tiempo_orden_ms(pedido: Option<u64>) -> u64 {
    pedido
        .unwrap_or(al::LimitesAyudante::default().tiempo_max_ms)
        .clamp(1_000, TIEMPO_ORDEN_MAX_MS)
}

/// Lo que el cliente espera la respuesta: el tope de la orden más un margen.
pub fn tiempo_espera_ms(pedido: Option<u64>) -> u64 {
    tiempo_orden_ms(pedido).saturating_add(MARGEN_TUBERIA_MS)
}

/// Serializa una orden como UNA línea JSON (el mismo contrato que lee el servicio).
/// `serde_json` escapa los saltos de línea de los argumentos, así que nunca se parten en dos órdenes.
pub fn linea_peticion(parametros: &al::ParametrosOrden) -> Result<String, String> {
    let json = serde_json::to_string(parametros).map_err(|e| format!("serializar la orden: {e}"))?;
    Ok(format!("{json}\n"))
}

/// Convierte la respuesta del ayudante (una línea JSON) en el resultado de la app.
pub fn leer_respuesta(linea: &str) -> Result<EjecutarResultado, String> {
    let texto = linea.trim();
    if texto.is_empty() {
        return Err("el ayudante cerró la tubería sin responder".into());
    }
    serde_json::from_str::<EjecutarResultado>(texto)
        .map_err(|e| format!("respuesta del ayudante ilegible: {e}"))
}

/// Última defensa antes de escribir en la tubería: los argumentos que se vuelven identificadores
/// (serie, servicio, nombre de volumen, filtro) solo llevan letras, cifras y `_ - .`.
pub fn argumentos_seguros(args: &HashMap<String, String>) -> Result<(), String> {
    for clave in ["serie", "servicio", "nombre", "filtro"] {
        if let Some(valor) = args.get(clave) {
            if !al::identificador_seguro(valor) {
                return Err(format!("el argumento «{clave}» lleva caracteres no permitidos"));
            }
        }
    }
    Ok(())
}

// ─── Tubería con nombre ───

/// Abre la tubería, envía la orden y espera la respuesta, todo con un tope de tiempo.
/// El trabajo bloqueante vive en su hilo: un servicio colgado no cuelga el runtime de Tauri.
fn enviar_por_tuberia(linea: String, espera: Duration) -> Result<EjecutarResultado, String> {
    let (aviso, respuesta) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = aviso.send(conversar(linea));
    });
    match respuesta.recv_timeout(espera) {
        Ok(r) => r,
        Err(_) => Err(format!("el ayudante no respondió en {} s", espera.as_secs())),
    }
}

#[cfg(target_os = "windows")]
fn conversar(linea: String) -> Result<EjecutarResultado, String> {
    use std::io::{BufRead, BufReader, Write};
    let mut tuberia = std::fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(TUBERIA_AYUDANTE)
        .map_err(|e| format!("no se pudo abrir la tubería del ayudante: {e}"))?;
    tuberia
        .write_all(linea.as_bytes())
        .map_err(|e| format!("no se pudo enviar la orden: {e}"))?;
    tuberia.flush().map_err(|e| format!("no se pudo vaciar la tubería: {e}"))?;
    let mut lector = BufReader::new(tuberia);
    let mut respuesta = String::new();
    lector
        .read_line(&mut respuesta)
        .map_err(|e| format!("no se pudo leer la respuesta: {e}"))?;
    leer_respuesta(&respuesta)
}

#[cfg(not(target_os = "windows"))]
fn conversar(_linea: String) -> Result<EjecutarResultado, String> {
    Err("el ayudante privilegiado solo existe en Windows".into())
}

// ─── Configuración y registro de la app ───

/// Series de discos autorizadas para formatear (se cargan desde configuración).
fn series_autorizadas(app: &AppHandle) -> Vec<String> {
    // Por defecto: lista vacía (nadie puede formatear hasta que se configure).
    if let Ok(ruta) = ruta_config(app) {
        if let Ok(texto) = std::fs::read_to_string(ruta) {
            if let Ok(v) = serde_json::from_str::<Vec<String>>(&texto) {
                return v;
            }
        }
    }
    Vec::new()
}

fn ruta_config(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|d| d.join("ayudante-series-autorizadas.json"))
        .map_err(|e| format!("sin carpeta de configuración: {e}"))
}

/// Dónde se guarda el registro encadenado del lado de la app.
fn ruta_registro(_app: &AppHandle) -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("APPDATA"))
        .map(|h| PathBuf::from(h).join("StarSeed OS/Logs/ayudante.log"))
}

/// Escribe una línea en el registro encadenado del ayudante (y una corta en `enlaces.log`).
fn anotar_registro(app: &AppHandle, evento: &str, origen: &str, detalle: &str) {
    let t = crate::ble::iso_utc(pared_ms());
    if let Some(ruta) = ruta_registro(app) {
        if let Some(d) = ruta.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        let anterior = std::fs::read_to_string(&ruta)
            .map(|t| ael::ultimo_hash(&t))
            .unwrap_or_else(|_| ael::INICIO_CADENA.to_string());
        let linea = ael::linea_registro(&anterior, &t, evento, origen, detalle);
        use std::io::Write;
        let _ = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&ruta)
            .and_then(|mut f| writeln!(f, "{linea}"));
    }
    let ruta_enlaces = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("APPDATA"))
        .map(|h| PathBuf::from(h).join("StarSeed OS/Logs/enlaces.log"));
    if let Some(ruta) = ruta_enlaces {
        let linea = format!(
            "{} [ayudante] {}",
            crate::ble::iso_utc(pared_ms()),
            crate::ble::linea_limpia(evento, 120)
        );
        let _ = crate::ble::anexar_rotando(&ruta, &[linea], 4 * 1024 * 1024);
    }
}

fn pared_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn origen_de(webview: &Webview) -> String {
    crate::prestamo_ventana::origen_de_webview(webview)
}

fn origen_permitido(origen: &str) -> bool {
    crate::prestamo_ventana_logica::origen_puede_prestar(origen)
}

// ─── Estado del servicio ───

/// Interpreta el código de `sc.exe query`: 0 = existe, 1060 = no existe; cualquier otro
/// código (p. ej. 5, acceso denegado) es un error de verdad y no se confunde con «no instalado».
pub fn interpretar_consulta_servicio(codigo: Option<i32>) -> Result<bool, String> {
    match codigo {
        Some(0) => Ok(true),
        Some(1060) => Ok(false),
        Some(c) => Err(format!("sc.exe query devolvió el código {c}")),
        None => Err("sc.exe query terminó sin código de salida".into()),
    }
}

/// Verifica si el servicio Windows existe (`sc.exe query`; ningún shell).
fn verificar_servicio_existe() -> Result<bool, String> {
    let salida = Command::new("sc.exe")
        .args(["query", al::SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe query: {e}"))?;
    interpretar_consulta_servicio(salida.status.code())
}

fn estado(app: &AppHandle) -> EstadoAyudante {
    let mut instalado = AYUDANTE_INSTALADO.load(Ordering::SeqCst);
    let (disponible, motivo) = if !crate::nativa::es_starseed_os(app) {
        (false, "Solo StarSeed OS usa el ayudante privilegiado".into())
    } else if !cfg!(target_os = "windows") {
        (false, "El ayudante como servicio Windows solo existe en Windows".into())
    } else {
        match verificar_servicio_existe() {
            Ok(existe) => {
                if existe != instalado {
                    AYUDANTE_INSTALADO.store(existe, Ordering::SeqCst);
                    instalado = existe;
                }
                (true, String::new())
            }
            Err(e) => (false, format!("error verificando el servicio: {e}")),
        }
    };
    EstadoAyudante {
        instalado,
        disponible,
        motivo,
        version_contrato: al::VERSION_CONTRATO,
    }
}

#[tauri::command]
pub fn ayudante_estado(app: AppHandle) -> EstadoAyudante {
    estado(&app)
}

/// Ruta del `ayudante.exe` que dejó el instalador junto a los recursos de la app.
fn ruta_ayudante(app: &AppHandle) -> Result<String, String> {
    let ruta = app
        .path()
        .resource_dir()
        .map_err(|e| format!("sin carpeta de recursos: {e}"))?
        .join("ayudante.exe");
    let texto = ruta.to_string_lossy().to_string();
    if !ruta.is_file() {
        return Err(format!("falta {texto}: el instalador no dejó el ayudante"));
    }
    if !al::ruta_ejecutable_segura(&texto) {
        return Err("la ruta del ayudante no está permitida".into());
    }
    Ok(texto)
}

// ─── Instalación y desinstalación del servicio (sin PowerShell) ───

/// Registra el servicio con `sc.exe` y argumentos separados. Normalmente lo deja el instalador
/// perMachine (hooks NSIS); esto solo lo repara desde una app elevada.
#[tauri::command]
pub async fn ayudante_instalar(app: AppHandle, webview: Webview) -> Result<EstadoAyudante, String> {
    if !crate::nativa::es_starseed_os(&app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    if !origen_permitido(&origen_de(&webview)) {
        return Err("origen-no-permitido".into());
    }
    let origen = acceso_equipo::exigir(&app, &webview, "instalar el ayudante privilegiado")?;

    if INSTALANDO.swap(true, Ordering::SeqCst) {
        return Err("instalacion-en-curso".into());
    }
    anotar_registro(&app, "instalacion-pedida", &origen, "la persona pidió instalar el ayudante");
    let resultado = instalar_servicio_nativo(&app);
    INSTALANDO.store(false, Ordering::SeqCst);

    match resultado {
        Ok(()) => {
            AYUDANTE_INSTALADO.store(true, Ordering::SeqCst);
            anotar_registro(&app, "instalado", &origen, "servicio StarSeedAyudante registrado");
            Ok(estado(&app))
        }
        Err(e) => {
            anotar_registro(&app, "instalacion-fallida", &origen, &e);
            Err(e)
        }
    }
}

fn instalar_servicio_nativo(app: &AppHandle) -> Result<(), String> {
    if verificar_servicio_existe()? {
        return Ok(());
    }
    let ruta = ruta_ayudante(app)?;
    let salida = Command::new("sc.exe")
        .args([
            "create",
            al::SERVICIO_AYUDANTE,
            "binPath=",
            &ruta,
            "DisplayName=",
            "StarSeed Ayudante",
            "start=",
            "auto",
        ])
        .output()
        .map_err(|e| format!("sc.exe create: {e}"))?;
    if salida.status.code() != Some(0) {
        let detalle = String::from_utf8_lossy(&salida.stderr);
        return Err(format!("sc.exe create falló (¿administrador?): {}", detalle.trim()));
    }
    // Recuperación: reiniciar tras un fallo (máximo tres veces, reset diario). Best effort.
    let _ = Command::new("sc.exe")
        .args([
            "failure",
            al::SERVICIO_AYUDANTE,
            "reset=",
            "86400",
            "actions=",
            "restart/60000/restart/60000/restart/60000",
        ])
        .output();
    let arranque = Command::new("sc.exe")
        .args(["start", al::SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe start: {e}"))?;
    // 1056 = ya estaba corriendo.
    if !matches!(arranque.status.code(), Some(0) | Some(1056)) {
        let detalle = String::from_utf8_lossy(&arranque.stderr);
        return Err(format!("sc.exe start falló: {}", detalle.trim()));
    }
    Ok(())
}

#[tauri::command]
pub async fn ayudante_desinstalar(app: AppHandle, webview: Webview) -> Result<EstadoAyudante, String> {
    if !crate::nativa::es_starseed_os(&app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    if !origen_permitido(&origen_de(&webview)) {
        return Err("origen-no-permitido".into());
    }
    let origen = origen_de(&webview);
    anotar_registro(&app, "desinstalacion-pedida", &origen, "la persona pidió desinstalar el ayudante");

    match desinstalar_servicio_nativo() {
        Ok(()) => {
            AYUDANTE_INSTALADO.store(false, Ordering::SeqCst);
            anotar_registro(&app, "desinstalado", &origen, "servicio StarSeedAyudante quitado");
            Ok(estado(&app))
        }
        Err(e) => {
            anotar_registro(&app, "desinstalacion-fallida", &origen, &e);
            Err(e)
        }
    }
}

fn desinstalar_servicio_nativo() -> Result<(), String> {
    if !verificar_servicio_existe()? {
        return Ok(());
    }
    let _ = Command::new("sc.exe")
        .args(["stop", al::SERVICIO_AYUDANTE])
        .output();
    std::thread::sleep(Duration::from_millis(1_000));
    let salida = Command::new("sc.exe")
        .args(["delete", al::SERVICIO_AYUDANTE])
        .output()
        .map_err(|e| format!("sc.exe delete: {e}"))?;
    if salida.status.code() != Some(0) {
        let detalle = String::from_utf8_lossy(&salida.stderr);
        return Err(format!("sc.exe delete falló (¿administrador?): {}", detalle.trim()));
    }
    Ok(())
}

// ─── Ejecución de una orden por la tubería ───

/// Ejecuta una orden tipada del ayudante privilegiado.
/// Requiere «acceso al equipo» comprobado en Rust ANTES de enviar nada por la tubería.
#[tauri::command]
pub async fn ayudante_ejecutar(
    app: AppHandle,
    webview: Webview,
    params: EjecutarParams,
) -> Result<EjecutarResultado, String> {
    if !crate::nativa::es_starseed_os(&app) || webview.label() != "main" {
        return Err("no-aplica".into());
    }
    if !origen_permitido(&origen_de(&webview)) {
        return Err("origen-no-permitido".into());
    }

    // Puerta nativa (nivel administrador del aparato) ANTES de tocar la tubería.
    let origen = acceso_equipo::exigir(&app, &webview, "ejecutar una orden del ayudante")?;

    if !tomar_ejecucion() {
        return Err("ocupado".into());
    }
    let resultado = despachar(&app, &params, &origen).await;
    soltar_ejecucion();
    resultado
}

async fn despachar(
    app: &AppHandle,
    params: &EjecutarParams,
    origen: &str,
) -> Result<EjecutarResultado, String> {
    let instalado = verificar_servicio_existe().unwrap_or_else(|_| AYUDANTE_INSTALADO.load(Ordering::SeqCst));
    AYUDANTE_INSTALADO.store(instalado, Ordering::SeqCst);

    let ms = tiempo_orden_ms(params.tiempo_max_ms);
    let parametros = al::ParametrosOrden {
        orden: params.orden,
        args: params.args.clone(),
        tiempo_max_ms: Some(ms),
    };
    let limites = al::LimitesAyudante { tiempo_max_ms: ms, salida_max_bytes: 500_000 };

    let decision = al::decidir_orden(&parametros, instalado, &series_autorizadas(app), limites);
    if !decision.permite {
        let motivo = decision.motivo.unwrap_or_else(|| "orden no permitida".into());
        anotar_registro(app, "rechazada", origen, &format!("[{:?}] {motivo}", params.orden));
        return Err(motivo);
    }
    if decision.requiere_confirmacion {
        anotar_registro(app, "a-confirmar", origen, &format!("[{:?}] la página ya pidió confirmación", params.orden));
    }
    if let Err(e) = argumentos_seguros(&parametros.args) {
        anotar_registro(app, "rechazada", origen, &format!("[{:?}] {e}", params.orden));
        return Err(e);
    }

    let linea = match linea_peticion(&parametros) {
        Ok(l) => l,
        Err(e) => {
            anotar_registro(app, "rechazada", origen, &e);
            return Err(e);
        }
    };
    anotar_registro(app, "enviada", origen, &format!("[{:?}] por la tubería", params.orden));

    let espera = Duration::from_millis(tiempo_espera_ms(params.tiempo_max_ms));
    let enviado = tauri::async_runtime::spawn_blocking(move || enviar_por_tuberia(linea, espera)).await;

    match enviado {
        Ok(Ok(r)) => {
            let codigo = r.codigo.map(|c| c.to_string()).unwrap_or_else(|| "señal".into());
            anotar_registro(app, "terminada", origen, &format!("[{:?}] código {codigo}", params.orden));
            Ok(r)
        }
        Ok(Err(e)) => {
            anotar_registro(app, "fallo", origen, &e);
            Err(e)
        }
        Err(e) => {
            let error = format!("tarea de la tubería: {e}");
            anotar_registro(app, "fallo", origen, &error);
            Err(error)
        }
    }
}

// ─── Pruebas ───

#[cfg(test)]
mod pruebas {
    use super::*;

    fn parametros(orden: al::OrdenAyudante, args: HashMap<String, String>) -> al::ParametrosOrden {
        al::ParametrosOrden { orden, args, tiempo_max_ms: Some(30_000) }
    }

    #[test]
    fn la_peticion_es_una_sola_linea_json() {
        let linea = linea_peticion(&parametros(al::OrdenAyudante::AlmacenesEstado, HashMap::new())).unwrap();
        assert_eq!(linea.matches('\n').count(), 1);
        assert!(linea.ends_with('\n'));
        let cuerpo = &linea[..linea.len() - 1];
        let v: serde_json::Value = serde_json::from_str(cuerpo).unwrap();
        assert_eq!(v["orden"], "almacenes_estado");
        assert_eq!(v["tiempo_max_ms"].as_u64(), Some(30_000));
    }

    #[test]
    fn un_salto_en_un_argumento_no_parte_la_peticion() {
        let mut args = HashMap::new();
        args.insert("serie".into(), "a\nb".into());
        let linea = linea_peticion(&parametros(al::OrdenAyudante::AlmacenSalud, args)).unwrap();
        assert_eq!(linea.matches('\n').count(), 1, "un argumento no puede inyectar otra orden");
        assert!(linea.contains("a\\nb"));
    }

    #[test]
    fn los_identificadores_se_vuelven_a_validar_antes_de_enviar() {
        assert!(argumentos_seguros(&HashMap::new()).is_ok());
        let mut ok = HashMap::new();
        ok.insert("serie".into(), "ABC-123_x.9".into());
        ok.insert("servicio".into(), "StarSeedMando".into());
        assert!(argumentos_seguros(&ok).is_ok());
        for (clave, valor) in [
            ("serie", "X; calc"),
            ("servicio", "StarSeed; Remove-Item"),
            ("nombre", "a b"),
            ("filtro", "a|b"),
        ] {
            let mut args = HashMap::new();
            args.insert(clave.into(), valor.into());
            assert!(argumentos_seguros(&args).is_err(), "{clave} aceptó {valor}");
        }
    }

    #[test]
    fn la_respuesta_del_servicio_se_lee() {
        let r = leer_respuesta(r#"{"exito":true,"salida":"ok","error":null,"codigo":0}"#).unwrap();
        assert!(r.exito);
        assert_eq!(r.salida.as_deref(), Some("ok"));
        assert_eq!(r.error, None);
        assert_eq!(r.codigo, Some(0));
    }

    #[test]
    fn una_respuesta_vacia_o_rota_se_rechaza() {
        assert!(leer_respuesta("   ").is_err());
        assert!(leer_respuesta("no es json").is_err());
        assert!(leer_respuesta(r#"{"exito":"si"}"#).is_err());
    }

    #[test]
    fn el_tiempo_de_espera_tiene_margen_y_tope() {
        assert_eq!(tiempo_orden_ms(None), 60_000);
        assert_eq!(tiempo_orden_ms(Some(0)), 1_000);
        assert_eq!(tiempo_orden_ms(Some(1_000)), 1_000);
        assert_eq!(tiempo_orden_ms(Some(u64::MAX)), TIEMPO_ORDEN_MAX_MS);
        assert_eq!(tiempo_espera_ms(None), 65_000);
        assert_eq!(tiempo_espera_ms(Some(u64::MAX)), TIEMPO_ORDEN_MAX_MS + MARGEN_TUBERIA_MS);
    }

    #[test]
    fn la_tuberia_tiene_el_nombre_del_contrato() {
        assert_eq!(TUBERIA_AYUDANTE, r"\\.\pipe\starseed-ayudante");
    }

    #[test]
    fn la_consulta_del_servicio_distingue_inexistente_de_error() {
        assert_eq!(interpretar_consulta_servicio(Some(0)), Ok(true));
        assert_eq!(interpretar_consulta_servicio(Some(1060)), Ok(false));
        assert!(interpretar_consulta_servicio(Some(5)).is_err());
        assert!(interpretar_consulta_servicio(None).is_err());
    }

    #[test]
    fn el_estado_serializa_para_la_web() {
        let e = EstadoAyudante {
            instalado: true,
            disponible: true,
            motivo: String::new(),
            version_contrato: al::VERSION_CONTRATO,
        };
        let json = serde_json::to_string(&e).unwrap();
        assert!(json.contains("\"instalado\":true"));
        assert!(json.contains("\"version_contrato\":1"));
    }

    #[test]
    fn los_parametros_de_la_web_deserializan() {
        let json = r#"{"orden":"almacenes_estado","args":{},"tiempo_max_ms":30000}"#;
        let p: EjecutarParams = serde_json::from_str(json).unwrap();
        assert_eq!(p.orden, al::OrdenAyudante::AlmacenesEstado);
        assert_eq!(p.tiempo_max_ms, Some(30_000));
    }
}

