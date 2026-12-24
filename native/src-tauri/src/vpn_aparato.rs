// ═══════════════════════════════════════════════════════════════════════════
// vpn_aparato — la VPN de TODO el aparato, integrada en cada sistema (VPN1224B, 2026-12-24).
// Contrato: architecture/vpn-y-malla-1223.md.
// ---------------------------------------------------------------------------
// No hace falta ninguna app externa. Quién abre el túnel:
//   · Android: la biblioteca de WireGuard dentro de la app (VpnAparatoStarSeed.kt), con la VPN propia de Android.
//   · Linux: NetworkManager, que ya sabe WireGuard; la VPN sale en el menú de red del sistema.
//   · Mac y Windows: `starseed-vpn` (native/vpn-sistema), que viaja junto a la app y pide el permiso de administrador una vez.
// Encender contesta enseguida: la web pregunta `vpn_aparato_estado` hasta que el servidor responde.
// Poner una VPN decide por dónde sale todo el internet del aparato: se confirma en un diálogo que la página no puede contestar.
// Nada de lo que se devuelve lleva claves.
// ═══════════════════════════════════════════════════════════════════════════

use crate::vpn_aparato_logica::{self as l, Conf, EstadoVpnAparato};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

/// Un cambio a la vez: el sistema tampoco admite dos.
static UNA: Mutex<()> = Mutex::new(());

#[cfg_attr(not(desktop), allow(dead_code))]
enum Orden {
    Guardar(Box<Conf>, String),
    Encender,
    Apagar,
    Quitar,
    Automatica(bool),
    Actualizar,
}

// ─────────────────────────────── Comandos ───────────────────────────────

#[tauri::command]
pub async fn vpn_aparato_estado(app: AppHandle) -> EstadoVpnAparato {
    tauri::async_runtime::spawn_blocking(move || estado(&app)).await.unwrap_or_default()
}

/// Pone este servidor (y quita el que hubiera). Queda apagada hasta que la persona la encienda.
#[tauri::command]
pub async fn vpn_aparato_guardar(app: AppHandle, webview: tauri::Webview, nombre: String, conf: String) -> Result<EstadoVpnAparato, String> {
    exigir(&app, &webview)?;
    let c = Conf::leer(&conf)?;
    let origen = webview.url().map(|u| u.origin().ascii_serialization()).unwrap_or_default();
    let dijo = confirmar(&app, l::texto_confirmar(&nombre, &c)).await;
    if !dijo || webview.url().map(|u| u.origin().ascii_serialization()).unwrap_or_default() != origen {
        return Err("No la añadiste. No ha cambiado nada.".into());
    }
    hacer(app, Orden::Guardar(Box::new(c), l::limpiar_nombre(&nombre))).await
}

#[tauri::command]
pub async fn vpn_aparato_encender(app: AppHandle, webview: tauri::Webview) -> Result<EstadoVpnAparato, String> {
    exigir(&app, &webview)?;
    hacer(app, Orden::Encender).await
}

#[tauri::command]
pub async fn vpn_aparato_apagar(app: AppHandle, webview: tauri::Webview) -> Result<EstadoVpnAparato, String> {
    exigir(&app, &webview)?;
    hacer(app, Orden::Apagar).await
}

#[tauri::command]
pub async fn vpn_aparato_quitar(app: AppHandle, webview: tauri::Webview) -> Result<EstadoVpnAparato, String> {
    exigir(&app, &webview)?;
    hacer(app, Orden::Quitar).await
}

/// Que se encienda sola al arrancar el aparato. En Android lo decide la persona en la pantalla de VPN del sistema.
#[tauri::command]
pub async fn vpn_aparato_automatica(app: AppHandle, webview: tauri::Webview, activa: bool) -> Result<EstadoVpnAparato, String> {
    exigir(&app, &webview)?;
    hacer(app, Orden::Automatica(activa)).await
}

/// Mac y Windows: cambia la parte instalada con permiso de administrador por la de esta versión de la app.
#[tauri::command]
pub async fn vpn_aparato_actualizar(app: AppHandle, webview: tauri::Webview) -> Result<EstadoVpnAparato, String> {
    exigir(&app, &webview)?;
    hacer(app, Orden::Actualizar).await
}

/// La ventana principal de StarSeed OS. (El origen de la página lo acota la capability.)
fn exigir(app: &AppHandle, webview: &tauri::Webview) -> Result<(), String> {
    if !crate::nativa::es_starseed_os(app) || webview.label() != "main" {
        return Err("La VPN del aparato solo se cambia desde la ventana principal de StarSeed OS.".into());
    }
    Ok(())
}

const TITULO: &str = "¿Poner esta VPN en todo el aparato?";

#[cfg(desktop)]
async fn confirmar(app: &AppHandle, texto: String) -> bool {
    crate::acceso_equipo::dialogo(app, TITULO, texto, "Poner", "No").await
}

#[cfg(mobile)]
async fn confirmar(app: &AppHandle, texto: String) -> bool {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    let d = app.dialog().message(texto).title(TITULO).buttons(MessageDialogButtons::OkCancelCustom("Poner".into(), "No".into()));
    tauri::async_runtime::spawn_blocking(move || d.blocking_show()).await.unwrap_or(false)
}

async fn hacer(app: AppHandle, orden: Orden) -> Result<EstadoVpnAparato, String> {
    let r = tauri::async_runtime::spawn_blocking(move || {
        let _una = UNA.lock().unwrap_or_else(|e| e.into_inner());
        let nombre = match &orden {
            Orden::Guardar(_, n) => Some(n.clone()),
            _ => None,
        };
        let quitar = matches!(orden, Orden::Quitar);
        sistema::hacer(&app, orden)?;
        if let Some(nombre) = nombre {
            recordar(&app, |r| r.nombre = nombre);
        }
        if quitar {
            recordar(&app, |r| *r = l::Recuerdo::default());
        }
        Ok(estado(&app))
    });
    r.await.map_err(|_| "La VPN del aparato no contestó.".to_string())?
}

fn estado(app: &AppHandle) -> EstadoVpnAparato {
    let mut e = sistema::estado(app);
    e.version = l::VERSION_VPN_APARATO;
    e.plataforma = std::env::consts::OS.into();
    if e.motor.fase != l::Fase::SinPoner {
        e.nombre = Some(recuerdo(app).nombre).filter(|n| !n.is_empty());
    }
    e
}

#[allow(dead_code)]
fn no_disponible(metodo: &str, motivo: &str) -> EstadoVpnAparato {
    EstadoVpnAparato { metodo: metodo.into(), motivo: Some(motivo.into()), ..Default::default() }
}

// ─────────────────────────────── Lo que recuerda la app: el nombre y, en Linux, la conexión ───────────────────────────────

fn ruta_recuerdo(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("vpn-aparato.json"))
}

fn recuerdo(app: &AppHandle) -> l::Recuerdo {
    ruta_recuerdo(app).and_then(|r| std::fs::read_to_string(r).ok()).and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn recordar(app: &AppHandle, cambio: impl FnOnce(&mut l::Recuerdo)) {
    let mut r = recuerdo(app);
    cambio(&mut r);
    if let (Some(ruta), Ok(t)) = (ruta_recuerdo(app), serde_json::to_string(&r)) {
        let _ = ruta.parent().map(std::fs::create_dir_all);
        let _ = std::fs::write(ruta, t);
    }
}

// ─────────────────────────────── Mac y Windows: el ejecutable que va con la app ───────────────────────────────

#[cfg(any(target_os = "macos", windows))]
mod sistema {
    use super::*;
    use std::io::Write;
    use std::process::{Command, Stdio};

    const METODO: &str = if cfg!(windows) { "wireguard-windows" } else { "starseed-mac" };

    fn ejecutable() -> Option<std::path::PathBuf> {
        let r = std::env::current_exe().ok()?.parent()?.join(if cfg!(windows) { "starseed-vpn.exe" } else { "starseed-vpn" });
        r.is_file().then_some(r)
    }

    fn correr(args: &[&str], entrada: Option<&str>) -> Result<serde_json::Value, String> {
        let mut c = Command::new(ejecutable().ok_or("Esta versión de la app no trae la VPN del aparato.")?);
        c.args(args).stdin(if entrada.is_some() { Stdio::piped() } else { Stdio::null() }).stdout(Stdio::piped()).stderr(Stdio::null());
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000); // CREATE_NO_WINDOW
        let mal = |e: std::io::Error| format!("No se pudo abrir la VPN del aparato: {e}");
        let mut hijo = c.spawn().map_err(mal)?;
        if let (Some(t), Some(mut s)) = (entrada, hijo.stdin.take()) {
            s.write_all(t.as_bytes()).map_err(mal)?;
        }
        let j: serde_json::Value = serde_json::from_slice(&hijo.wait_with_output().map_err(mal)?.stdout).map_err(|_| "La VPN del aparato no contestó.")?;
        match j["mensaje"].as_str() {
            Some(m) if j["ok"] == false => Err(m.into()),
            _ => Ok(j),
        }
    }

    pub fn estado(_: &AppHandle) -> EstadoVpnAparato {
        let leido = correr(&["estado"], None).and_then(|j| serde_json::from_value(j).map_err(|e| e.to_string()));
        match leido {
            Ok(motor) => EstadoVpnAparato { disponible: true, metodo: METODO.into(), motor, ..Default::default() },
            Err(e) => no_disponible(METODO, &e),
        }
    }

    pub fn hacer(_: &AppHandle, orden: Orden) -> Result<(), String> {
        let r = match orden {
            Orden::Guardar(c, _) => correr(&["poner"], Some(&c.a_texto(false))),
            Orden::Encender => correr(&["encender"], None),
            Orden::Apagar => correr(&["apagar"], None),
            Orden::Quitar => correr(&["quitar"], None),
            Orden::Automatica(si) => correr(&["automatica", if si { "si" } else { "no" }], None),
            Orden::Actualizar => correr(&["actualizar"], None),
        };
        r.map(|_| ())
    }
}

// ─────────────────────────────── Linux: NetworkManager ───────────────────────────────

#[cfg(target_os = "linux")]
mod sistema {
    use super::*;
    use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};

    const METODO: &str = "networkmanager";

    fn nmcli(args: &[&str]) -> Result<String, String> {
        let mut c = std::process::Command::new("nmcli");
        c.args(args).env("LC_ALL", "C.UTF-8").env("LANGUAGE", "").stdin(std::process::Stdio::null());
        crate::entorno_hijos::aplicar_a_comando(&mut c);
        let s = c.output().map_err(|_| "Este Linux no usa NetworkManager.")?;
        if s.status.success() {
            return Ok(String::from_utf8_lossy(&s.stdout).into_owned());
        }
        let e = String::from_utf8_lossy(&s.stderr);
        Err(if e.contains("not authorized") || e.contains("Insufficient privileges") {
            "Este usuario no tiene permiso para cambiar la red del equipo.".into()
        } else {
            format!("NetworkManager no lo aceptó: {}", l::acotar(e.trim().trim_start_matches("Error: ")))
        })
    }

    /// La conexión que puso la app, si sigue ahí: la persona puede haberla borrado en los ajustes de red.
    fn conexion(app: &AppHandle) -> Result<Option<(String, bool, String)>, String> {
        let lista = nmcli(&["-t", "-f", "UUID,AUTOCONNECT,STATE", "connection", "show"])?;
        Ok(recuerdo(app).uuid.and_then(|u| l::conexion_nm(&lista, &u).map(|(sola, e)| (u, sola, e))))
    }

    fn trafico(cual: &str) -> Option<u64> {
        std::fs::read_to_string(format!("/sys/class/net/{}/statistics/{cual}", l::TUNEL)).ok()?.trim().parse().ok()
    }

    pub fn estado(app: &AppHandle) -> EstadoVpnAparato {
        let c = match conexion(app) {
            Ok(c) => c,
            Err(e) => return no_disponible(METODO, &e),
        };
        let mut e = EstadoVpnAparato { disponible: true, metodo: METODO.into(), ..Default::default() };
        let Some((_, sola, estado)) = c else { return e };
        e.motor.automatica = sola;
        e.motor.fase = l::Fase::Apagada;
        if estado.starts_with("activat") {
            // Los saludos solo los ve el administrador: si llega algo, el servidor contesta.
            (e.motor.recibidos, e.motor.enviados) = (trafico("rx_bytes"), trafico("tx_bytes"));
            let (llega, sale) = (e.motor.recibidos.unwrap_or(0), e.motor.enviados.unwrap_or(0));
            e.motor.fase = if llega > 0 { l::Fase::Encendida } else { l::Fase::Conectando };
            if llega == 0 && sale > 20_000 {
                e.motor.error = Some("El servidor no contesta. Hasta que conteste o la apagues, no sale nada por fuera de la VPN.".into());
            }
        }
        e
    }

    pub fn hacer(app: &AppHandle, orden: Orden) -> Result<(), String> {
        let puesta = conexion(app)?;
        if let Orden::Guardar(c, nombre) = orden {
            let uuid = importar(&c.a_texto(false))?;
            // Nace encendida y automática; aquí las dos cosas las decide la persona.
            let lista = nmcli(&["connection", "modify", "uuid", &uuid, "connection.autoconnect", "no", "connection.id", &format!("StarSeed · {nombre}")])
                .and_then(|_| nmcli(&["-t", "-f", "UUID,AUTOCONNECT,STATE", "connection", "show"]));
            if lista.as_deref().ok().and_then(|t| l::conexion_nm(t, &uuid)).is_some_and(|(_, e)| !e.is_empty()) {
                let _ = nmcli(&["connection", "down", "uuid", &uuid]);
            }
            if let Err(e) = lista {
                let _ = nmcli(&["connection", "delete", "uuid", &uuid]);
                return Err(e);
            }
            if let Some((vieja, ..)) = puesta {
                let _ = nmcli(&["connection", "delete", "uuid", &vieja]);
            }
            recordar(app, |r| r.uuid = Some(uuid));
            return Ok(());
        }
        let Some((uuid, _, estado)) = puesta else {
            return if matches!(orden, Orden::Quitar | Orden::Apagar) { Ok(()) } else { Err("No hay ninguna VPN puesta en este aparato.".into()) };
        };
        match orden {
            Orden::Encender => nmcli(&["--wait", "20", "connection", "up", "uuid", &uuid]),
            Orden::Apagar if estado.is_empty() => return Ok(()),
            Orden::Apagar => nmcli(&["connection", "down", "uuid", &uuid]),
            Orden::Quitar => nmcli(&["connection", "delete", "uuid", &uuid]),
            Orden::Automatica(si) => nmcli(&["connection", "modify", "uuid", &uuid, "connection.autoconnect", if si { "yes" } else { "no" }]),
            Orden::Guardar(..) | Orden::Actualizar => return Ok(()),
        }
        .map(|_| ())
    }

    /// NetworkManager solo importa de un archivo, y del nombre saca el del túnel. Vive un instante en una carpeta propia.
    fn importar(texto: &str) -> Result<String, String> {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
        let dir = std::env::temp_dir().join(format!("starseed-vpn-{}-{t}", std::process::id()));
        let mal = |e: std::io::Error| format!("No se pudo preparar la VPN: {e}");
        std::fs::DirBuilder::new().mode(0o700).create(&dir).map_err(mal)?;
        let ruta = dir.join(format!("{}.conf", l::TUNEL));
        let r = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(&ruta)
            .and_then(|mut f| std::io::Write::write_all(&mut f, texto.as_bytes()))
            .map_err(mal)
            .and_then(|_| nmcli(&["connection", "import", "type", "wireguard", "file", &ruta.to_string_lossy()]));
        let _ = std::fs::remove_dir_all(&dir);
        l::uuid_de_importar(&r?).ok_or_else(|| "NetworkManager no dijo qué conexión creó.".into())
    }
}

// ─────────────────────────────── Android: archivos con VpnAparatoStarSeed.kt ───────────────────────────────

/// Lo que dice Kotlin. None si este APK no trae la VPN del aparato.
#[cfg(target_os = "android")]
pub fn estado_android() -> Option<l::EstadoKotlin> {
    let t = std::fs::read_to_string(crate::android::dir_datos()?.join(l::CARPETA_ANDROID).join(l::ESTADO)).ok()?;
    serde_json::from_str(&t).ok()
}

#[cfg(target_os = "android")]
mod sistema {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

    static SECUENCIA: AtomicU64 = AtomicU64::new(0);

    /// Números que siempre suben, también tras reiniciar la app: la hora en µs como base.
    fn siguiente_id() -> u64 {
        let base = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_micros() as u64);
        let sube = |a: u64| a.max(base) + 1;
        SECUENCIA.fetch_update(Ordering::SeqCst, Ordering::SeqCst, |a| Some(sube(a))).map_or(base, sube)
    }

    fn pedir(orden: &str, conf: Option<&str>, tope: Duration) -> Option<l::EstadoKotlin> {
        estado_android()?;
        let id = siguiente_id();
        let dir = crate::android::dir_datos()?.join(l::CARPETA_ANDROID);
        crate::ubicacion_logica::escribir_peticion(&dir, id, &l::peticion_android(id, orden, conf).ok()?).ok()?;
        let t0 = Instant::now();
        while t0.elapsed() < tope {
            std::thread::sleep(Duration::from_millis(50));
            if let Some(e) = estado_android().filter(|e| e.respuesta_a >= id) {
                return Some(e);
            }
        }
        estado_android()
    }

    pub fn estado(_: &AppHandle) -> EstadoVpnAparato {
        // Si otra orden está en marcha, vale lo último que dijo: su respuesta no se puede adelantar.
        let leido = match UNA.try_lock() {
            Ok(_una) => pedir("estado", None, Duration::from_secs(2)),
            Err(_) => estado_android(),
        };
        match leido {
            None => no_disponible("android", "Esta versión de la app no trae la VPN del aparato."),
            Some(e) if !e.disponible => no_disponible("android", "Hace falta Android 8 o posterior."),
            Some(e) => EstadoVpnAparato { disponible: true, metodo: "android".into(), permiso: e.permiso, motor: e.motor, ..Default::default() },
        }
    }

    pub fn hacer(_: &AppHandle, orden: Orden) -> Result<(), String> {
        let corto = Duration::from_secs(3);
        let largo = Duration::from_secs(20);
        let sin_ella = "Esta versión de la app no trae la VPN del aparato.";
        let e = match orden {
            // Encender y apagar siguen por su cuenta: lo que pase se ve al preguntar el estado.
            Orden::Encender => return pedir("encender", None, corto).map(|_| ()).ok_or(sin_ella.into()),
            Orden::Apagar => return pedir("apagar", None, corto).map(|_| ()).ok_or(sin_ella.into()),
            Orden::Guardar(c, _) => pedir("guardar", Some(&c.a_texto(true)), largo),
            Orden::Quitar => pedir("quitar", None, largo),
            Orden::Automatica(_) => return Err("En Android se elige en los ajustes de VPN del sistema.".into()),
            Orden::Actualizar => return Ok(()),
        };
        e.ok_or(sin_ella)?.motor.error.map_or(Ok(()), Err)
    }
}

#[cfg(target_os = "ios")]
mod sistema {
    use super::*;

    const MOTIVO: &str = "Apple solo deja abrir una VPN a las apps firmadas con una cuenta de desarrollador de pago.";

    pub fn estado(_: &AppHandle) -> EstadoVpnAparato {
        no_disponible("ios", MOTIVO)
    }

    pub fn hacer(_: &AppHandle, _: Orden) -> Result<(), String> {
        Err(MOTIVO.into())
    }
}
