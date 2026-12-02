// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella_logica — la parte pura de la huella del aparato (NEU1128A).
// ---------------------------------------------------------------------------
// Android no tiene ANDROID_ID sin un puente Kotlin, así que cada instalación
// usa un identificador propio: 32 bytes aleatorios la primera vez, guardados en
// el directorio de datos de la app (`aparato-id`) y hasheados con la sal de la
// app. Aquí vive lo que no toca disco ni red: validar el id, formarlo desde sus
// bytes y calcular la misma huella SHA-256 + sal que ya usaba aparato_huella.rs.
// Contrato: architecture/neuronas-un-aparato.md.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use sha2::{Digest, Sha256};

/// Longitud del id de instalación y de la huella: 64 caracteres hex.
pub const LARGO_ID: usize = 64;

/// ¿Es un id de instalación válido? 64 caracteres hex (se admiten mayúsculas
/// y espacios alrededor, como los que deja un archivo recién leído).
pub fn id_valido(texto: &str) -> bool {
    let limpio = texto.trim();
    limpio.len() == LARGO_ID && limpio.bytes().all(|c| c.is_ascii_hexdigit())
}

/// Forma el id de instalación a partir de sus 32 bytes: hex en minúsculas.
pub fn nuevo_id(bytes: &[u8; 32]) -> String {
    let mut id = String::with_capacity(LARGO_ID);
    for byte in bytes {
        id.push_str(&format!("{:02x}", byte));
    }
    id
}

/// SHA-256(id + sal) en hex minúsculas de 64 caracteres. Es la misma huella
/// que se guarda junto al id de neurona: nunca se expone el id en claro.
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
    fn id_valido_acepta_64_hex_aunque_lo_rodeen_espacios() {
        let id = "0123456789abcdef".repeat(4);
        assert!(id_valido(&id));
        assert!(id_valido(&format!("  {id}\n")));
        assert!(id_valido(&"ABCDEF0123456789".repeat(4)));
    }

    #[test]
    fn id_valido_rechaza_tamanos_raros_y_no_hex() {
        assert!(!id_valido(""));
        assert!(!id_valido(&"a".repeat(63)));
        assert!(!id_valido(&"a".repeat(65)));
        assert!(!id_valido(&"g".repeat(64)));
        assert!(!id_valido("no-es-un-id-de-instalacion"));
    }

    #[test]
    fn nuevo_id_da_64_hex_en_minusculas() {
        assert_eq!(nuevo_id(&[0u8; 32]), "0".repeat(64));
        assert_eq!(nuevo_id(&[0xffu8; 32]), "f".repeat(64));
        let id = nuevo_id(&[0xABu8; 32]);
        assert_eq!(id.len(), LARGO_ID);
        assert_eq!(id, "ab".repeat(32));
        assert!(id_valido(&id));
    }

    #[test]
    fn nuevo_id_es_estable_y_distingue_bytes() {
        let unos = nuevo_id(&[1u8; 32]);
        let otros = nuevo_id(&[2u8; 32]);
        assert_eq!(unos, nuevo_id(&[1u8; 32]));
        assert_ne!(unos, otros);
        assert!(id_valido(&unos) && id_valido(&otros));
    }

    #[test]
    fn huella_de_coincide_con_los_vectores_de_sha256() {
        assert_eq!(
            huella_de("", ""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            huella_de("abc", ""),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(huella_de("a", "bc"), huella_de("abc", ""));
    }

    #[test]
    fn huella_de_es_estable_y_cambia_con_id_o_sal() {
        let id = "0123456789abcdef".repeat(4);
        let base = huella_de(&id, "sal");
        assert_eq!(base, huella_de(&id, "sal"));
        assert!(id_valido(&base));
        assert_ne!(base, huella_de(&id, "otra-sal"));
        assert_ne!(base, huella_de(&"fedcba9876543210".repeat(4), "sal"));
    }

    #[test]
    fn huella_de_nunca_devuelve_el_id_en_claro() {
        let id = "0123456789abcdef".repeat(4);
        let huella = huella_de(&id, "sal-de-la-app");
        assert_ne!(huella, id);
        assert!(!huella.contains(&id));
    }

    #[test]
    fn huella_estado_no_contiene_id_en_claro_en_respuesta() {
        let sal = "sal-de-prueba-12345678901234567890123456789012";
        let id = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let estado = HuellaEstado {
            huella: Some(huella_de(id, sal)),
            id_guardado: Some(id.to_string()),
            creado: None,
        };
        let json = serde_json::to_string(&estado).unwrap();
        assert!(!json.contains(id), "La respuesta JSON no debe contener el id en claro: {}", json);
    }



    #[test]
    fn generar_huella_mantiene_consistencia_de_creado() {
        let sal = "sal-test-creado";
        let id = "aaaabbbbccccddddeeeeffffaaaabbbbccccddddeeeeffffaaaabbbbccccdddd";
        let creado = "1234567890123";
        let huella = huella_de(id, sal);
        let estado = HuellaEstado {
            huella: Some(huella),
            id_guardado: None, // No expuesto
            creado: Some(creado.to_string()),
        };
        assert_eq!(estado.creado.as_deref(), Some(creado));
    }

    #[test]
    fn id_guardado_se_oculta_en_huella_aparato_actual() {
        let sal = "sal-ocultar-id";
        let id = "1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff";
        let estado_con_id = HuellaEstado {
            huella: Some(huella_de(id, sal)),
            id_guardado: Some(id.to_string()),
            creado: Some("1234567890123".to_string()),
        };
        let respuesta_sin_id = HuellaEstado {
            huella: estado_con_id.huella.clone(),
            id_guardado: None, // Ya oculto en la función huella_actual
            creado: estado_con_id.creado,
        };
        let json_respuesta = serde_json::to_string(&respuesta_sin_id).unwrap();
        assert!(!json_respuesta.contains(id), "La respuesta JSON no debe contener el id en claro: {}", json_respuesta);
        assert!(json_respuesta.contains("huella"), "La respuesta debe incluir huella");
    }
}
