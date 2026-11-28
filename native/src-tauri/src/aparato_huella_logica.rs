// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella_logica — Lógica pura para la huella del aparato
// ---------------------------------------------------------------------------
// Identificador de instalación único (32 bytes aleatorios, 64 chars hex).
// SHA-256(id + sal) para la huella.
// ═══════════════════════════════════════════════════════════════════════════

use sha2::{Digest, Sha256};

pub const ID_LEN_HEX: usize = 64;

/// Valida si el texto es un id de aparato válido (64 chars hex).
pub fn id_valido(id: &str) -> bool {
    id.len() == ID_LEN_HEX && id.chars().all(|c| c.is_ascii_hexdigit())
}

/// Genera un nuevo ID a partir de 32 bytes aleatorios.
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
    fn test_id_valido() {
        assert!(id_valido(&"0".repeat(64)));
        assert!(!id_valido(&"0".repeat(63)));
        assert!(!id_valido(&"g".repeat(64)));
    }

    #[test]
    fn test_nuevo_id() {
        let bytes = [0u8; 32];
        let id = nuevo_id(&bytes);
        assert_eq!(id, "00".repeat(32));
        assert!(id_valido(&id));
    }

    #[test]
    fn test_huella_de() {
        let id = "a".repeat(64);
        let sal = "b".repeat(64);
        let huella = huella_de(&id, &sal);
        assert_eq!(huella.len(), 64);
        assert!(id_valido(&huella));
    }

    #[test]
    fn test_huella_determinista() {
        let id = "id";
        let sal = "sal";
        assert_eq!(huella_de(id, sal), huella_de(id, sal));
    }

    #[test]
    fn test_huella_diferente_sal() {
        let id = "id";
        assert_ne!(huella_de(id, "sal1"), huella_de(id, "sal2"));
    }

    #[test]
    fn test_huella_diferente_id() {
        let sal = "sal";
        assert_ne!(huella_de("id1", sal), huella_de("id2", sal));
    }
}
