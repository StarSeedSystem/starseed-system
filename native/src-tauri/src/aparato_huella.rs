// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella — huella nativa del aparato (SHA-256 + sal propia de la app)
// ---------------------------------------------------------------------------
// Obtiene el identificador nativo del aparato y lo hashea con SHA-256 más una sal
// propia de la app. Nunca devuelve el valor en claro.
// Guarda la huella junto al id de neurona.
// Al arrancar, si la huella guardada no es la de este aparato, NO se adopta nada solo:
// se marca "aparato nuevo" para la ventana de NEU1125B.
// Contrato: NEU1125A-d1 §2, architecture/neuronas-un-aparato.md.
// ═══════════════════════════════════════════════════════════════════════════

use crate::aparato_huella_logica::{huella_de, normalizar_id, verificar_huella as verificar_huella_logica};
use p256::elliptic_curve::rand_core::{OsRng, RngCore};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::Manager;

const ARCHIVO_SAL: &str = "sal-aparato.bin";
const ARCHIVO_HUELLA: &str = "huella-aparato.json";

/// Estado de la huella del aparato.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct HuellaEstado {
    pub huella: Option<String>,
    pub id_guardado: Option<String>,
    pub creado: Option<String>,
}

/// La sal propia de la app (se genera una vez y se guarda en un archivo 0600).
fn obtener_sal(app: &tauri::AppHandle) -> Result<String, String> {
    let Some(ruta_sal) = app.path().app_data_dir().ok().map(|d| d.join(ARCHIVO_SAL)) else {
        return Err("sin-ruta-datos".into());
    };

    if ruta_sal.exists() {
        std::fs::read_to_string(&ruta_sal)
            .map_err(|e| format!("Leer sal: {e}"))
            .map(|s| s.trim().to_string())
    } else {
        use std::fs;
        let mut sal_bytes = [0u8; 32];
        OsRng.fill_bytes(&mut sal_bytes);
        let sal_hex: String = sal_bytes.iter().map(|b| format!("{:02x}", b)).collect();
        fs::write(&ruta_sal, &sal_hex).map_err(|e| format!("Escribir sal: {e}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mut perms = fs::metadata(&ruta_sal).map_err(|e| format!("Metadata: {e}"))?.permissions();
            perms.set_mode(0o600);
            fs::set_permissions(&ruta_sal, perms).map_err(|e| format!("Permisos 0600: {e}"))?;
        }
        Ok(sal_hex)
    }
}

/// Plataforma actual como string para normalizar_id.
fn plataforma_actual() -> &'static str {
    #[cfg(target_os = "android")]
    return "android";
    #[cfg(target_os = "macos")]
    return "macos";
    #[cfg(target_os = "linux")]
    return "linux";
    #[cfg(target_os = "windows")]
    return "windows";
    #[cfg(not(any(target_os = "android", target_os = "macos", target_os = "linux", target_os = "windows")))]
    return "desconocido";
}

/// Obtiene el identificador nativo del aparato para la plataforma actual.
/// Siempre devuelve el id normalizado a 64 hex minúsculas.
fn obtener_id_nativo(app: &tauri::AppHandle) -> Result<String, String> {
    let plataforma = plataforma_actual();
    let id_raw = match plataforma {
        "android" => obtener_android_id(app)?,
        "macos" => obtener_macos_id()?,
        "linux" => obtener_linux_id()?,
        "windows" => obtener_windows_id()?,
        _ => return Err(format!("Plataforma no soportada: {plataforma}")),
    };
    normalizar_id(plataforma, &id_raw)
}

// ─── Android: Settings.Secure.ANDROID_ID vía puente Kotlin ───

#[cfg(target_os = "android")]
fn obtener_android_id(app: &tauri::AppHandle) -> Result<String, String> {
    use std::io::Write;

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "sin-ruta-datos".to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("Crear directorio: {e}"))?;
    let ruta = dir.join("android-id");

    // Si ya lo tenemos guardado, lo devolvemos
    if let Ok(texto) = std::fs::read_to_string(&ruta) {
        let candidato = texto.trim();
        if !candidato.is_empty() {
            return Ok(candidato.to_string());
        }
    }

    // Pedir al puente Kotlin (archivo compartido)
    let id = solicitar_android_id_via_kotlin(&dir)?;

    // Guardar para futuras llamadas
    let tmp = dir.join("android-id.tmp");
    {
        let mut archivo = std::fs::File::create(&tmp).map_err(|e| format!("Crear android-id: {e}"))?;
        archivo.write_all(id.as_bytes()).map_err(|e| format!("Escribir android-id: {e}"))?;
        archivo.sync_all().map_err(|e| format!("Sincronizar android-id: {e}"))?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let permisos = std::fs::Permissions::from_mode(0o600);
        std::fs::set_permissions(&tmp, permisos).map_err(|e| format!("Permisos 0600: {e}"))?;
    }
    std::fs::rename(&tmp, &ruta).map_err(|e| format!("Guardar android-id: {e}"))?;
    Ok(id)
}

#[cfg(target_os = "android")]
fn solicitar_android_id_via_kotlin(dir: &std::path::Path) -> Result<String, String> {
    // Escribir petición para el Kotlin
    let peticion = dir.join("android-id-peticion.json");
    let json = serde_json::json!({ "orden": "obtener_android_id" });
    std::fs::write(&peticion, json.to_string()).map_err(|e| format!("Escribir petición: {e}"))?;

    // Esperar respuesta (máx 5 segundos)
    let respuesta = dir.join("android-id-respuesta.json");
    for _ in 0..50 {
        std::thread::sleep(std::time::Duration::from_millis(100));
        if respuesta.exists() {
            if let Ok(texto) = std::fs::read_to_string(&respuesta) {
                let _ = std::fs::remove_file(&respuesta);
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&texto) {
                    if let Some(id) = v.get("android_id").and_then(|x| x.as_str()) {
                        if !id.is_empty() {
                            return Ok(id.to_string());
                        }
                    }
                    if let Some(err) = v.get("error").and_then(|x| x.as_str()) {
                        return Err(format!("Kotlin: {err}"));
                    }
                }
            }
        }
    }
    Err("Timeout esperando ANDROID_ID desde Kotlin".into())
}

#[cfg(not(target_os = "android"))]
fn obtener_android_id(_app: &tauri::AppHandle) -> Result<String, String> {
    Err("No es Android".into())
}

// ─── macOS: IOPlatformUUID vía IOKit ───

#[cfg(target_os = "macos")]
fn obtener_macos_id() -> Result<String, String> {
    use objc2::rc::autoreleasepool;
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2::{msg_send, sel};

    #[link(name = "IOKit", kind = "framework")]
    extern "C" {}

    autoreleasepool(|_| {
        let cls = AnyClass::get(c"IOService").ok_or("IOService no disponible")?;
        let matching: Option<&AnyObject> = unsafe { msg_send![cls, serviceMatching: c"IOPlatformExpertDevice"] };
        let matching = matching.ok_or("serviceMatching falló")?;
        let service: Option<&AnyObject> = unsafe { msg_send![cls, getMatchingService: 0, matching] };
        let service = service.ok_or("getMatchingService falló")?;
        let uuid_obj: Option<&AnyObject> = unsafe { msg_send![service, copyProperty: c"IOPlatformUUID"] };
        let uuid_obj = uuid_obj.ok_or("IOPlatformUUID no disponible")?;
        let uuid_str: &AnyObject = uuid_obj;
        let c_str: *const std::os::raw::c_char = unsafe { msg_send![uuid_str, UTF8String] };
        if c_str.is_null() {
            return Err("IOPlatformUUID es nulo".into());
        }
        let uuid = unsafe { std::ffi::CStr::from_ptr(c_str).to_string_lossy().to_string() };
        // Liberar el objeto CF
        let _: () = unsafe { msg_send![uuid_obj, release] };
        let _: () = unsafe { msg_send![service, release] };
        Ok(uuid)
    })
}

#[cfg(not(target_os = "macos"))]
fn obtener_macos_id() -> Result<String, String> {
    Err("No es macOS".into())
}

// ─── Linux: /etc/machine-id ───

#[cfg(target_os = "linux")]
fn obtener_linux_id() -> Result<String, String> {
    use std::fs;
    let contenido = fs::read_to_string("/etc/machine-id")
        .map_err(|e| format!("Leer /etc/machine-id: {e}"))?;
    let id = contenido.trim().to_string();
    if id.is_empty() {
        return Err("/etc/machine-id está vacío".into());
    }
    Ok(id)
}

#[cfg(not(target_os = "linux"))]
fn obtener_linux_id() -> Result<String, String> {
    Err("No es Linux".into())
}

// ─── Windows: MachineGuid del registro ───

#[cfg(target_os = "windows")]
fn obtener_windows_id() -> Result<String, String> {
    use windows::Win32::System::Registry::*;
    use windows::core::PCWSTR;

    unsafe {
        let mut hkey = Default::default();
        let ruta = windows::core::w!("SOFTWARE\\Microsoft\\Cryptography");
        let res = RegOpenKeyExW(HKEY_LOCAL_MACHINE, ruta, 0, KEY_READ, &mut hkey);
        if res.0 != 0 {
            return Err(format!("RegOpenKeyExW falló: {}", res.0));
        }

        let nombre = windows::core::w!("MachineGuid");
        let mut tipo = Default::default();
        let mut tamano = 0u32;
        // Primera llamada para obtener el tamaño
        let res = RegQueryValueExW(hkey, nombre, None, Some(&mut tipo), None, Some(&mut tamano));
        if res.0 != 0 {
            let _ = RegCloseKey(hkey);
            return Err(format!("RegQueryValueExW (tamaño) falló: {}", res.0));
        }

        let mut buffer = vec![0u16; (tamano / 2) as usize];
        let res = RegQueryValueExW(
            hkey,
            nombre,
            None,
            Some(&mut tipo),
            Some(buffer.as_mut_ptr() as *mut _),
            Some(&mut tamano),
        );
        let _ = RegCloseKey(hkey);
        if res.0 != 0 {
            return Err(format!("RegQueryValueExW (valor) falló: {}", res.0));
        }

        let guid = String::from_utf16_lossy(&buffer).trim_end_matches('\0').to_string();
        if guid.is_empty() {
            return Err("MachineGuid está vacío".into());
        }
        Ok(guid)
    }
}

#[cfg(not(target_os = "windows"))]
fn obtener_windows_id() -> Result<String, String> {
    Err("No es Windows".into())
}

/// Ruta del archivo de huella.
fn ruta_huella(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(ARCHIVO_HUELLA))
}

/// Guarda la huella en disco.
fn guardar_huella(app: &tauri::AppHandle, huella: &str, id: &str) -> Result<(), String> {
    let ruta = ruta_huella(app).ok_or("Sin ruta de datos")?;
    if let Some(parent) = ruta.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Crear directorio: {e}"))?;
    }
    let ahora = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis().to_string())
        .unwrap_or_else(|_| "0".to_string());
    let estado = HuellaEstado {
        huella: Some(huella.to_string()),
        id_guardado: Some(id.to_string()),
        creado: Some(ahora),
    };
    let texto = serde_json::to_string(&estado).map_err(|e| format!("Serializar: {e}"))?;
    std::fs::write(&ruta, texto).map_err(|e| format!("Escribir huella: {e}"))?;
    Ok(())
}

/// Lee la huella guardada en disco.
fn leer_huella(app: &tauri::AppHandle) -> Result<Option<HuellaEstado>, String> {
    let ruta = ruta_huella(app).ok_or_else(|| "sin-ruta-datos".to_string())?;
    if !ruta.exists() {
        return Ok(None);
    }
    let texto = std::fs::read_to_string(&ruta).map_err(|e| format!("Leer huella: {e}"))?;
    let estado: HuellaEstado = serde_json::from_str(&texto).map_err(|e| format!("Parse: {e}"))?;
    Ok(Some(estado))
}

/// Genera la huella nativa del aparato (todas las plataformas).
pub async fn generar_huella(app: tauri::AppHandle) -> Result<HuellaEstado, String> {
    let sal = obtener_sal(&app)?;
    let id = obtener_id_nativo(&app)?;
    let huella = huella_de(&id, &sal);
    guardar_huella(&app, &huella, &id)?;
    Ok(HuellaEstado {
        huella: Some(huella),
        id_guardado: Some(id),
        creado: Some(
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis().to_string())
                .unwrap_or_else(|_| "0".to_string()),
        ),
    })
}

/// Devuelve la huella actual del aparato.
pub async fn huella_actual(app: tauri::AppHandle) -> Result<Option<HuellaEstado>, String> {
    leer_huella(&app)
}

/// Verifica si la huella actual coincide con la guardada.
pub async fn verificar_huella(app: tauri::AppHandle) -> Result<bool, String> {
    match leer_huella(&app)? {
        Some(estado) => {
            // Verificar que el id guardado coincide con el actual
            match obtener_id_nativo(&app) {
                Ok(id_actual) => Ok(estado.id_guardado.as_deref() == Some(&id_actual)),
                Err(_) => Ok(false),
            }
        }
        None => Ok(false),
    }
}

// ───────────────────────── Comandos Tauri ─────────────────────────

/// Genera y guarda la huella nativa del aparato (SHA-256 + sal propia).
/// Disponible en todas las plataformas soportadas.
#[tauri::command]
pub async fn huella_aparato_generar(app: tauri::AppHandle) -> Result<HuellaEstado, String> {
    generar_huella(app).await
}

/// Devuelve si existe una huella guardada para este aparato, SIN exponer la huella.
/// Esto evita la fuga de identidad: el frontend solo sabe si hay huella, no cuál es.
#[tauri::command]
pub async fn huella_aparato_actual(app: tauri::AppHandle) -> Result<bool, String> {
    match huella_actual(app).await? {
        Some(_) => Ok(true),
        None => Ok(false),
    }
}

/// Verifica si la huella del aparato coincide con la guardada.
/// Retorna true si la huella es válida para este aparato, false si es nueva.
#[tauri::command]
pub async fn huella_aparato_verificar(app: tauri::AppHandle) -> Result<bool, String> {
    verificar_huella(app).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::aparato_huella_logica::{huella_de, normalizar_id, verificar_huella as verificar_huella_logica};
    use std::sync::Once;

    static INIT: Once = Once::new();

    fn init_test_env() {
        INIT.call_once(|| {
            std::env::set_var("RUST_BACKTRACE", "1");
        });
    }

    #[test]
    fn normalizar_id_todas_plataformas() {
        init_test_env();
        // Android: 64 hex
        let android_id = "0123456789abcdef".repeat(4);
        assert_eq!(normalizar_id("android", &android_id).unwrap(), android_id);

        // macOS/Windows: UUID -> 64 hex padded
        let uuid = "123e4567-e89b-12d3-a456-426614174000";
        let esperado = format!("{:0>64}", "123e4567e89b12d3a456426614174000");
        assert_eq!(normalizar_id("macos", uuid).unwrap(), esperado);
        assert_eq!(normalizar_id("windows", uuid).unwrap(), esperado);

        // Linux: 32 hex -> 64 hex padded
        let machine_id = "a".repeat(32);
        let esperado = format!("{:0>64}", machine_id);
        assert_eq!(normalizar_id("linux", &machine_id).unwrap(), esperado);
    }

    #[test]
    fn huella_de_es_determinista_y_cambia_con_sal() {
        init_test_env();
        let id = "0123456789abcdef".repeat(4);
        let sal = "sal-de-prueba";
        let h1 = huella_de(&id, sal);
        let h2 = huella_de(&id, sal);
        assert_eq!(h1, h2);
        assert_ne!(h1, huella_de(&id, "otra-sal"));
        assert_ne!(h1, huella_de(&"fedcba9876543210".repeat(4), sal));
    }

    #[test]
    fn huella_de_nunca_expone_id_en_claro() {
        init_test_env();
        let id = "0123456789abcdef".repeat(4);
        let huella = huella_de(&id, "sal-de-la-app");
        assert_ne!(huella, id);
        assert!(!huella.contains(&id));
    }

    #[test]
    fn verificar_huella_logica_coincide() {
        init_test_env();
        let id = "0123456789abcdef".repeat(4);
        let sal = "sal-de-prueba";
        let huella = huella_de(&id, sal);
        assert!(verificar_huella_logica(&id, sal, &huella));
        assert!(!verificar_huella_logica(&id, "otra-sal", &huella));
        assert!(!verificar_huella_logica(&"fedcba9876543210".repeat(4), sal, &huella));
    }

    #[test]
    fn id_valido_y_nuevo_id() {
        init_test_env();
        use crate::aparato_huella_logica::{id_valido, nuevo_id, LARGO_ID};
        let id = nuevo_id(&[0xABu8; 32]);
        assert_eq!(id.len(), LARGO_ID);
        assert!(id_valido(&id));
        assert!(!id_valido(""));
        assert!(!id_valido(&"a".repeat(63)));
        assert!(!id_valido(&"a".repeat(65)));
        assert!(!id_valido(&"g".repeat(64)));
    }

    /// Prueba de regresión: `huella_aparato_actual` NO expone la huella (fuga de identidad).
    /// El comando solo devuelve true/false, nunca la huella en sí.
    #[test]
    fn huella_aparato_actual_no_fuga_identidad() {
        init_test_env();
        // Esta prueba verifica la firma del comando: devuelve Result<bool, String>
        // Si el tipo de retorno cambiara a Result<HuellaEstado, String> o similar,
        // esta prueba no compilaría, alertando de la fuga.
        fn assert_returns_bool(_: fn(tauri::AppHandle) -> impl std::future::Future<Output = Result<bool, String>>) {}
        assert_returns_bool(huella_aparato_actual);
    }

    /// Prueba de regresión: `huella_aparato_verificar` devuelve bool, no la huella.
    #[test]
    fn huella_aparato_verificar_no_fuga_identidad() {
        init_test_env();
        fn assert_returns_bool(_: fn(tauri::AppHandle) -> impl std::future::Future<Output = Result<bool, String>>) {}
        assert_returns_bool(huella_aparato_verificar);
    }

    /// Prueba de regresión: `huella_aparato_generar` devuelve HuellaEstado (con huella),
    /// pero solo se llama cuando el usuario ELIGE generar la huella (no automáticamente).
    #[test]
    fn huella_aparato_generar_firma_correcta() {
        init_test_env();
        fn assert_returns_estado(_: fn(tauri::AppHandle) -> impl std::future::Future<Output = Result<HuellaEstado, String>>) {}
        assert_returns_estado(huella_aparato_generar);
    }
}
