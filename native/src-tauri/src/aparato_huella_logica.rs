// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella_logica — Lógica pura para el identificador de instalación en Android
// ---------------------------------------------------------------------------
// NEU1128A: Identificador de instalación de 32 bytes aleatorios (64 hex) guardado
// en el directorio de datos de la app. Funciones puras y tests unitarios.
// ═══════════════════════════════════════════════════════════════════════════

use sha2::{Digest, Sha256};

/// Valida que un texto sea un id válido de instalación (exactamente 64 caracteres hexadecimales en minúscula).
pub fn id_valido(texto: &str) -> bool {
    let t = texto.trim();
    if t.len() != 64 {
        return false;
    }
    t.chars()
        .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
}

/// Genera un nuevo id de instalación a partir de un array de 32 bytes aleatorios, devuelto en formato hex lowercase (64 chars).
pub fn nuevo_id(bytes: &[u8; 32]) -> String {
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Calcula SHA-256(id + sal) y devuelve hex lowercase de 64 chars.
pub fn huella_de(id: &str, sal: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(id.as_bytes());
    hasher.update(sal.as_bytes());
    let resultado = hasher.finalize();
    format!("{:064x}", resultado)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_id_valido_correcto() {
        let id_val = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        assert!(id_valido(id_val));
    }

    #[test]
    fn test_id_valido_longitud_incorrecta() {
        assert!(!id_valido("0123456789abcdef"));
    }

    #[test]
    fn test_id_valido_mayusculas() {
        let id_mayus = "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF";
        assert!(!id_valido(id_mayus));
    }

    #[test]
    fn test_nuevo_id() {
        let bytes = [0u8; 32];
        let id = nuevo_id(&bytes);
        assert_eq!(id.len(), 64);
        assert_eq!(
            id,
            "0000000000000000000000000000000000000000000000000000000000000000"
        );
    }

    #[test]
    fn test_huella_de() {
        let h = huella_de("id123", "sal123");
        assert_eq!(h.len(), 64);
        let h2 = huella_de("id123", "sal123");
        assert_eq!(h, h2);
    }

    #[test]
    fn test_id_valido_espacios() {
        let id_espacios = "  0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef  ";
        assert!(id_valido(id_espacios));
    }
}
