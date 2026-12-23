// ═══════════════════════════════════════════════════════════════════════════
// archivos_abiertos — «Abrir con StarSeed OS» desde fuera de la app (ABR1223, 2026-12-23).
// Contrato: architecture/abrir-con-starseed-os-1223.md. Lo puro vive en archivos_abiertos_logica.rs.
// ---------------------------------------------------------------------------
// Cómo llega un archivo:
//   · Windows y Linux: el sistema lanza la app con la ruta como argumento. Si ya hay una abierta, ese segundo
//     proceso deja las rutas en el buzón, avisa por `instancia_unica` (orden ARCHIVOS) y sale.
//   · macOS e iOS: `RunEvent::Opened` con direcciones `file://`.
//   · Android: `AbrirConStarSeed.kt` copia lo recibido a la carpeta de la app y deja la ruta en el buzón.
// La web SOLO ve lo que la persona abrió: pide por id, nunca por ruta. Nada se sube ni se comparte solo.
// En Windows y Linux la app escribe además su entrada del menú del botón derecho, en la cuenta de la persona
// (sin administrador) y sin ponerse nunca como programa por defecto. Se puede quitar desde la app.
// ═══════════════════════════════════════════════════════════════════════════

use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::archivos_abiertos_logica as logica;

/// La página ya abierta en `/abrir-con` se entera de que hay archivos nuevos.
pub const EVENTO_ARCHIVOS: &str = "starseed://archivos-abrir";
const CARPETA: &str = "abrir-con";
const BUZON: &str = "buzon";
const PREFERENCIA: &str = "abrir-con.json";
/// Lo que nadie recogió en este tiempo ya no se abre por sorpresa.
const BUZON_VALIDO: Duration = Duration::from_secs(10 * 60);
/// Copias que dejó Android o iOS y que nadie descartó.
const COPIA_VALIDA: Duration = Duration::from_secs(24 * 60 * 60);
const TROZO_MAX: u32 = 1024 * 1024;

/// Un archivo que la persona abrió con StarSeed OS. Espejo en `src/lib/abrir-con/nativo.ts`.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ArchivoAbierto {
    pub id: String,
    pub nombre: String,
    pub ruta: String,
    pub bytes: u64,
    pub recibido_ms: u64,
    /// La copia es de la app (Android, iOS): al descartar se borra. El original de la persona no se toca nunca.
    pub copia: bool,
}

/// Cómo está la entrada del menú en este sistema. Espejo en `src/lib/abrir-con/nativo.ts`.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct EstadoAbrirCon {
    pub plataforma: String,
    /// La persona la quiere (de fábrica, sí).
    pub activo: bool,
    /// Está puesta de verdad.
    pub puesto: bool,
    /// Se puede quitar desde aquí (en macOS, iOS y Android la declara la propia app).
    pub configurable: bool,
    pub motivo: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct Preferencia {
    activo: bool,
}

fn cola() -> &'static Mutex<Vec<ArchivoAbierto>> {
    static C: OnceLock<Mutex<Vec<ArchivoAbierto>>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(Vec::new()))
}

fn con_cola<T>(f: impl FnOnce(&mut Vec<ArchivoAbierto>) -> T) -> T {
    let mut g = cola().lock().unwrap_or_else(|e| e.into_inner());
    f(&mut g)
}

fn ahora_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn id_nuevo() -> String {
    use std::hash::{BuildHasher, Hasher};
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u64(ahora_ms());
    format!("arch_{:016x}", h.finish())
}

/// Carpeta propia de esta función: en Android, la que comparte con Kotlin; en los demás, la de datos de la app.
fn carpeta(app: &AppHandle) -> Option<PathBuf> {
    #[cfg(target_os = "android")]
    if let Some(d) = crate::android::dir_datos() {
        return Some(d.join(CARPETA));
    }
    app.path().app_data_dir().ok().map(|d| d.join(CARPETA))
}

fn antiguedad(ruta: &Path) -> Duration {
    fs::metadata(ruta).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).unwrap_or_default()
}

/// La copia es nuestra: está dentro de la carpeta de la función (Android) o del buzón de documentos de iOS.
fn es_copia(ruta: &Path, propia: Option<&Path>) -> bool {
    let real = fs::canonicalize(ruta).unwrap_or_else(|_| ruta.to_path_buf());
    let en_propia = propia.and_then(|p| fs::canonicalize(p).ok()).is_some_and(|p| real.starts_with(p));
    en_propia || (cfg!(target_os = "ios") && real.components().any(|c| c.as_os_str() == "Inbox"))
}

/// Mete en la cola los que existen y son archivos. Devuelve cuántos entraron.
fn encolar(rutas: &[String], propia: Option<&Path>) -> usize {
    let mut nuevos = 0;
    for r in rutas.iter().take(logica::MAX_ARCHIVOS) {
        let p = PathBuf::from(r);
        let Ok(m) = fs::metadata(&p) else { continue };
        if !m.is_file() {
            continue;
        }
        let copia = es_copia(&p, propia);
        con_cola(|c| {
            // El mismo archivo abierto otra vez pasa al final; no sale repetido.
            c.retain(|a| a.ruta != *r);
            if c.len() >= logica::MAX_ARCHIVOS {
                c.remove(0);
            }
            c.push(ArchivoAbierto { id: id_nuevo(), nombre: logica::nombre_de(r), ruta: r.clone(), bytes: m.len(), recibido_ms: ahora_ms(), copia });
        });
        nuevos += 1;
    }
    nuevos
}

/// Recoge lo que dejaron en el buzón un segundo proceso o Kotlin, por orden de llegada.
fn recoger_buzon(dir: &Path) -> Vec<String> {
    let mut avisos: Vec<PathBuf> = fs::read_dir(dir.join(BUZON))
        .map(|d| d.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "txt")).collect())
        .unwrap_or_default();
    avisos.sort();
    let mut rutas = Vec::new();
    for a in avisos {
        if antiguedad(&a) <= BUZON_VALIDO {
            rutas.extend(logica::leer_buzon(&fs::read_to_string(&a).unwrap_or_default()));
        }
        let _ = fs::remove_file(&a);
    }
    rutas
}

fn dejar_en_buzon(dir: &Path, rutas: &[String]) -> std::io::Result<()> {
    let buzon = dir.join(BUZON);
    fs::create_dir_all(&buzon)?;
    let nombre = format!("{:020}-{}", ahora_ms(), id_nuevo());
    let tmp = buzon.join(format!("{nombre}.tmp"));
    fs::write(&tmp, logica::escribir_buzon(rutas))?;
    fs::rename(tmp, buzon.join(format!("{nombre}.txt")))
}

/// Archivos que trae este proceso en sus argumentos (los que existen de verdad).
#[cfg(desktop)]
pub fn de_los_argumentos() -> Vec<String> {
    let actual = std::env::current_dir().map(|d| d.to_string_lossy().to_string()).unwrap_or_default();
    // `args_os`: un argumento que no sea UTF-8 no debe tumbar la app.
    let args: Vec<String> = std::env::args_os().skip(1).map(|a| a.to_string_lossy().to_string()).collect();
    logica::rutas_de_argumentos(args, &actual).into_iter().filter(|r| Path::new(r).is_file()).collect()
}

/// Segundo proceso: deja sus archivos a la app ya abierta. false si no se pudo.
#[cfg(desktop)]
pub fn dejar_para_la_app_abierta(app: &AppHandle, rutas: &[String]) -> bool {
    carpeta(app).is_some_and(|d| dejar_en_buzon(&d, rutas).is_ok())
}

fn ensenar(app: &AppHandle) {
    #[cfg(desktop)]
    crate::segundo_plano::mostrar(app);
    crate::avisos_mensajes::abrir_ruta(app, logica::RUTA_ABRIR);
    let _ = app.emit(EVENTO_ARCHIVOS, ());
}

/// Llegaron archivos con la app abierta: recoge el buzón y enseña la pantalla.
pub fn atender_buzon(app: &AppHandle) {
    let Some(dir) = carpeta(app) else { return };
    if encolar(&recoger_buzon(&dir), Some(&dir)) > 0 {
        ensenar(app);
    }
}

/// macOS e iOS: `RunEvent::Opened`.
#[cfg(any(target_os = "macos", target_os = "ios"))]
pub fn al_abrir_urls(app: &AppHandle, urls: &[tauri::Url]) {
    if !crate::nativa::es_starseed_os(app) {
        return;
    }
    let rutas: Vec<String> = urls.iter().filter_map(|u| logica::ruta_de_file_url(u.as_str())).collect();
    if encolar(&rutas, carpeta(app).as_deref()) > 0 {
        ensenar(app);
    }
}

fn limpiar_copias(dir: &Path) {
    let Ok(d) = fs::read_dir(dir) else { return };
    for e in d.flatten() {
        let p = e.path();
        if p.is_dir() && e.file_name() != BUZON && antiguedad(&p) > COPIA_VALIDA {
            let _ = fs::remove_dir_all(&p);
        }
    }
}

/// Una vez en el `setup`, solo en StarSeed OS.
pub fn iniciar(app: &AppHandle) {
    let dir = carpeta(app);
    if let Some(d) = &dir {
        limpiar_copias(d);
    }
    #[allow(unused_mut)]
    let mut rutas = dir.as_deref().map(recoger_buzon).unwrap_or_default();
    #[cfg(desktop)]
    rutas.extend(de_los_argumentos());
    if encolar(&rutas, dir.as_deref()) > 0 {
        ensenar(app);
    }
    // El menú del botón derecho se pone (o se repara, si la app cambió de sitio) en cada arranque, sin frenarlo.
    let h = app.clone();
    let _ = std::thread::Builder::new().name("starseed-abrir-con".into()).spawn(move || {
        if let Err(e) = menu::aplicar(leer_preferencia(&h)) {
            eprintln!("[abrir-con] {e}");
        }
    });
}

// ── Preferencia y menú del sistema ─────────────────────────────────────────

fn ruta_preferencia(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(PREFERENCIA))
}

fn leer_preferencia(app: &AppHandle) -> bool {
    ruta_preferencia(app)
        .and_then(|r| fs::read_to_string(r).ok())
        .and_then(|t| serde_json::from_str::<Preferencia>(&t).ok())
        .map(|p| p.activo)
        .unwrap_or(true)
}

fn guardar_preferencia(app: &AppHandle, activo: bool) -> Result<(), String> {
    let r = ruta_preferencia(app).ok_or("No se encontró la carpeta de datos de la app.")?;
    if let Some(d) = r.parent() {
        fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    fs::write(r, serde_json::to_string(&Preferencia { activo }).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

#[cfg(target_os = "linux")]
mod menu {
    use super::logica;
    use crate::escritorio_linux as escritorio;
    use std::collections::HashSet;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::path::{Path, PathBuf};

    pub const CONFIGURABLE: bool = true;

    /// En una AppImage el programa de verdad es el archivo .AppImage: el de dentro cambia de sitio en cada arranque.
    fn programa() -> Option<String> {
        std::env::var("APPIMAGE").ok().filter(|a| !a.trim().is_empty()).or_else(|| std::env::current_exe().ok().map(|p| p.to_string_lossy().to_string()))
    }

    pub fn puesto() -> bool {
        escritorio::dir_datos().is_some_and(|d| d.join(logica::LINUX_DESKTOP).is_file())
    }

    fn carpetas(variable: &str, si_falta: &str) -> Vec<PathBuf> {
        let v = std::env::var(variable).ok().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| si_falta.into());
        v.split(':').filter(|c| c.starts_with('/')).map(PathBuf::from).collect()
    }

    /// Los tipos que se pueden declarar aquí sin quitarle el sitio a otro programa. Solo lee; nunca toca `mimeapps.list`.
    fn tipos(datos: &Path) -> Vec<&'static str> {
        let mut aplicaciones = vec![datos.join("applications")];
        aplicaciones.extend(carpetas("XDG_DATA_DIRS", "/usr/local/share:/usr/share").into_iter().map(|d| d.join("applications")));
        let casa = std::env::var("HOME").unwrap_or_default();
        let mut listas = carpetas("XDG_CONFIG_HOME", &format!("{casa}/.config"));
        listas.extend(carpetas("XDG_CONFIG_DIRS", "/etc/xdg"));
        listas.extend(aplicaciones.iter().cloned());
        let mut nombres: Vec<String> =
            std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default().split(':').filter(|e| !e.is_empty() && !e.contains('/')).map(|e| format!("{}-mimeapps.list", e.to_lowercase())).collect();
        nombres.push("mimeapps.list".into());

        let nuestro = Path::new(logica::LINUX_DESKTOP).file_name().and_then(|n| n.to_str()).unwrap_or_default();
        // `kde4-okular.desktop` también puede ser `kde4/okular.desktop`.
        let existe = |id: &String| id != nuestro && aplicaciones.iter().any(|d| d.join(id).is_file() || d.join(id.replacen('-', "/", 1)).is_file());
        let (mut fijados, mut otros) = (HashSet::new(), HashSet::new());
        let anotar = |donde: &mut HashSet<String>, texto: &str, grupo: &str| {
            donde.extend(logica::leer_asociaciones(texto, grupo).into_iter().filter(|(_, apps)| apps.iter().any(existe)).map(|(t, _)| t));
        };
        for texto in listas.iter().flat_map(|d| nombres.iter().map(move |n| d.join(n))).filter_map(|r| fs::read_to_string(r).ok()) {
            anotar(&mut fijados, &texto, "Default Applications");
            anotar(&mut otros, &texto, "Added Associations");
        }
        for texto in aplicaciones.iter().filter_map(|d| fs::read_to_string(d.join("mimeinfo.cache")).ok()) {
            anotar(&mut otros, &texto, "MIME Cache");
        }
        logica::tipos_seguros(|t| fijados.contains(t), |t| otros.contains(t))
    }

    pub fn aplicar(activo: bool) -> Result<(), String> {
        let datos = escritorio::dir_datos().ok_or("No se encontró tu carpeta de datos.")?;
        let programa = programa().ok_or("No se encontró el programa de StarSeed OS.")?;
        let mut cambio = false;
        for (relativa, texto, ejecutable) in logica::archivos_linux(&programa, &tipos(&datos)) {
            let ruta = datos.join(relativa);
            if !activo {
                cambio |= fs::remove_file(&ruta).is_ok();
                continue;
            }
            // La carpeta de Nautilus, Nemo o KDE solo se crea si ese gestor de archivos se usa aquí.
            if relativa != logica::LINUX_DESKTOP && !escritorio::gestor_presente(relativa) {
                continue;
            }
            if escritorio::escribir_si_distinto(&ruta, texto.as_bytes()) {
                cambio = true;
            }
            if ejecutable {
                let _ = fs::set_permissions(&ruta, fs::Permissions::from_mode(0o755));
            }
        }
        if activo && !puesto() {
            return Err("No se pudo escribir la entrada «Abrir con StarSeed OS» en tu carpeta de aplicaciones.".into());
        }
        if activo {
            escritorio::instalar_iconos(&datos);
        }
        if cambio {
            escritorio::refrescar_caches(&datos);
        }
        Ok(())
    }
}

#[cfg(target_os = "windows")]
mod menu {
    use super::logica;
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
    use windows::Win32::System::Registry::{RegDeleteTreeW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ};
    use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};

    pub const CONFIGURABLE: bool = true;

    fn exe() -> Option<String> {
        std::env::current_exe().ok().map(|p| p.to_string_lossy().to_string())
    }

    fn igual(clave: &str, nombre: &str, texto: &str) -> bool {
        let mut buf = [0u16; 2048];
        let mut largo = std::mem::size_of_val(&buf) as u32;
        let (c, n) = (HSTRING::from(clave), HSTRING::from(nombre));
        // SAFETY: `buf` y `largo` viven toda la llamada y `largo` dice el tamaño real en bytes.
        let r = unsafe { RegGetValueW(HKEY_CURRENT_USER, &c, &n, RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut largo)) };
        r == ERROR_SUCCESS && String::from_utf16_lossy(&buf[..(largo as usize / 2).saturating_sub(1)]) == texto
    }

    pub fn puesto() -> bool {
        exe().is_some_and(|e| logica::valores_windows(&e).iter().all(|(c, n, t)| igual(c, n, t)))
    }

    pub fn aplicar(activo: bool) -> Result<(), String> {
        let exe = exe().ok_or("No se encontró el programa de StarSeed OS.")?;
        if activo && puesto() {
            return Ok(());
        }
        if activo {
            for (clave, nombre, texto) in logica::valores_windows(&exe) {
                let datos: Vec<u16> = texto.encode_utf16().chain(Some(0)).collect();
                let (c, n) = (HSTRING::from(clave.as_str()), HSTRING::from(nombre));
                // SAFETY: `datos` es UTF-16 acabado en cero y el tamaño que se pasa es el suyo en bytes.
                let r = unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, &c, &n, REG_SZ.0, Some(datos.as_ptr() as *const _), (datos.len() * 2) as u32) };
                if r != ERROR_SUCCESS {
                    return Err(format!("Windows no dejó escribir el menú del botón derecho (código {}).", r.0));
                }
            }
        } else {
            for clave in [Some(logica::WIN_MENU.to_string()), logica::win_aplicacion(&exe)].into_iter().flatten() {
                let c = HSTRING::from(clave.as_str());
                // SAFETY: la clave es una de las dos propias de StarSeed OS; el texto vive toda la llamada.
                let r = unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, PCWSTR(c.as_ptr())) };
                if r != ERROR_SUCCESS && r != ERROR_FILE_NOT_FOUND {
                    return Err(format!("Windows no dejó quitar el menú del botón derecho (código {}).", r.0));
                }
            }
        }
        // SAFETY: aviso al Explorador de que cambiaron las asociaciones; no lleva punteros.
        unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
        Ok(())
    }
}

/// macOS, iOS y Android lo declaran dentro de la app: está puesto desde que se instala.
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
mod menu {
    pub const CONFIGURABLE: bool = false;
    pub fn puesto() -> bool {
        true
    }
    pub fn aplicar(_activo: bool) -> Result<(), String> {
        Ok(())
    }
}

fn estado(app: &AppHandle, motivo: Option<String>) -> EstadoAbrirCon {
    EstadoAbrirCon { plataforma: std::env::consts::OS.into(), activo: !menu::CONFIGURABLE || leer_preferencia(app), puesto: menu::puesto(), configurable: menu::CONFIGURABLE, motivo }
}

// ── Comandos de la web ─────────────────────────────────────────────────────

/// Los archivos que la persona abrió con StarSeed OS y aún no ha descartado.
#[tauri::command]
pub async fn archivos_abiertos_lista(app: AppHandle) -> Vec<ArchivoAbierto> {
    if let Some(dir) = carpeta(&app).filter(|_| crate::nativa::es_starseed_os(&app)) {
        encolar(&recoger_buzon(&dir), Some(&dir));
    }
    con_cola(|c| c.clone())
}

/// Un trozo (hasta 1 MiB) de un archivo de la lista. Llega a la web como ArrayBuffer.
#[tauri::command]
pub async fn archivos_abiertos_leer(id: String, desde: u64, largo: u32) -> Result<tauri::ipc::Response, String> {
    let ruta = con_cola(|c| c.iter().find(|a| a.id == id).map(|a| a.ruta.clone())).ok_or("Ese archivo ya no está en la lista.")?;
    let datos = tauri::async_runtime::spawn_blocking(move || leer_trozo(Path::new(&ruta), desde, largo)).await.map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(datos))
}

fn leer_trozo(ruta: &Path, desde: u64, largo: u32) -> Result<Vec<u8>, String> {
    let mut f = fs::File::open(ruta).map_err(|e| format!("No se pudo abrir el archivo: {e}"))?;
    f.seek(SeekFrom::Start(desde)).map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    f.take(u64::from(largo.min(TROZO_MAX))).read_to_end(&mut buf).map_err(|e| format!("No se pudo leer el archivo: {e}"))?;
    Ok(buf)
}

/// Quita archivos de la lista. Solo borra del disco las copias propias de la app, nunca el original.
#[tauri::command]
pub async fn archivos_abiertos_descartar(app: AppHandle, ids: Vec<String>) -> Vec<ArchivoAbierto> {
    let propia = carpeta(&app);
    let fuera: Vec<ArchivoAbierto> = con_cola(|c| {
        let (fuera, quedan) = std::mem::take(c).into_iter().partition(|a| ids.contains(&a.id));
        *c = quedan;
        fuera
    });
    for a in fuera.iter().filter(|a| a.copia) {
        let p = Path::new(&a.ruta);
        if es_copia(p, propia.as_deref()) {
            let _ = fs::remove_file(p);
            // Kotlin copia cada archivo en su propia carpeta: si queda vacía, sobra.
            if let Some(d) = p.parent() {
                let _ = fs::remove_dir(d);
            }
        }
    }
    con_cola(|c| c.clone())
}

#[tauri::command]
pub async fn archivos_abiertos_estado(app: AppHandle) -> EstadoAbrirCon {
    estado(&app, None)
}

/// Pone o quita «Abrir con StarSeed OS» del menú del botón derecho (Windows y Linux).
#[tauri::command]
pub async fn archivos_abiertos_menu(app: AppHandle, activo: bool) -> Result<EstadoAbrirCon, String> {
    if !crate::nativa::es_starseed_os(&app) {
        return Err("Solo en StarSeed OS.".into());
    }
    if menu::CONFIGURABLE {
        guardar_preferencia(&app, activo)?;
    }
    Ok(estado(&app, menu::aplicar(activo).err()))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn carpeta_de_prueba(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("starseed-abrir-con-{n}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn el_segundo_proceso_deja_los_archivos_y_la_app_los_recoge_una_vez() {
        let d = carpeta_de_prueba("buzon");
        let a = d.join("con espacio ñ.psd").to_string_lossy().to_string();
        dejar_en_buzon(&d, &[a.clone()]).unwrap();
        assert_eq!(recoger_buzon(&d), [a]);
        assert!(recoger_buzon(&d).is_empty(), "un aviso solo vale una vez");
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn solo_entran_archivos_que_existen_y_el_original_no_es_copia() {
        let d = carpeta_de_prueba("cola");
        let propia = d.join("propia");
        fs::create_dir_all(propia.join("x")).unwrap();
        let original = d.join("a.txt");
        let copia = propia.join("x/b.txt");
        fs::write(&original, "hola").unwrap();
        fs::write(&copia, "hola!").unwrap();
        let rutas: Vec<String> = [&original, &original, &copia, &d, &d.join("no-existe")].iter().map(|p| p.to_string_lossy().to_string()).collect();
        assert_eq!(encolar(&rutas, Some(&propia)), 3);
        let l: Vec<ArchivoAbierto> = con_cola(|c| c.iter().filter(|a| a.ruta.starts_with(&*d.to_string_lossy())).cloned().collect());
        assert_eq!(l.len(), 2, "el mismo archivo no sale dos veces");
        assert!(!l[0].copia && l[1].copia);
        assert_eq!((l[0].bytes, l[1].nombre.as_str()), (4, "b.txt"));
        assert_ne!(l[0].id, l[1].id);
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn se_lee_por_trozos() {
        let d = carpeta_de_prueba("leer");
        let f = d.join("a.bin");
        fs::write(&f, b"0123456789").unwrap();
        assert_eq!(leer_trozo(&f, 2, 3).unwrap(), b"234");
        assert_eq!(leer_trozo(&f, 8, 100).unwrap(), b"89");
        assert!(leer_trozo(&f, 50, 10).unwrap().is_empty());
        assert!(leer_trozo(&d.join("nada"), 0, 1).is_err());
        let _ = fs::remove_dir_all(d);
    }

    #[test]
    fn la_ruta_de_la_pantalla_es_valida() {
        assert!(crate::avisos_mensajes::ruta_valida(logica::RUTA_ABRIR));
    }
}
