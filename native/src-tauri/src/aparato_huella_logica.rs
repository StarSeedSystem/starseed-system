//! (NEU1128A) Lógica pura de la huella del aparato en Android: identificador de instalación.
//!
//! Android no tiene un ANDROID_ID accesible sin puente Kotlin, así que cada instalación usa
//! 32 bytes aleatorios guardados en su directorio de datos (archivo `aparato-id`). Aquí solo
//! está lo que se puede probar sin Tauri ni disco: validar el texto, convertir 32 bytes a hex
//! y calcular la huella con SHA-256 + sal. El archivo y su escritura atómica viven en
//! `aparato_huella.rs`. El id NUNCA se imprime ni se envía: solo se usa hasheado.

use sha2::{Digest, Sha256};

/// Un id de instalación es exactamente 64 caracteres hex en minúscula (32 bytes).
pub fn id_valido(texto: &str) -> bool {
    let t = texto.trim();
    t.len() == 64 && t.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// Convierte 32 bytes aleatorios en su id hex de 64 caracteres en minúscula.
pub fn nuevo_id(bytes: &[u8; 32]) -> String {
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Calcula SHA-256(id + sal) y devuelve hex lowercase de 64 chars.
/// Es la MISMA función que antes vivía en `aparato_huella.rs` (no se duplica).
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
    fn nuevo_id_de_ceros_es_64_ceros() {
        let id = nuevo_id(&[0u8; 32]);
        assert_eq!(id.len(), 64);
        assert_eq!(id, "0".repeat(64));
    }

    #[test]
    fn nuevo_id_respeta_el_orden_de_los_bytes() {
        let mut bytes = [0u8; 32];
        bytes[0] = 0xab;
        bytes[1] = 0x01;
        bytes[31] = 0xff;
        let id = nuevo_id(&bytes);
        assert!(id.starts_with("ab01"));
        assert!(id.ends_with("ff"));
        assert_eq!(id.len(), 64);
    }

    #[test]
    fn un_id_generado_siempre_es_valido() {
        let bytes: [u8; 32] = core::array::from_fn(|i| (i as u8).wrapping_mul(7));
        assert!(id_valido(&nuevo_id(&bytes)));
    }

    #[test]
    fn id_valido_rechaza_longitudes_distintas_de_64() {
        assert!(!id_valido(""));
        assert!(!id_valido(&"a".repeat(63)));
        assert!(!id_valido(&"a".repeat(65)));
    }

    #[test]
    fn id_valido_rechaza_lo_que_no_es_hex_en_minuscula() {
        assert!(!id_valido(&"g".repeat(64)));
        assert!(!id_valido(&"A".repeat(64)));
        assert!(!id_valido(&format!("{}0", "z".repeat(63))));
    }

    #[test]
    fn id_valido_ignora_espacios_de_los_extremos() {
        let id = "a".repeat(64);
        assert!(id_valido(&format!("\n  {id}  \n")));
    }

    #[test]
    fn huella_de_es_determinista_y_de_64_hex() {
        let a = huella_de("id-de-prueba", "sal-de-prueba");
        let b = huella_de("id-de-prueba", "sal-de-prueba");
        assert_eq!(a, b);
        assert_eq!(a.len(), 64);
        assert!(a
            .bytes()
            .all(|x| x.is_ascii_hexdigit() && !x.is_ascii_uppercase()));
    }

    #[test]
    fn huella_de_coincide_con_el_vector_de_sha256_de_abc() {
        // SHA-256("abc") = ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
        assert_eq!(
            huella_de("a", "bc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn huella_de_cambia_si_cambia_el_id_o_la_sal() {
        assert_ne!(huella_de("uno", "sal"), huella_de("dos", "sal"));
        assert_ne!(huella_de("uno", "sal"), huella_de("uno", "otra"));
    }
}
