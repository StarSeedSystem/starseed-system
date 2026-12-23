// ═══════════════════════════════════════════════════════════════════════════
// wifi_gratis — «Emitir el Wi-Fi gratis» desde la app en un nodo Linux (INT1222-V).
// Contrato: architecture/internet-gratuito-malla-1222.md.
// ---------------------------------------------------------------------------
// La app lleva dentro `deploy/internet-gratuito/` y ejecuta el mismo guion que se usa en la terminal: aquí no se
// decide nada de la red. Encender y apagar pasan por el diálogo de administrador del sistema (pkexec).
// Solo Linux deja a un programa abrir un Wi-Fi sin clave; en el resto las órdenes dicen que no.
// ═══════════════════════════════════════════════════════════════════════════

#![cfg_attr(not(target_os = "linux"), allow(dead_code))]

use serde::Serialize;

/// Una línea de lo que va haciendo «Vincular un teléfono».
pub const EVENTO_LINEA: &str = "wifi-gratis:linea";

macro_rules! nodo {
    ($($nombre:literal),+) => { [$(($nombre, include_str!(concat!("../../../deploy/internet-gratuito/", $nombre)))),+] };
}
const ARCHIVOS: [(&str, &str); 12] = nodo!(
    "nodo-linux.sh", "portal.mjs", "sesiones.mjs", "direcciones.mjs", "itinerancia.mjs", "pagina.mjs", "simbolo.mjs",
    "antenas.mjs", "reparto.mjs", "ritmo.mjs", "enlace.mjs", "nombres.mjs"
);

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct EstadoWifiGratis {
    /// Está puesto en este nodo: emite, o emitirá en cuanto pueda.
    pub activo: bool,
    pub antena: bool,
    /// Solo si se pide: mirar la antena y el Bluetooth lanza programas.
    pub detalle: Option<DetalleWifiGratis>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct DetalleWifiGratis {
    /// Programas que se instalarán al encenderlo.
    pub faltan: Vec<String>,
    pub bluetooth: bool,
    /// El teléfono ya vinculado, si hay uno.
    pub telefono: Option<String>,
    /// El nodo está puesto para recibir internet de ese teléfono.
    pub usa_telefono: bool,
    /// Lo instalado en el nodo es lo que trae esta app.
    pub al_dia: bool,
    /// El modo de `antenas.mjs`. «esperar» = hoy no puede emitir y `motivo` dice qué falta.
    pub modo: String,
    pub motivo: String,
    /// Su única antena recibe internet: emitiría si se lo pasara un teléfono por Bluetooth.
    pub sirve_telefono: bool,
}

/// Lee lo que imprime `nodo-linux.sh --datos`. Pura.
pub fn leer_datos(texto: &str) -> DetalleWifiGratis {
    let v = |clave: &str| {
        texto.lines().find_map(|l| l.split_once('=').filter(|(k, _)| *k == clave).map(|(_, v)| v.trim())).unwrap_or_default()
    };
    let mut plan = v("plan").splitn(4, '|');
    let modo = plan.next().unwrap_or_default();
    let antena = plan.next().unwrap_or_default();
    DetalleWifiGratis {
        faltan: v("faltan").split_whitespace().map(str::to_string).collect(),
        bluetooth: v("bluetooth") == "si",
        telefono: Some(v("telefono").to_string()).filter(|m| es_mac(m)),
        usa_telefono: v("usa_telefono") == "si",
        al_dia: v("al_dia") == "si",
        modo: modo.into(),
        motivo: plan.nth(1).unwrap_or_default().into(),
        sirve_telefono: modo == "esperar" && !antena.is_empty(),
    }
}

/// Una dirección Bluetooth. Lo que no lo sea nunca llega a la orden de administrador. Pura.
pub fn es_mac(texto: &str) -> bool {
    let partes: Vec<&str> = texto.split(':').collect();
    partes.len() == 6 && partes.iter().all(|p| p.len() == 2 && p.chars().all(|c| c.is_ascii_hexdigit()))
}

/// Las opciones del guion para encender o apagar. Pura.
pub fn argumentos(activo: bool, telefono: Option<&str>) -> Result<Vec<String>, String> {
    if !activo {
        return Ok(vec!["--desactivar".into()]);
    }
    let mut args: Vec<String> = ["--activar", "--auto", "--instalar"].map(String::from).to_vec();
    if let Some(t) = telefono {
        if !es_mac(t) {
            return Err("Ese teléfono no es uno de los vinculados.".into());
        }
        args.extend(["--telefono-bluetooth".into(), t.to_string()]);
    }
    Ok(args)
}

/// Lo que hace el administrador antes de nada: copiar a una carpeta suya lo que preparó la app y comprobar que nadie lo
/// cambió por el camino. `$1` = la carpeta de la app, `$2` = lista de `sha256sum`, el resto = las opciones del guion.
const COMO_ADMINISTRADOR: &str = r#"set -eu
d="$(mktemp -d /var/tmp/starseed-wifi.XXXXXX)"; trap 'rm -rf "$d"' EXIT
while read -r _ n; do cp -- "$1/$n" "$d/$n"; done <<<"$2"
(cd "$d" && sha256sum -c --status --strict <<<"$2") || { echo "ERROR: los archivos cambiaron mientras se preparaban. Prueba otra vez." >&2; exit 1; }
shift 2
/bin/bash "$d/nodo-linux.sh" "$@"
"#;

/// El motivo que escribe el guion al parar («ERROR: …»). Pura.
pub fn motivo_de(errores: &str) -> String {
    errores
        .lines()
        .rev()
        .find_map(|l| l.strip_prefix("ERROR: "))
        .unwrap_or("El sistema no dejó cambiarlo.")
        .to_string()
}

#[cfg(target_os = "linux")]
mod linux {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::io::{BufRead, BufReader, Read};
    use std::path::{Path, PathBuf};
    use std::process::{Command, Stdio};
    use tauri::{Emitter, Manager};

    const UNIDAD: &str = "/etc/systemd/system/starseed-internet-gratuito.service";

    pub fn estado(app: &tauri::AppHandle, detalle: bool) -> EstadoWifiGratis {
        let antena = std::fs::read_dir("/sys/class/net")
            .map(|d| d.flatten().any(|e| e.path().join("wireless").exists()))
            .unwrap_or(false);
        let detalle = detalle
            .then(|| {
                let salida = guion(&preparar(app).ok()?).arg("--datos").output().ok()?;
                Some(leer_datos(&String::from_utf8_lossy(&salida.stdout)))
            })
            .flatten();
        EstadoWifiGratis { activo: Path::new(UNIDAD).exists(), antena, detalle }
    }

    /// Deja los archivos del nodo en la carpeta privada de la app (0700) y devuelve su ruta.
    fn preparar(app: &tauri::AppHandle) -> Result<PathBuf, String> {
        use std::os::unix::fs::PermissionsExt;
        let falla = |e: std::io::Error| format!("No se pudo preparar el Wi-Fi gratis: {e}");
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("wifi-gratis");
        std::fs::create_dir_all(&dir).map_err(falla)?;
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700)).map_err(falla)?;
        for (nombre, texto) in ARCHIVOS {
            std::fs::write(dir.join(nombre), texto).map_err(falla)?;
        }
        // El Node de la app, para los nodos que no tienen otro.
        if let Some(node) = node_de_la_app() {
            let enlace = dir.join("node");
            let _ = std::fs::remove_file(&enlace);
            std::os::unix::fs::symlink(node, enlace).map_err(falla)?;
        }
        Ok(dir)
    }

    fn node_de_la_app() -> Option<PathBuf> {
        let node = std::env::current_exe().ok()?.parent()?.join(crate::servidor_local_logica::nombre_node("linux"));
        node.exists().then_some(node)
    }

    fn guion(dir: &Path) -> Command {
        let mut c = Command::new("/bin/bash");
        crate::entorno_hijos::aplicar_a_comando(&mut c);
        c.arg(dir.join("nodo-linux.sh")).stdin(Stdio::null());
        c
    }

    /// Las huellas de lo que se le da al administrador, desde la app y no desde la carpeta.
    pub fn suma(dir: &Path, con_node: bool) -> std::io::Result<String> {
        let mut lineas: Vec<String> = ARCHIVOS.iter().map(|(n, t)| format!("{:x}  {n}", Sha256::digest(t))).collect();
        if con_node {
            let mut h = Sha256::new();
            std::io::copy(&mut std::fs::File::open(node_de_la_app().unwrap_or_else(|| dir.join("node")))?, &mut h)?;
            lineas.push(format!("{:x}  node", h.finalize()));
        }
        Ok(lineas.join("\n"))
    }

    pub fn vincular(app: &tauri::AppHandle) -> Result<String, String> {
        let dir = preparar(app)?;
        let mut hijo = guion(&dir)
            .arg("--vincular")
            .env("VINCULAR_S", "120")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("No se pudo buscar el teléfono: {e}"))?;
        let mut mac = None;
        for linea in BufReader::new(hijo.stdout.take().ok_or("sin salida")?).lines().map_while(Result::ok) {
            // La dirección es para la orden, no para la pantalla.
            if let Some(m) = linea.strip_prefix("Teléfono vinculado: ").filter(|m| es_mac(m)) {
                mac = Some(m.to_string());
                continue;
            }
            let _ = app.emit(EVENTO_LINEA, linea);
        }
        let mut errores = String::new();
        if let Some(mut e) = hijo.stderr.take() {
            let _ = e.read_to_string(&mut errores);
        }
        let _ = hijo.wait();
        mac.ok_or_else(|| motivo_de(&errores))
    }

    pub fn fijar(app: &tauri::AppHandle, activo: bool, telefono: Option<&str>) -> Result<bool, String> {
        let args = argumentos(activo, telefono)?;
        let dir = preparar(app)?;
        let node = dir.join("node");
        // Dentro de una AppImage el administrador no puede leer los archivos de la app: el Node va copiado.
        let copiado = !Path::new("/usr/bin/node").exists() && node.exists();
        if copiado {
            let origen = std::fs::canonicalize(&node).map_err(|e| e.to_string())?;
            let _ = std::fs::remove_file(&node);
            std::fs::copy(origen, &node).map_err(|e| format!("No hay sitio para preparar el Wi-Fi gratis: {e}"))?;
        }
        let salida = suma(&dir, copiado).and_then(|lista| {
            Command::new("pkexec").args(["/bin/bash", "-c", COMO_ADMINISTRADOR, "starseed-wifi-gratis"]).arg(&dir).arg(lista).args(&args).output()
        });
        if copiado {
            let _ = std::fs::remove_file(&node);
        }
        let salida = salida.map_err(|e| format!("No se pudo abrir el diálogo del sistema (pkexec): {e}"))?;
        match salida.status.code() {
            Some(0) => Ok(true),
            // 126 = la persona cerró el diálogo.
            Some(126) => Ok(false),
            _ => Err(motivo_de(&String::from_utf8_lossy(&salida.stderr))),
        }
    }
}

/// `None` = este sistema no deja a una app abrir un Wi-Fi sin clave.
#[tauri::command]
pub async fn wifi_gratis_estado(app: tauri::AppHandle, detalle: bool) -> Option<EstadoWifiGratis> {
    #[cfg(target_os = "linux")]
    return tauri::async_runtime::spawn_blocking(move || linux::estado(&app, detalle)).await.ok();
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (app, detalle);
        None
    }
}

/// Vincula por Bluetooth el teléfono que dará internet a este nodo. Tarda hasta dos minutos y lo va contando.
#[tauri::command]
pub async fn wifi_gratis_vincular(app: tauri::AppHandle) -> Result<String, String> {
    #[cfg(target_os = "linux")]
    return tauri::async_runtime::spawn_blocking(move || linux::vincular(&app)).await.map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        Err(NO_AQUI.into())
    }
}

/// Enciende o apaga el Wi-Fi gratis. `Ok(false)` = la persona cerró el diálogo del sistema.
#[tauri::command]
pub async fn wifi_gratis_fijar(app: tauri::AppHandle, activo: bool, telefono: Option<String>) -> Result<bool, String> {
    #[cfg(target_os = "linux")]
    return tauri::async_runtime::spawn_blocking(move || linux::fijar(&app, activo, telefono.as_deref()))
        .await
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (app, activo, telefono);
        Err(NO_AQUI.into())
    }
}

#[cfg(not(target_os = "linux"))]
const NO_AQUI: &str = "Este sistema no deja a una app abrir un Wi-Fi sin clave. Lo emiten los nodos Linux.";

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn lee_lo_que_dice_el_guion() {
        let d = leer_datos("faltan=hostapd dnsmasq\nbluetooth=si\ntelefono=AA:BB:CC:DD:EE:0F\nal_dia=no\nplan=esperar|||falta: un cable\n");
        assert_eq!(d.faltan, ["hostapd", "dnsmasq"]);
        assert!(d.bluetooth && !d.al_dia);
        assert_eq!(d.telefono.as_deref(), Some("AA:BB:CC:DD:EE:0F"));
        assert_eq!((d.modo.as_str(), d.motivo.as_str()), ("esperar", "falta: un cable"));
        assert!(!d.sirve_telefono);
        assert!(leer_datos("plan=esperar|wlan0||una sola antena\n").sirve_telefono);
        assert!(!leer_datos("plan=libre|wlan0|6|ya emite\n").sirve_telefono);
        let vacio = leer_datos("faltan=\ntelefono=\n");
        assert!(vacio.faltan.is_empty() && vacio.telefono.is_none());
    }

    #[test]
    fn a_la_orden_de_administrador_solo_llega_una_direccion_bluetooth() {
        assert_eq!(argumentos(true, None).unwrap(), ["--activar", "--auto", "--instalar"]);
        assert_eq!(argumentos(true, Some("AA:BB:CC:DD:EE:0F")).unwrap().last().unwrap(), "AA:BB:CC:DD:EE:0F");
        assert_eq!(argumentos(false, Some("x")).unwrap(), ["--desactivar"]);
        for malo in ["", "AA:BB:CC:DD:EE", "AA:BB:CC:DD:EE:0F;id", "--limitada", "AA:BB:CC:DD:EE:GG"] {
            assert!(argumentos(true, Some(malo)).is_err(), "{malo}");
        }
    }

    #[test]
    fn dice_el_motivo_del_guion_y_no_su_registro() {
        assert_eq!(motivo_de("E: paquete\nERROR: faltan programas: hostapd.\n"), "faltan programas: hostapd.");
        assert_eq!(motivo_de("algo\n"), "El sistema no dejó cambiarlo.");
    }

    /// Aquí sin contraseña: solo se mira qué ejecutaría el administrador.
    #[cfg(target_os = "linux")]
    #[test]
    fn el_administrador_no_ejecuta_lo_que_alguien_cambio() {
        let dir = std::env::temp_dir().join(format!("starseed-wifi-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for (n, t) in ARCHIVOS {
            std::fs::write(dir.join(n), t).unwrap();
        }
        let lista = linux::suma(&dir, false).unwrap();
        let correr = || {
            std::process::Command::new("/bin/bash")
                .args(["-c", COMO_ADMINISTRADOR, "x"]).arg(&dir).arg(&lista).arg("--no-existe").output().unwrap()
        };
        let bien = correr();
        assert_eq!(bien.status.code(), Some(2), "el guion contesta con su ayuda: {}", String::from_utf8_lossy(&bien.stderr));
        std::fs::write(dir.join("nodo-linux.sh"), "echo cambiado").unwrap();
        let mal = correr();
        assert_eq!(mal.status.code(), Some(1));
        assert!(mal.stdout.is_empty());
        assert!(motivo_de(&String::from_utf8_lossy(&mal.stderr)).contains("cambiaron"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn viajan_todos_los_archivos_que_instala_el_guion() {
        let guion = ARCHIVOS[0].1;
        let modulos = guion.lines().find_map(|l| l.strip_prefix("MODULOS=\"")).unwrap().trim_end_matches('"');
        let mut del_guion: Vec<String> = modulos.split(' ').map(|m| format!("{m}.mjs")).collect();
        let mut de_la_app: Vec<String> = ARCHIVOS[1..].iter().map(|(n, _)| n.to_string()).collect();
        del_guion.sort();
        de_la_app.sort();
        assert_eq!(del_guion, de_la_app);
    }
}
