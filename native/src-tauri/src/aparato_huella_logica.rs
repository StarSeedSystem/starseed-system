// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella_logica — lógica PURA de la huella del aparato (NEU1128A).
// ---------------------------------------------------------------------------
// Sin Tauri, sin disco, sin red: solo funciones de entrada → salida.
// Se prueba en cualquier sistema con `cargo test`.
// ═══════════════════════════════════════════════════════════════════════════

use sha2::{Digest, Sha256};

/// Longitud esperada del id de instalación en hex (32 bytes = 64 chars hex).
const ID_HEX_LEN: usize = 64;

/// Verifica que `texto` sea un id de instalación válido: 64 caracteres hexadecimales
/// (32 bytes), solo [0-9a-f].
pub fn id_valido(texto: &str) -> bool {
    if texto.len() != ID_HEX_LEN {
        return false;
    }
    texto
        .chars()
        .all(|c| c.is_ascii_hexdigit() && c.is_lowercase())
}

/// Convierte 32 bytes aleatorios a su representación hexadecimal lowercase (64 chars).
pub fn nuevo_id(bytes: &[u8; 32]) -> String {
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Calcula SHA-256(id + sal) y devuelve hex lowercase de 64 chars.
/// Misma función que `calcular_huella` en aparato_huella.rs, movida aquí para no duplicar.
pub fn huella_de(id: &str, sal: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(id.as_bytes());
    hasher.update(sal.as_bytes());
    let resultado = hasher.finalize();
    format!("{:064x}", resultado)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn id_valido_acepta_64_hex_lowercase() {
        let id = "a".repeat(64);
        assert!(id_valido(&id));
        let id = "0123456789abcdef".repeat(4);
        assert!(id_valido(&id));
    }

    #[test]
    fn id_valido_rechaza_longitud_distinta() {
        assert!(!id_valido(""));
        assert!(!id_valido("a"));
        assert!(!id_valido(&"a".repeat(63)));
        assert!(!id_valido(&"a".repeat(65)));
    }

    #[test]
    fn id_valido_rechaza_caracteres_no_hex() {
        let mut id = "a".repeat(64);
        id.replace_range(0..1, "g");
        assert!(!id_valido(&id));
        id.replace_range(0..1, "G");
        assert!(!id_valido(&id));
        id.replace_range(0..1, " ");
        assert!(!id_valido(&id));
        id.replace_range(0..1, "-");
        assert!(!id_valido(&id));
    }

    #[test]
    fn id_valido_rechaza_mayusculas() {
        let id = "A".repeat(64);
        assert!(!id_valido(&id));
        let id = "ABCDEF".repeat(10) + &"a".repeat(4);
        assert!(!id_valido(&id));
    }

    #[test]
    fn nuevo_id_convierte_32_bytes_a_64_hex() {
        let bytes = [0u8; 32];
        let id = nuevo_id(&bytes);
        assert_eq!(id.len(), 64);
        assert_eq!(id, "0".repeat(64));
        assert!(id_valido(&id));

        let mut bytes = [0u8; 32];
        bytes[0] = 0xff;
        bytes[31] = 0x01;
        let id = nuevo_id(&bytes);
        assert_eq!(id.len(), 64);
        assert!(id.starts_with("ff"));
        assert!(id.ends_with("01"));
        assert!(id_valido(&id));
    }

    #[test]
    fn huella_de_coincide_con_calcular_huella_original() {
        let id = "a".repeat(64);
        let sal = "b".repeat(64);
        let h1 = huella_de(&id, &sal);

        // Verificación manual: SHA-256("a"*64 + "b"*64)
        let mut hasher = Sha256::new();
        hasher.update(id.as_bytes());
        hasher.update(sal.as_bytes());
        let expected = format!("{:064x}", hasher.finalize());
        assert_eq!(h1, expected);
    }

    #[test]
    fn huella_de_determinista_mismo_input_mismo_output() {
        let id = "deadbeef".repeat(8);
        let sal = "cafebabe".repeat(8);
        let h1 = huella_de(&id, &sal);
        let h2 = huella_de(&id, &sal);
        assert_eq!(h1, h2);
        assert_eq!(h1.len(), 64);
        assert!(id_valido(&h1));
    }

    #[test]
    fn huella_de_cambia_si_cambia_id_o_sal() {
        let id = "a".repeat(64);
        let sal = "b".repeat(64);
        let h1 = huella_de(&id, &sal);

        let id2 = "c".repeat(64);
        let h2 = huella_de(&id2, &sal);
        assert_ne!(h1, h2);

        let h3 = huella_de(&id, &"d".repeat(64));
        assert_ne!(h1, h3);
    }

    #[test]
    fn nuevo_id_y_huella_de_encajan() {
        let bytes = [42u8; 32];
        let id = nuevo_id(&bytes);
        assert!(id_valido(&id));

        let sal = "sal".repeat(21) + "s"; // 64 chars
        let huella = huella_de(&id, &sal);
        assert_eq!(huella.len(), 64);
        assert!(id_valido(&huella));
    }
}
