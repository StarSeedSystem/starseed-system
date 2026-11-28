// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella_logica — Lógica pura de la huella del aparato (sin Tauri)
// ---------------------------------------------------------------------------
// Funciones puras para validar, generar y hashear el ID de instalación.
// Se prueba sin Tauri ni Android: solo std + sha2.
// ═══════════════════════════════════════════════════════════════════════════

use sha2::{Digest, Sha256};

const ARCHIVO_ID: &str = "aparato-id";

/// ¿Es un ID válido (64 caracteres hexadecimales)?
pub fn id_valido(texto: &str) -> bool {
    texto.len() == 64 && texto.bytes().all(|c| c.is_ascii_hexdigit())
}

/// Convierte 32 bytes en su representación hexadecimal (64 chars, minúsculas).
pub fn nuevo_id(bytes: &[u8; 32]) -> String {
    const D: &[u8; 16] = b"0123456789abcdef";
    let mut s = String::with_capacity(64);
    for b in bytes {
        s.push(D[(b >> 4) as usize] as char);
        s.push(D[(b & 0x0f) as usize] as char);
    }
    s
}

/// Calcula SHA-256(id + sal) y devuelve hex lowercase de 64 chars.
/// Misma función que usaba aparato_huella.rs, movida aquí para no duplicar.
pub fn huella_de(id: &str, sal: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(id.as_bytes());
    hasher.update(sal.as_bytes());
    let resultado = hasher.finalize();
    let mut s = String::with_capacity(64);
    const D: &[u8; 16] = b"0123456789abcdef";
    for b in resultado {
        s.push(D[(b >> 4) as usize] as char);
        s.push(D[(b & 0x0f) as usize] as char);
    }
    s
}

/// Ruta del archivo de ID de instalación en el directorio de datos de la app.
pub fn ruta_id(app_data_dir: &std::path::Path) -> std::path::PathBuf {
    app_data_dir.join(ARCHIVO_ID)
}

/// Lee el ID de instalación desde disco. Devuelve None si no existe o no es válido.
pub fn leer_id(app_data_dir: &std::path::Path) -> Option<String> {
    let ruta = ruta_id(app_data_dir);
    if !ruta.exists() {
        return None;
    }
    let texto = std::fs::read_to_string(&ruta).ok()?;
    let texto = texto.trim();
    if id_valido(texto) {
        Some(texto.to_string())
    } else {
        None
    }
}

/// Escribe el ID de instalación de forma atómica (tmp + rename).
/// Permisos 0600 en Unix.
pub fn escribir_id(app_data_dir: &std::path::Path, id: &str) -> Result<(), String> {
    let ruta = ruta_id(app_data_dir);
    if let Some(parent) = ruta.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Crear directorio: {e}"))?;
    }
    let tmp = ruta.with_extension("tmp");
    std::fs::write(&tmp, id).map_err(|e| format!("Escribir ID temporal: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mut perms = std::fs::metadata(&tmp)
            .map_err(|e| format!("Metadata tmp: {e}"))?
            .permissions();
        perms.set_mode(0o600);
        std::fs::set_permissions(&tmp, perms).map_err(|e| format!("Permisos 0600: {e}"))?;
    }
    std::fs::rename(&tmp, &ruta).map_err(|e| format!("Renombrar ID: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn id_valido_acepta_64_hex() {
        assert!(id_valido(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
        ));
        assert!(id_valido(
            "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"
        ));
        assert!(id_valido(
            "0000000000000000000000000000000000000000000000000000000000000000"
        ));
    }

    #[test]
    fn id_valido_rechaza_longitud_incorrecta() {
        assert!(!id_valido(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcde"
        ));
        assert!(!id_valido(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0"
        ));
        assert!(!id_valido(""));
    }

    #[test]
    fn id_valido_rechaza_no_hex() {
        assert!(!id_valido(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdeg"
        ));
        assert!(!id_valido(
            "GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG"
        ));
        assert!(!id_valido(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcde "
        ));
    }

    #[test]
    fn nuevo_id_convierte_32_bytes_a_64_hex() {
        let bytes = [0u8; 32];
        let id = nuevo_id(&bytes);
        assert_eq!(id.len(), 64);
        assert!(id_valido(&id));
        assert_eq!(
            id,
            "0000000000000000000000000000000000000000000000000000000000000000"
        );

        let mut bytes = [0u8; 32];
        bytes[0] = 0xff;
        bytes[31] = 0x01;
        let id = nuevo_id(&bytes);
        assert_eq!(id.len(), 64);
        assert!(id_valido(&id));
        assert!(id.starts_with("ff"));
        assert!(id.ends_with("01"));
    }

    #[test]
    fn huella_de_calcula_sha256_id_mas_sal() {
        let id = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let sal = "salprueba";
        let huella = huella_de(id, sal);
        assert_eq!(huella.len(), 64);
        assert!(id_valido(&huella));

        // Determinista: misma entrada = misma salida
        assert_eq!(huella, huella_de(id, sal));
    }

    #[test]
    fn huella_de_cambia_con_diferente_id_o_sal() {
        let id1 = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let id2 = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcde0";
        let sal = "salprueba";
        assert_ne!(huella_de(id1, sal), huella_de(id2, sal));

        let id = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        assert_ne!(huella_de(id, "sal1"), huella_de(id, "sal2"));
    }

    #[test]
    fn leer_y_escribir_id_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path();

        // No existe -> None
        assert_eq!(leer_id(path), None);

        // Escribir y leer
        let id = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        escribir_id(path, id).unwrap();
        assert_eq!(leer_id(path), Some(id.to_string()));

        // Archivo corrupto -> None
        std::fs::write(ruta_id(path), "no-es-hex").unwrap();
        assert_eq!(leer_id(path), None);

        // Archivo con longitud incorrecta -> None
        std::fs::write(ruta_id(path), "0123").unwrap();
        assert_eq!(leer_id(path), None);
    }

    #[test]
    fn escribir_id_es_atomico_y_permisos_0600() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path();
        let id = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

        escribir_id(path, id).unwrap();
        let ruta = ruta_id(path);
        assert!(ruta.exists());

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let meta = std::fs::metadata(&ruta).unwrap();
            let mode = meta.permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
    }
}
