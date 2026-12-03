// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella_logica — la parte pura de la huella del aparato (NEU1125A-d1).
// ---------------------------------------------------------------------------
// Cada plataforma tiene su identificador nativo estable:
//   Android: Settings.Secure.ANDROID_ID (64 hex)
//   macOS:   IOPlatformUUID (UUID string)
//   Linux:   /etc/machine-id (32 hex)
//   Windows: MachineGuid del registro (UUID string)
// Aquí vive lo que no toca disco ni red: validar ids, normalizarlos a 64 hex
// y calcular la huella SHA-256 + sal. Nunca se expone el id en claro.
// Contrato: architecture/neuronas-un-aparato.md, NEU1125A-d1 §2.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use sha2::{Digest, Sha256};

/// Longitud estándar de la huella y de los ids normalizados: 64 caracteres hex.
pub const LARGO_ID: usize = 64;

/// ¿Es un id normalizado válido? 64 caracteres hex (se admiten mayúsculas
/// y espacios alrededor, como los que deja un archivo recién leído).
pub fn id_valido(texto: &str) -> bool {
    let limpio = texto.trim();
    limpio.len() == LARGO_ID && limpio.bytes().all(|c| c.is_ascii_hexdigit())
}

/// Forma un id normalizado a partir de 32 bytes: hex en minúsculas.
pub fn nuevo_id(bytes: &[u8; 32]) -> String {
    let mut id = String::with_capacity(LARGO_ID);
    for byte in bytes {
        id.push_str(&format!("{:02x}", byte));
    }
    id
}

/// Normaliza un identificador de plataforma a 64 hex minúsculas.
/// - Android ID: ya es 64 hex.
/// - UUID (macOS/Windows): quita guiones, rellena a 64 hex con ceros a la izquierda si hace falta.
/// - Linux machine-id: ya es 32 hex, rellena a 64 hex.
pub fn normalizar_id(plataforma: &str, id_raw: &str) -> Result<String, String> {
    let limpio = id_raw.trim();
    match plataforma {
        "android" => {
            if limpio.len() == 64 && limpio.bytes().all(|c| c.is_ascii_hexdigit()) {
                Ok(limpio.to_lowercase())
            } else {
                Err("ANDROID_ID inválido: se esperan 64 hex".into())
            }
        }
        "macos" | "windows" => {
            // UUID formato: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx (36 chars -> 32 hex)
            let sin_guiones: String = limpio.chars().filter(|c| *c != '-').collect();
            if sin_guiones.len() == 32 && sin_guiones.bytes().all(|c| c.is_ascii_hexdigit()) {
                // Rellenar a 64 hex con ceros a la izquierda
                Ok(format!("{:0>64}", sin_guiones.to_lowercase()))
            } else {
                Err(format!("UUID inválido para {plataforma}: se esperan 32 hex sin guiones"))
            }
        }
        "linux" => {
            // /etc/machine-id es 32 hex
            if limpio.len() == 32 && limpio.bytes().all(|c| c.is_ascii_hexdigit()) {
                Ok(format!("{:0>64}", limpio.to_lowercase()))
            } else {
                Err("machine-id inválido: se esperan 32 hex".into())
            }
        }
        _ => Err(format!("Plataforma desconocida: {plataforma}")),
    }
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

/// Verifica que una huella coincide con la recalculada (id + sal).
/// Útil para tests y para la verificación en aparato_huella.rs.
pub fn verificar_huella(id: &str, sal: &str, huella_esperada: &str) -> bool {
    huella_de(id, sal) == huella_esperada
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
    fn normalizar_id_android_acepta_64_hex() {
        let id = "0123456789abcdef".repeat(4);
        assert_eq!(normalizar_id("android", &id).unwrap(), id);
        assert_eq!(normalizar_id("android", &"  \n  ").unwrap_err(), "ANDROID_ID inválido: se esperan 64 hex");
        assert_eq!(normalizar_id("android", &"g".repeat(64)).unwrap_err(), "ANDROID_ID inválido: se esperan 64 hex");
    }

    #[test]
    fn normalizar_id_macos_windows_desde_uuid() {
        let uuid = "123e4567-e89b-12d3-a456-426614174000";
        let esperado = format!("{:0>64}", "123e4567e89b12d3a456426614174000");
        assert_eq!(normalizar_id("macos", uuid).unwrap(), esperado);
        assert_eq!(normalizar_id("windows", uuid).unwrap(), esperado);
        // Con mayúsculas y guiones
        assert_eq!(normalizar_id("macos", "123E4567-E89B-12D3-A456-426614174000").unwrap(), esperado);
        // UUID inválido
        assert!(normalizar_id("macos", "no-es-uuid").is_err());
        assert!(normalizar_id("macos", "123").is_err());
    }

    #[test]
    fn normalizar_id_linux_desde_machine_id() {
        let machine_id = "a".repeat(32);
        let esperado = format!("{:0>64}", machine_id);
        assert_eq!(normalizar_id("linux", &machine_id).unwrap(), esperado);
        assert_eq!(normalizar_id("linux", &format!("  {machine_id}\n  ")).unwrap(), esperado);
        assert!(normalizar_id("linux", "corto").is_err());
        assert!(normalizar_id("linux", "g".repeat(32)).is_err());
    }

    #[test]
    fn verificar_huella_coincide_con_recalculo() {
        let id = "0123456789abcdef".repeat(4);
        let sal = "sal-de-prueba";
        let huella = huella_de(&id, sal);
        assert!(verificar_huella(&id, sal, &huella));
        assert!(!verificar_huella(&id, "otra-sal", &huella));
        assert!(!verificar_huella(&"fedcba9876543210".repeat(4), sal, &huella));
    }
}
