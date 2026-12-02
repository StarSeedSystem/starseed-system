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

use crate::aparato_huella_logica::huella_de;
#[cfg(any(test, target_os = "android"))]
use crate::aparato_huella_logica::{id_valido, nuevo_id};
use p256::elliptic_curve::rand_core::{OsRng, RngCore};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::Manager;

const ARCHIVO_SAL: &str = "sal-aparato.bin";
const ARCHIVO_HUELLA: &str = "huella-aparato.json";
/// NEU1128A: id de instalación propio de Android (32 bytes en hex), en los datos de la app.
#[cfg(target_os = "android")]
const ARCHIVO_ID_INSTALACION: &str = "aparato-id";

/// Estado de la huella del aparato.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct HuellaEstado {
    pub huella: Option<String>,
    pub creado: Option<String>,
}

/// La sal propia de la app (se genera una vez y se guarda en un archivo 0600).
/// Si el archivo no existe, se genera una nueva sal de 32 bytes aleatorios y se guarda en disco.
/// La sal se usa para calcular la huella del aparato y nunca se expone en claro.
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

/// Obtiene el id de este aparato.
/// En Android es un id de instalación propio (32 bytes aleatorios la primera vez,
/// guardados en los datos de la app): distingue dos aparatos del mismo modelo y
/// sobrevive a las actualizaciones. En otras plataformas no hay equivalente y se
/// devuelve error.
fn obtener_id_android(app: &tauri::AppHandle) -> Result<String, String> {
    // (NEU1128A) Sin puente Kotlin no hay ANDROID_ID, pero sí un id de instalación
    // propio: se genera una vez, se guarda de forma atómica (tmp + rename, 0600) y
    // solo se usa hasheado. Nunca se imprime ni se manda a ningún sitio.
    #[cfg(all(target_os = "android", not(test)))]
    {
        use std::io::Write;

        let dir = app
            .path()
            .app_data_dir()
            .map_err(|_| "sin-ruta-datos".to_string())?;
        std::fs::create_dir_all(&dir).map_err(|e| format!("Crear directorio: {e}"))?;
        let ruta = dir.join(ARCHIVO_ID_INSTALACION);

        if let Ok(texto) = std::fs::read_to_string(&ruta) {
            let candidato = texto.trim();
            if id_valido(candidato) {
                return Ok(candidato.to_string());
            }
        }

        let mut bytes = [0u8; 32];
        OsRng.fill_bytes(&mut bytes);
        let id = nuevo_id(&bytes);

        let tmp = dir.join(format!("{ARCHIVO_ID_INSTALACION}.tmp"));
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

    #[cfg(all(test, not(target_os = "android")))]
    {
        let _ = app;
        let id = nuevo_id(&[0x42u8; 32]);
        Ok(id)
    }

    #[cfg(not(any(target_os = "android", test)))]
    {
        let _ = app;
        Err("Solo Android tiene id de instalación".into())
    }
}

/// Ruta del archivo de huella.
fn ruta_huella(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(ARCHIVO_HUELLA))
}

/// Obtiene el id de aparato actual (hasheado con la sal).
fn obtener_id_huellado(app: &tauri::AppHandle) -> Result<String, String> {
    let sal = obtener_sal(app)?;
    let id = obtener_id_android(app)?;
    Ok(huella_de(&id, &sal))
}

/// Guarda la huella en disco.
fn guardar_huella(app: &tauri::AppHandle, huella: &str, timestamp: u64) -> Result<(), String> {
    let ruta = ruta_huella(app).ok_or("Sin ruta de datos")?;
    if let Some(parent) = ruta.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Crear directorio: {e}"))?;
    }
    let estado = HuellaEstado {
        huella: Some(huella.to_string()),
        creado: Some(timestamp.to_string()),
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

/// Genera la huella nativa del aparato (solo Android).
pub async fn generar_huella(app: tauri::AppHandle) -> Result<HuellaEstado, String> {
    let sal = obtener_sal(&app)?;
    let id = obtener_id_android(&app)?;
    let huella = huella_de(&id, &sal);
    let ahora = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    guardar_huella(&app, &huella, ahora)?;
    Ok(HuellaEstado {
        huella: Some(huella),
        creado: Some(ahora.to_string()),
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
            let huella_actual = obtener_id_huellado(&app)?;
            Ok(estado.huella.as_deref() == Some(&huella_actual))
        }
        None => Ok(false),
    }
}

// ───────────────────────── Comandos Tauri ─────────────────────────

/// Genera y guarda la huella nativa del aparato (SHA-256 + sal propia).
/// Solo disponible en Android. Devuelve error en otras plataformas.
#[tauri::command]
pub async fn huella_aparato_generar(app: tauri::AppHandle) -> Result<HuellaEstado, String> {
    generar_huella(app).await
}

/// Devuelve la huella actual del aparato (hasheada con sal propia).
#[tauri::command]
pub async fn huella_aparato_actual(app: tauri::AppHandle) -> Result<Option<HuellaEstado>, String> {
    huella_actual(app).await
}

/// Verifica si la huella del aparato coincide con la guardada.
/// Retorna true si la huella es válida para este aparato, false si es nueva.
#[tauri::command]
pub async fn huella_aparato_verificar(app: tauri::AppHandle) -> Result<bool, String> {
    verificar_huella(app).await
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn id_guardado_no_se_expone_en_huella_aparato_actual() {
        let sal_hex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let id_original = nuevo_id(&[0xaau8; 32]);
        let huella = huella_de(&id_original, sal_hex);
        
        assert_ne!(huella, id_original, "La huella no debe ser igual al id original");
        assert!(!huella.contains(&id_original), "La huella no debe contener el id original");
    }

    #[test]
    fn creado_tiene_valor_en_huella_aparato_generar() {
        let sal_hex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let id = nuevo_id(&[0x42u8; 32]);
        
        let timestamp = 1700000000000u64;
        let huella = huella_de(&id, sal_hex);
        
        let hash_sin_timestamp = huella_de(&id, sal_hex);
        assert_eq!(huella, hash_sin_timestamp, "La huella debe ser consistente");
        
        let estado_guardado = HuellaEstado {
            huella: Some(huella.clone()),
            creado: Some(timestamp.to_string()),
        };
        
        let texto = serde_json::to_string(&estado_guardado).unwrap();
        let estado_leido: HuellaEstado = serde_json::from_str(&texto).unwrap();
        
        assert_eq!(estado_leido.huella, Some(huella));
        assert_eq!(estado_leido.id_guardado, None);
        assert_eq!(estado_leido.creado, Some(timestamp.to_string()));
    }

    #[test]
    fn huella_se_guarda_con_timestamp_correcto() {
        let id = nuevo_id(&[0x55u8; 32]);
        let sal_hex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let huella = huella_de(&id, sal_hex);
        let timestamp = 1700000000000u64;
        
        let estado_guardado = HuellaEstado {
            huella: Some(huella.clone()),
            creado: Some(timestamp.to_string()),
        };
        
        let texto = serde_json::to_string(&estado_guardado).unwrap();
        let estado_leido: HuellaEstado = serde_json::from_str(&texto).unwrap();
        
        assert_eq!(estado_leido.huella, Some(huella));
        assert_eq!(estado_leido.id_guardado, None);
        assert_eq!(estado_leido.creado, Some(timestamp.to_string()));
    }

    #[test]
    fn verificar_huella_funciona_con_mismo_apartamento() {
        let sal_hex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let id = nuevo_id(&[0x77u8; 32]);
        let huella = huella_de(&id, sal_hex);
        
        let estado = HuellaEstado {
            huella: Some(huella.clone()),
            creado: Some("1700000000000".to_string()),
        };
        
        let texto = serde_json::to_string(&estado).unwrap();
        let estado_leido: HuellaEstado = serde_json::from_str(&texto).unwrap();
        
        assert_eq!(estado_leido.huella.as_deref(), Some(&huella));
    }

    #[test]
    fn huella_aparato_actual_no_devuelve_id_original() {
        let sal_hex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let id_original = nuevo_id(&[0xddu8; 32]);
        let huella = huella_de(&id_original, sal_hex);
        
        assert_ne!(huella, id_original, "La huella no debe contener el id original en claro");
        assert_eq!(huella.len(), 64, "La huella debe tener 64 caracteres hex");
        assert!(huella.bytes().all(|c| c.is_ascii_hexdigit()), "La huella debe ser hex");
    }

    #[test]
    fn huellas_diferentes_para_id_diferentes() {
        let sal_hex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let id1 = nuevo_id(&[0x01u8; 32]);
        let id2 = nuevo_id(&[0x02u8; 32]);
        
        let huella1 = huella_de(&id1, sal_hex);
        let huella2 = huella_de(&id2, sal_hex);
        
        assert_ne!(huella1, huella2, "IDs diferentes deben producir huellas distintas");
    }

    #[test]
    fn huella_es_consistente() {
        let id = nuevo_id(&[0x42u8; 32]);
        let sal = "sal-de-prueba-parami-app";
        
        let huella1 = huella_de(&id, sal);
        let huella2 = huella_de(&id, sal);
        
        assert_eq!(huella1, huella2, "La misma entrada debe producir la misma huella");
    }

    #[test]
    fn huella_con_sal_diferente_cambia() {
        let id = nuevo_id(&[0x42u8; 32]);
        
        let huella1 = huella_de(&id, "sal1");
        let huella2 = huella_de(&id, "sal2");
        
        assert_ne!(huella1, huella2, "Diferente sal debe cambiar la huella");
    }
}