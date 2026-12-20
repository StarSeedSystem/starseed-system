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
use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};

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
///
/// REV1220-3 · Tope duro de `TOPE_REGISTRO` aparatos: al pasarse se expulsa el oído hace más tiempo. Para no recorrer el
/// mapa en cada anuncio (coste cuadrático en un sitio lleno), una cola guarda el orden en que se oyó cada aparato con un
/// número de secuencia; una entrada de la cola cuyo número ya no es el del mapa está «vieja» (el aparato se volvió a oír)
/// y se salta. La cola se compacta al pasar de 2 × `TOPE_REGISTRO`, así que todo es O(1) amortizado.
#[derive(Default, Debug)]
pub struct RegistroBle {
    /// resumen → (RSSI, hora, secuencia del último anuncio)
    vistos: HashMap<u64, (i32, u64, u64)>,
    /// (resumen, secuencia) en el orden en que se oyeron
    orden: VecDeque<(u64, u64)>,
    secuencia: u64,
}

impl RegistroBle {
    pub fn anotar(&mut self, resumen_id: u64, rssi: i32, ahora_ms: u64) {
        if !(-126..20).contains(&rssi) {
            return; // -127 y 127 = sin dato
        }
        self.secuencia += 1;
        let sec = self.secuencia;
        self.vistos.insert(resumen_id, (rssi, ahora_ms, sec));
        self.orden.push_back((resumen_id, sec));
        // Por delante de la cola: lo caducado y, si hay más de la cuenta, lo más antiguo.
        while let Some(&(id, s)) = self.orden.front() {
            let vigente = matches!(self.vistos.get(&id), Some(&(_, _, sv)) if sv == s);
            if !vigente {
                self.orden.pop_front();
                continue;
            }
            let t = self.vistos[&id].1;
            if self.vistos.len() > TOPE_REGISTRO || ahora_ms.saturating_sub(t) > EDAD_MAX_MS {
                self.vistos.remove(&id);
                self.orden.pop_front();
                continue;
            }
            break;
        }
        if self.orden.len() > 2 * TOPE_REGISTRO {
            let vistos = &self.vistos;
            self.orden.retain(|(id, s)| matches!(vistos.get(id), Some(&(_, _, sv)) if sv == *s));
        }
    }

    /// Cuántos aparatos guarda ahora (nunca más de `TOPE_REGISTRO`).
    #[cfg(test)]
    fn len(&self) -> usize {
        self.vistos.len()
    }

    #[cfg(test)]
    fn contiene(&self, resumen_id: u64) -> bool {
        self.vistos.contains_key(&resumen_id)
    }

    #[cfg(test)]
    fn cola_len(&self) -> usize {
        self.orden.len()
    }

    /// Lo oído en los últimos 5 minutos, del más fuerte al más débil, como mucho `TOPE`.
    pub fn foto(&self, ahora_ms: u64) -> Vec<AnuncioBle> {
        let mut v: Vec<AnuncioBle> = self
            .vistos
            .values()
            .filter(|(_, t, _)| ahora_ms.saturating_sub(*t) <= EDAD_MAX_MS)
            .map(|(r, t, _)| AnuncioBle { rssi_dbm: *r, canal: None, visto_hace_ms: ahora_ms.saturating_sub(*t) })
            .collect();
        v.sort_by(|a, b| b.rssi_dbm.cmp(&a.rssi_dbm).then(a.visto_hace_ms.cmp(&b.visto_hace_ms)));
        v.truncate(TOPE);
        v
    }
}

/// REV1220-4 · ¿Puede la orden lanzar un escaneo ACTIVO de Wi-Fi? La web manda `activo: false` con una llamada en
/// curso (o sin el espectrograma a la vista); una web anterior no manda nada y se mantiene lo de antes (sí).
pub fn escaneo_activo_permitido(activo: Option<bool>) -> bool {
    activo.unwrap_or(true)
}

/// REV1220-4 · Pone la bandera a `false` al salir de su ámbito, también si el hilo entra en pánico (con
/// `panic = "unwind"`, el de desarrollo; en release `panic = "abort"` cierra la app entera). Así un pánico del hilo de
/// escaneo no deja «escaneando» en true para siempre (y el espectrograma sin escaneos nuevos).
pub struct GuardaBandera(pub &'static AtomicBool);

impl Drop for GuardaBandera {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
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

    /// REV1220-3: en un sitio lleno (más de `TOPE_REGISTRO` aparatos en 5 minutos) el registro no crece sin tope:
    /// se expulsa el oído hace más tiempo y lo reciente se queda.
    #[test]
    fn registro_ble_con_tope_duro_expulsa_el_mas_antiguo() {
        let mut r = RegistroBle::default();
        let n = TOPE_REGISTRO + 300;
        for i in 0..n {
            r.anotar(resumen(&format!("aparato-{i}")), -60, 1_000 + i as u64);
            assert!(r.len() <= TOPE_REGISTRO, "len {} tras {} anuncios", r.len(), i + 1);
        }
        assert_eq!(r.len(), TOPE_REGISTRO);
        // Los 300 primeros se fueron; el último sigue.
        assert!(!r.contiene(resumen("aparato-0")));
        assert!(!r.contiene(resumen("aparato-299")));
        assert!(r.contiene(resumen("aparato-300")));
        assert!(r.contiene(resumen(&format!("aparato-{}", n - 1))));
        // Volver a oír uno antiguo lo hace reciente: no se expulsa antes que los demás.
        r.anotar(resumen("aparato-300"), -55, 10_000);
        r.anotar(resumen("nuevo"), -55, 10_001);
        assert!(r.contiene(resumen("aparato-300")));
        assert!(!r.contiene(resumen("aparato-301")));
        assert!(r.cola_len() <= 2 * TOPE_REGISTRO + 1);
    }

    /// REV1220-3: muchos re-anuncios del mismo aparato no hacen crecer la cola interna (coste amortizado O(1)).
    #[test]
    fn registro_ble_reanuncios_no_crecen_sin_tope() {
        let mut r = RegistroBle::default();
        for i in 0..100_000u64 {
            r.anotar(resumen(if i % 2 == 0 { "A" } else { "B" }), -60, i);
        }
        assert_eq!(r.len(), 2);
        assert!(r.cola_len() <= 2 * TOPE_REGISTRO + 1);
        // Lo caducado se va al anotar aunque no se pase del tope.
        r.anotar(resumen("C"), -60, 100_000 + EDAD_MAX_MS + 1);
        assert_eq!(r.len(), 1);
    }

    #[test]
    fn escaneo_activo_solo_si_la_web_lo_permite() {
        assert!(escaneo_activo_permitido(None)); // web anterior: como antes
        assert!(escaneo_activo_permitido(Some(true)));
        assert!(!escaneo_activo_permitido(Some(false))); // llamada en curso
    }

    #[test]
    fn la_guarda_suelta_la_bandera_aunque_el_hilo_entre_en_panico() {
        static B: AtomicBool = AtomicBool::new(false);
        B.store(true, Ordering::SeqCst);
        let h = std::thread::spawn(|| {
            let _g = GuardaBandera(&B);
            panic!("CoreWLAN reventó");
        });
        assert!(h.join().is_err());
        assert!(!B.load(Ordering::SeqCst));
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
