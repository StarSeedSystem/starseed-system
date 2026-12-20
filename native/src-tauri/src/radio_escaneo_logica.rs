// ═══════════════════════════════════════════════════════════════════════════
// radio_escaneo_logica — lo PURO del escaneo propio de Wi-Fi y BLE para el espectrograma (RAD1217B).
// ---------------------------------------------------------------------------
// La web (src/lib/network/radios/escaneo-nativo.ts) lee la orden `radio_escaneo` y convierte cada red y cada
// anuncio en energía por frecuencia. Aquí solo van los tipos que viajan (JSON en snake_case, como lo espera
// `leerEscaneoNativo`), las tablas de CoreWLAN y el registro de anuncios BLE oídos.
// Privacidad: NUNCA viajan direcciones MAC, BSSID, nombres de red ni identificadores de aparato: para el
// espectro bastan frecuencia, ancho, RSSI y ruido. El registro BLE guarda solo un resumen (hash) del id.
// Sin dependencias nuevas; compila en todos los sistemas (pruebas en Linux con `cargo test`).
// ═══════════════════════════════════════════════════════════════════════════

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Versión del formato (la web rechaza otra).
pub const VERSION: u8 = 1;
/// Lo que la web ya no usa (EDAD_MAX_LECTURA_MS): 5 minutos.
pub const EDAD_MAX_MS: u64 = 300_000;
/// Tope de redes y de anuncios por escaneo (la web corta en 128 igual).
pub const TOPE: usize = 128;
/// Tope de aparatos distintos que recuerda el registro BLE.
pub const TOPE_REGISTRO: usize = 512;
/// Archivo que deja Kotlin en la carpeta compartida de Android (EscaneoRadioStarSeed.kt).
pub const ARCHIVO_ANDROID: &str = "radio_escaneo.json";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct RedEscaneo {
    /// Canal (macOS: CoreWLAN `channelNumber`); null si el sistema da la frecuencia.
    pub canal: Option<u32>,
    /// "2,4 GHz" | "5 GHz" | "6 GHz" (el mismo texto que `RadioLocal`).
    pub banda: Option<String>,
    /// Frecuencia central en MHz (Android: `ScanResult.frequency`).
    pub frecuencia_mhz: Option<u32>,
    pub ancho_mhz: Option<u32>,
    pub rssi_dbm: Option<i32>,
    pub ruido_dbm: Option<i32>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AnuncioBle {
    pub rssi_dbm: i32,
    /// Canal BLE (37/38/39 o 0–36) si el sistema lo da; CoreBluetooth no lo da.
    pub canal: Option<u32>,
    pub visto_hace_ms: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ParteWifi {
    /// "ok" | "sin-permiso" | "apagado" | "no-disponible"
    pub estado: String,
    pub motivo: String,
    pub redes: Vec<RedEscaneo>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ParteBle {
    pub estado: String,
    pub motivo: String,
    pub dispositivos: Vec<AnuncioBle>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Escaneo {
    pub v: u8,
    /// Hora del escaneo (epoch ms). 0 = sin escaneo todavía (la web lo descarta).
    pub medido_ms: u64,
    pub plataforma: String,
    pub wifi: Option<ParteWifi>,
    pub ble: Option<ParteBle>,
}

impl ParteWifi {
    pub fn sin(estado: &str, motivo: &str) -> Self {
        ParteWifi { estado: estado.into(), motivo: motivo.into(), redes: vec![] }
    }
}
impl ParteBle {
    pub fn sin(estado: &str, motivo: &str) -> Self {
        ParteBle { estado: estado.into(), motivo: motivo.into(), dispositivos: vec![] }
    }
}

/// Nombre de la plataforma con el que la web etiqueta la fuente («Mac», «Android»…).
pub fn plataforma() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "android") {
        "android"
    } else if cfg!(target_os = "ios") {
        "ios"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    }
}

/// CoreWLAN `CWChannelBand`: 1 = 2 GHz, 2 = 5 GHz, 3 = 6 GHz (macOS 13+). Texto igual que `RadioLocal.banda`.
pub fn banda_texto(b: i64) -> Option<&'static str> {
    match b {
        1 => Some("2,4 GHz"),
        2 => Some("5 GHz"),
        3 => Some("6 GHz"),
        _ => None,
    }
}

/// CoreWLAN `CWChannelWidth`: 1 = 20, 2 = 40, 3 = 80, 4 = 160 MHz; 0 = desconocido.
pub fn ancho_de_corewlan(w: i64) -> Option<u32> {
    match w {
        1 => Some(20),
        2 => Some(40),
        3 => Some(80),
        4 => Some(160),
        _ => None,
    }
}

/// RSSI y ruido de CoreWLAN: 0 (o positivo) es «sin dato».
pub fn dbm_valido(x: i64) -> Option<i32> {
    (-127..0).contains(&x).then_some(x as i32)
}

/// Anuncios BLE oídos: un resumen del id (no el id) → (RSSI más reciente, hora).
#[derive(Default, Debug)]
pub struct RegistroBle {
    vistos: HashMap<u64, (i32, u64)>,
}

impl RegistroBle {
    pub fn anotar(&mut self, resumen_id: u64, rssi: i32, ahora_ms: u64) {
        if !(-126..20).contains(&rssi) {
            return; // -127 y 127 = sin dato
        }
        self.vistos.insert(resumen_id, (rssi, ahora_ms));
        if self.vistos.len() > TOPE_REGISTRO {
            self.vistos.retain(|_, (_, t)| ahora_ms.saturating_sub(*t) <= EDAD_MAX_MS);
        }
    }

    /// Lo oído en los últimos 5 minutos, del más fuerte al más débil, como mucho `TOPE`.
    pub fn foto(&self, ahora_ms: u64) -> Vec<AnuncioBle> {
        let mut v: Vec<AnuncioBle> = self
            .vistos
            .values()
            .filter(|(_, t)| ahora_ms.saturating_sub(*t) <= EDAD_MAX_MS)
            .map(|(r, t)| AnuncioBle { rssi_dbm: *r, canal: None, visto_hace_ms: ahora_ms.saturating_sub(*t) })
            .collect();
        v.sort_by(|a, b| b.rssi_dbm.cmp(&a.rssi_dbm).then(a.visto_hace_ms.cmp(&b.visto_hace_ms)));
        v.truncate(TOPE);
        v
    }
}

/// Resumen del id de un aparato BLE (no se guarda el id): FNV-1a de 64 bits.
pub fn resumen(id: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in id.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// Lee lo que dejó Kotlin (Android). None si no está o no es un escaneo; recorta a `TOPE`.
pub fn leer_android(texto: &str) -> Option<Escaneo> {
    let mut e: Escaneo = serde_json::from_str(texto).ok()?;
    if e.v != VERSION || e.medido_ms == 0 {
        return None;
    }
    if let Some(w) = e.wifi.as_mut() {
        w.redes.truncate(TOPE);
    }
    if let Some(b) = e.ble.as_mut() {
        b.dispositivos.truncate(TOPE);
    }
    e.plataforma = "android".into();
    Some(e)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn tablas_de_corewlan() {
        assert_eq!(banda_texto(1), Some("2,4 GHz"));
        assert_eq!(banda_texto(3), Some("6 GHz"));
        assert_eq!(banda_texto(0), None);
        assert_eq!(ancho_de_corewlan(3), Some(80));
        assert_eq!(ancho_de_corewlan(0), None);
        assert_eq!(dbm_valido(-61), Some(-61));
        assert_eq!(dbm_valido(0), None);
    }

    #[test]
    fn registro_ble_sin_ids_y_con_caducidad() {
        let mut r = RegistroBle::default();
        r.anotar(resumen("A"), -70, 1_000);
        r.anotar(resumen("B"), -50, 2_000);
        r.anotar(resumen("A"), -65, 3_000); // el mismo aparato: se actualiza, no se duplica
        r.anotar(resumen("C"), -127, 3_000); // sin dato
        let f = r.foto(4_000);
        assert_eq!(f.iter().map(|a| a.rssi_dbm).collect::<Vec<_>>(), vec![-50, -65]);
        assert_eq!(f[1].visto_hace_ms, 1_000);
        assert!(r.foto(4_000 + EDAD_MAX_MS + 2_001).is_empty());
        let j = serde_json::to_string(&f).unwrap();
        assert!(!j.contains("\"A\""));
    }

    #[test]
    fn el_json_es_el_que_espera_la_web() {
        let e = Escaneo {
            v: VERSION,
            medido_ms: 5,
            plataforma: "macos".into(),
            wifi: Some(ParteWifi { estado: "ok".into(), motivo: String::new(), redes: vec![RedEscaneo { canal: Some(6), banda: Some("2,4 GHz".into()), frecuencia_mhz: None, ancho_mhz: Some(20), rssi_dbm: Some(-48), ruido_dbm: Some(-95) }] }),
            ble: Some(ParteBle::sin("sin-permiso", "Bluetooth sin permiso")),
        };
        let j = serde_json::to_value(&e).unwrap();
        assert_eq!(j["wifi"]["redes"][0]["rssi_dbm"], -48);
        assert_eq!(j["ble"]["estado"], "sin-permiso");
        assert_eq!(j["medido_ms"], 5);
    }

    #[test]
    fn android_se_lee_con_cuidado() {
        let t = r#"{"v":1,"medido_ms":9,"plataforma":"x","wifi":{"estado":"ok","motivo":"","redes":[{"canal":null,"banda":null,"frecuencia_mhz":2412,"ancho_mhz":20,"rssi_dbm":-70,"ruido_dbm":null}]},"ble":null}"#;
        let e = leer_android(t).unwrap();
        assert_eq!(e.plataforma, "android");
        assert_eq!(e.wifi.unwrap().redes[0].frecuencia_mhz, Some(2412));
        assert!(leer_android(r#"{"v":1,"medido_ms":0,"plataforma":"x","wifi":null,"ble":null}"#).is_none());
        assert!(leer_android("no").is_none());
    }
}
