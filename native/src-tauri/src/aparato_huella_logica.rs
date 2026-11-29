// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella_logica — Lógica PURA de la huella del aparato (NEU1128A)
// ---------------------------------------------------------------------------
// Identificador de instalación de Android: 32 bytes aleatorios que se escriben
// una vez como 64 caracteres hex y sobreviven a las actualizaciones. Aquí solo
// lo puro (validar, componer, hashear); el archivo y la sal viven en
// aparato_huella.rs. `huella_de` es la MISMA función SHA-256 + sal que ya usaba
// aparato_huella.rs: movida aquí, no duplicada. El id nunca se imprime ni se
// envía: solo se usa hasheado.
// ═══════════════════════════════════════════════════════════════════════════

use sha2::{Digest, Sha256};

/// Longitud del id de instalación en caracteres hex (32 bytes).
pub const ID_LEN_HEX: usize = 64;

/// ¿Es un id de instalación válido? 64 caracteres hex exactos.
pub fn id_valido(texto: &str) -> bool {
    texto.len() == ID_LEN_HEX && texto.chars().all(|c| c.is_ascii_hexdigit())
}

/// Compone el id de instalación a partir de 32 bytes aleatorios (hex lowercase).
pub fn nuevo_id(bytes: &[u8; 32]) -> String {
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Calcula SHA-256(id + sal) y devuelve hex lowercase de 64 chars.
/// La misma función que ya usaba aparato_huella.rs (NEU1125A-d1), movida aquí.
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
    fn un_id_valido_tiene_64_hex() {
        assert!(id_valido(&"0".repeat(64)));
        assert!(id_valido(&"ABCDEF0123456789".repeat(4))); // hex mayúscula también vale
    }

    #[test]
    fn un_id_invalido_se_rechaza() {
        assert!(!id_valido(""));
        assert!(!id_valido(&"0".repeat(63))); // corto
        assert!(!id_valido(&"0".repeat(65))); // largo
        assert!(!id_valido(&"g".repeat(64))); // no hex
        assert!(!id_valido(&"á".repeat(32))); // ni con acentos
    }

    #[test]
    fn nuevo_id_componde_los_32_bytes_en_hex() {
        let id = nuevo_id(&[0u8; 32]);
        assert_eq!(id, "0".repeat(64));
        assert!(id_valido(&id));
        let otro = nuevo_id(&[0xff; 32]);
        assert_eq!(otro, "f".repeat(64));
    }

    #[test]
    fn ids_distintos_de_bytes_distintos() {
        assert_ne!(nuevo_id(&[1u8; 32]), nuevo_id(&[2u8; 32]));
    }

    #[test]
    fn la_huella_es_el_sha256_conocido_de_id_mas_sal() {
        // Vector: SHA-256("a"*64 + "b"*64), hex lowercase de 64 chars.
        assert_eq!(
            huella_de(&"a".repeat(64), &"b".repeat(64)),
            "fa0dafbf43f1f551e536353e9d1a942a8e86e41a0b58dfeaf264ef217f6b862a"
        );
        assert_eq!(huella_de("id", "sal"), huella_de("id", "sal")); // determinista
        assert_eq!(huella_de("id", "sal").len(), ID_LEN_HEX);
    }

    #[test]
    fn la_huella_cambia_con_la_sal_y_con_el_id() {
        assert_ne!(huella_de("id", "sal1"), huella_de("id", "sal2"));
        assert_ne!(huella_de("id1", "sal"), huella_de("id2", "sal"));
    }
}
