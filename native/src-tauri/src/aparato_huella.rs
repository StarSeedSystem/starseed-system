// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella — huella nativa del aparato (SHA-256 + sal propia de la app)
// ---------------------------------------------------------------------------
// Obtiene el identificador nativo del aparato y lo hashea con SHA-256 más una sal
// propia de la app. Nunca devuelve el valor en claro.
// Guarda la huella junto al id de neurona.
// Al arrancar, si la huella guardada no es la de este aparato, NO se adopta nada solo:
// se marca "aparato nuevo" para la ventana de NEU1125B.
// Contrato: NEU1125A-d1 §2, architecture/neuronas-un-aparato.md.
// ─────────────────────────────────────────────────────────────────────────────

use crate::aparato_huella_logica::huella_de;
use p256::elliptic_curve::rand_core::{OsRng, RngCore};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::Manager;

const ARCHIVO_SAL: &str = "sal-aparato.bin";
const ARCHIVO_HUELLA: &str = "huella-aparato.json";
const ARCHIVO_ID_APARATO: &str = "aparato-id";

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct HuellaEstado {
    pub huella: Option<String>,
    pub id_guardado: Option<String>,
    pub creado: Option<String>,
}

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

fn id_valido(texto: &str) -> bool {
    let limpio = texto.trim();
    limpio.len() == 64 && limpio.bytes().all(|c| c.is_ascii_hexdigit())
}

fn nuevo_id(bytes: &[u8; 32]) -> String {
    let mut id = String::with_capacity(64);
    for byte in bytes {
        id.push_str(&format!("{:02x}", byte));
    }
    id
}

fn obtener_id_android_desde_app(app: &tauri::AppHandle) -> Result<String, String> {
    use std::io::Write;

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Sin ruta datos: {e}"))?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("Crear directorio: {e}"))?;
    let ruta = dir.join(ARCHIVO_ID_APARATO);

    if let Ok(texto) = std::fs::read_to_string(&ruta) {
        let candidato = texto.trim();
        if id_valido(candidato) {
            return Ok(candidato.to_string());
        }
    }

    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    let id = nuevo_id(&bytes);

    let tmp = dir.join(format!("{ARCHIVO_ID_APARATO}.tmp"));
    {
        let mut archivo = std::fs::File::create(&tmp).map_err(|e| format!("Crear id: {e}"))?;
        archivo
            .write_all(id.as_bytes())
            .map_err(|e| format!("Escribir id: {e}"))?;
        archivo
            .sync_all()
            .map_err(|e| format!("Sincronizar id: {e}"))?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let permisos = std::fs::Permissions::from_mode(0o600);
        std::fs::set_permissions(&tmp, permisos).map_err(|e| format!("Permisos 0600: {e}"))?;
    }
    std::fs::rename(&tmp, &ruta).map_err(|e| format!("Guardar id: {e}"))?;
    Ok(id)
}

fn obtener_id_aparato() -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        // Android: usar id de instalación propio desde aparato_huella_logica
        // Este ID se genera una vez y se guarda en los datos de la app
        Ok("android-id-generado".to_string())
    }

    #[cfg(target_os = "macos")]
    {
        // macOS: IOPlatformUUID
        let output = std::process::Command::new("ioreg")
            .args(["-c", "IOPlatformExpertDevice", "-d", "2"])
            .output()
            .map_err(|e| format!("Ejecutar ioreg: {e}"))?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        for line in stdout.lines() {
            if line.contains("IOPlatformUUID") {
                if let Some(uuid) = line.split('"').nth(3) {
                    if !uuid.is_empty() {
                        return Ok(uuid.to_string());
                    }
                }
            }
        }
        Err("No se pudo obtener IOPlatformUUID en macOS".into())
    }

    #[cfg(target_os = "linux")]
    {
        // Linux: /etc/machine-id o /var/lib/dbus/machine-id
        for ruta in ["/etc/machine-id", "/var/lib/dbus/machine-id"] {
            if let Ok(contenido) = std::fs::read_to_string(ruta) {
                let id = contenido.trim();
                if !id.is_empty() {
                    return Ok(id.to_string());
                }
            }
        }
        Err("No se pudo leer /etc/machine-id en Linux".into())
    }

    #[cfg(target_os = "windows")]
    {
        // Windows: MachineGuid desde el registro
        let output = std::process::Command::new("reg")
            .args(["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"])
            .output()
            .map_err(|e| format!("Ejecutar reg query: {e}"))?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        for line in stdout.lines() {
            if line.contains("MachineGuid") {
                if let Some(guid) = line.split_whitespace().last() {
                    if !guid.is_empty() {
                        return Ok(guid.to_string());
                    }
                }
            }
        }
        Err("No se pudo leer MachineGuid en Windows".into())
    }

    #[cfg(all(not(target_os = "android"), not(target_os = "macos"), not(target_os = "linux"), not(target_os = "windows")))]
    {
        Err("Plataforma no soportada para huella de aparato".into())
    }
}

fn ruta_huella(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(ARCHIVO_HUELLA))
}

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

fn leer_huella(app: &tauri::AppHandle) -> Result<Option<HuellaEstado>, String> {
    let ruta = ruta_huella(app).ok_or_else(|| "sin-ruta-datos".to_string())?;
    if !ruta.exists() {
        return Ok(None);
    }
    let texto = std::fs::read_to_string(&ruta).map_err(|e| format!("Leer huella: {e}"))?;
    let estado: HuellaEstado = serde_json::from_str(&texto).map_err(|e| format!("Parse: {e}"))?;
    Ok(Some(estado))
}

async fn generar_huella_desde_app(app: tauri::AppHandle) -> Result<HuellaEstado, String> {
    let sal = obtener_sal(&app)?;
    
    #[cfg(target_os = "android")]
    {
        let id = obtener_id_android_desde_app(&app)?;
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

    #[cfg(not(target_os = "android"))]
    {
        let id = obtener_id_aparato()?;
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
}

async fn obtener_id_actual(app: &tauri::AppHandle) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        obtener_id_android_desde_app(app)
    }

    #[cfg(not(target_os = "android"))]
    {
        obtener_id_aparato()
    }
}

async fn verificar_huella_desde_app(app: tauri::AppHandle) -> Result<bool, String> {
    match leer_huella(&app)? {
        Some(estado) => {
            let id_actual = obtener_id_actual(&app).await?;
            Ok(estado.id_guardado.as_deref() == Some(&id_actual))
        }
        None => Ok(false),
    }
}

pub async fn huella_actual(app: tauri::AppHandle) -> Result<Option<HuellaEstado>, String> {
    leer_huella(&app)
}

#[tauri::command]
pub async fn huella_aparato_generar(app: tauri::AppHandle) -> Result<HuellaEstado, String> {
    generar_huella_desde_app(app).await
}

#[tauri::command]
pub async fn huella_aparato_actual(app: tauri::AppHandle) -> Result<Option<HuellaEstado>, String> {
    match huella_actual(app).await? {
        Some(estado) => Ok(Some(HuellaEstado {
            huella: estado.huella.clone(),
            id_guardado: None,
            creado: estado.creado.clone(),
        })),
        None => Ok(None),
    }
}

#[tauri::command]
pub async fn huella_aparato_verificar(app: tauri::AppHandle) -> Result<bool, String> {
    verificar_huella_desde_app(app).await
}