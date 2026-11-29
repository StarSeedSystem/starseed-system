// ═══════════════════════════════════════════════════════════════════════════
// nfc — comandos del NFC de las neuronas (NFC1126B). Contrato: architecture/nfc-neuronas.md §2 y §10.
// ---------------------------------------------------------------------------
//   · `nfc_capacidad`        → qué puede este aparato: lector, emulador (HCE), las dos o ninguna. No enciende nada.
//   · `nfc_iniciar`          → empieza a turnarse lector/tarjeta con la tarjeta de neurona que da la web (base64, ≤ 1 KB,
//                              ya firmada: aquí no se firma ni se guarda nada). Cada encuentro sale como evento
//                              `nfc://encuentro` { seq, via, bytes_b64 }: la FIRMA y los 30 s de vida los comprueba la web
//                              con `src/lib/nfc/tarjeta.ts` antes de enseñar nada.
//   · `nfc_parar`            → apaga los dos papeles y olvida la tarjeta.
//   · `nfc_escribir_etiqueta`→ escribe la tarjeta en la PRÓXIMA etiqueta NDEF que se acerque (la persona acaba de pedirlo).
//   · `nfc_leer_oferta_aparato` → lee registro NDEF de emparejamiento Bluetooth OOB (application/vnd.bluetooth.ep.oob/.le.oob)
//                              y devuelve la oferta para decidir conexión según preferencias.
// Android: Kotlin en NfcStarSeed.kt/HceStarSeed.kt, por archivos como la ubicación. Escritorio e iOS: responden
// `ninguno` / `false` sin fallar (el lector USB es NFC1126G; iOS, NFC1126G también).
// ═══════════════════════════════════════════════════════════════════════════

use crate::nfc_logica::{self as logica, Modo};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

pub const EVENTO_ENCUENTRO: &str = "nfc://encuentro";
pub const EVENTO_APARATO: &str = "nfc://aparato";

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct CapacidadNfc {
    pub version: u32,
    pub plataforma: String,
    /// «ninguno» | «lector» | «emulador» | «lector_y_emulador» (lo que va en `capacidades.nfc`).
    pub modo: String,
    /// El aparato tiene NFC pero está apagado en los ajustes del sistema.
    pub apagado_en_sistema: bool,
    pub activo: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct EncuentroNfc {
    pub seq: u64,
    /// «neurona» (leí a otra por APDU), «etiqueta» (leí un NDEF), «leida» (otra me leyó) o «escrita».
    pub via: String,
    /// La tarjeta ajena tal cual, SIN verificar (la verifica la web). Vacío en «leida» y «escrita».
    pub bytes_b64: Option<String>,
}

#[derive(Deserialize)]
struct NdefOobInterno {
    direccion: String,
    nombre: String,
    uuid: Option<String>,
    puerto: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct CapacidadesAparato {
    pub bluetooth_edr: bool,
    pub bluetooth_le: bool,
    pub wifi_direct: bool,
    pub bateria: Option<u8>,
    pub botones: Option<bool>,
    pub pantalla: Option<bool>,
    pub mic: bool,
    pub altavoces: u8,
    pub tipo_pantalla: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct OfrecidaAparato {
    pub tipo: String,
    pub nombre: String,
    pub direccion: String,
    pub perfil_audio: String,
    pub volumen_inicial: f32,
    pub privacidad: String,
}

fn ninguno() -> CapacidadNfc {
    CapacidadNfc { version: logica::VERSION_NFC, plataforma: std::env::consts::OS.into(), modo: Modo::Ninguno.como_texto().into(), apagado_en_sistema: false, activo: false }
}

/// De `estado.json` de Kotlin a la capacidad (separado para probarlo sin aparato).
pub fn capacidad_de_estado(e: &serde_json::Value, plataforma: &str) -> CapacidadNfc {
    let b = |k: &str| e.get(k).and_then(|v| v.as_bool()).unwrap_or(false);
    let modo = Modo::de_capacidades(b("lector"), b("emulador"));
    CapacidadNfc {
        version: logica::VERSION_NFC,
        plataforma: plataforma.into(),
        apagado_en_sistema: modo != Modo::Ninguno && !b("encendido"),
        modo: modo.como_texto().into(),
        activo: b("activo"),
    }
}

/// Los encuentros de `estado.json` con `seq` mayor que `desde`, en orden.
pub fn encuentros_nuevos(e: &serde_json::Value, desde: u64) -> Vec<EncuentroNfc> {
    let mut v: Vec<EncuentroNfc> = e
        .get("encuentros")
        .and_then(|a| a.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|x| {
                    let seq = x.get("seq")?.as_u64()?;
                    let via = x.get("via")?.as_str()?.to_string();
                    (seq > desde && ["neurona", "etiqueta", "leida", "escrita"].contains(&via.as_str()))
                        .then(|| EncuentroNfc { seq, via, bytes_b64: x.get("bytes_b64").and_then(|b| b.as_str()).map(String::from) })
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort_by_key(|x| x.seq);
    v
}

/// La petición que lee Kotlin. La tarjeta no pasa de 1 KB (en base64, unos 1,4 KB): una mayor se rechaza aquí.
pub fn peticion_json(id: u64, orden: &str, tarjeta_b64: Option<&str>) -> Result<String, String> {
    if !["iniciar", "parar", "escribir", "leer_oferta_aparato"].contains(&orden) {
        return Err(format!("orden NFC desconocida: {orden}"));
    }
    if orden == "leer_oferta_aparato" && tarjeta_b64.is_none() {
        return Err("leer_oferta_aparato pide los bytes NDEF".into());
    }
    if orden != "leer_oferta_aparato" && tarjeta_b64.map(|t| t.len() > logica::MAX_TARJETA * 4 / 3 + 4).unwrap_or(false) {
        return Err("la tarjeta de neurona pasa de 1 KB".into());
    }
    if orden == "escribir" && tarjeta_b64.map(str::is_empty).unwrap_or(true) {
        return Err("escribir pide la tarjeta".into());
    }
    Ok(serde_json::json!({ "id": id, "orden": orden, "tarjeta_b64": tarjeta_b64.unwrap_or("") }).to_string())
}

fn detectar_tipo_aparato(direccion: &str) -> &'static str {
    if direccion.len() <= 17 { "auriculares" } else { "bocina" }
}

fn capacidades_por_tipo(tipo: &str) -> CapacidadesAparato {
    match tipo {
        "auriculares" => CapacidadesAparato { bluetooth_edr: false, bluetooth_le: true, wifi_direct: false, bateria: None, botones: None, pantalla: None, mic: true, altavoces: 1, tipo_pantalla: None },
        "bocina" => CapacidadesAparato { bluetooth_edr: true, bluetooth_le: true, wifi_direct: false, bateria: Some(80), botones: Some(false), pantalla: Some(false), mic: false, altavoces: 2, tipo_pantalla: None },
        "wearable" => CapacidadesAparato { bluetooth_edr: false, bluetooth_le: true, wifi_direct: false, bateria: Some(50), botones: Some(true), pantalla: Some(true), mic: true, altavoces: 1, tipo_pantalla: Some("oled".to_string()) },
        _ => CapacidadesAparato { bluetooth_edr: true, bluetooth_le: true, wifi_direct: false, bateria: Some(80), botones: Some(false), pantalla: None, mic: true, altavoces: 1, tipo_pantalla: None },
    }
}

fn nombre_bluetooth(direccion: &str) -> String {
    let limpio = direccion.replace(&[':', '-'][..], "").to_uppercase();
    if limpio.len() == 12 { format!("BT:{}", &limpio[6..]) } else if limpio.len() == 32 { format!("BLE:{}", &limpio[16..]) } else { direccion.to_string() }
}

#[derive(Serialize)]
pub struct CapacidadesAparato {
    pub bluetooth_edr: bool,
    pub bluetooth_le: bool,
    pub wifi_direct: bool,
    pub bateria: Option<u8>,
    pub botones: Option<bool>,
    pub pantalla: Option<bool>,
    pub mic: bool,
    pub altavoces: u8,
    pub tipo_pantalla: Option<String>,
}

#[derive(Serialize)]
pub struct OfrecidaAparato {
    pub tipo: String,
    pub nombre: String,
    pub direccion: String,
    pub perfil_audio: String,
    pub volumen_inicial: f32,
    pub privacidad: String,
}

fn detectar_tipo_aparato(direccion: &str) -> &'static str {
    if direccion.len() <= 17 { "auriculares" } else { "bocina" }
}

fn capacidades_por_tipo(tipo: &str) -> CapacidadesAparato {
    match tipo {
        "auriculares" => CapacidadesAparato { bluetooth_edr: false, bluetooth_le: true, wifi_direct: false, bateria: None, botones: None, pantalla: None, mic: true, altavoces: 1, tipo_pantalla: None },
        "bocina" => CapacidadesAparato { bluetooth_edr: true, bluetooth_le: true, wifi_direct: false, bateria: Some(80), botones: Some(false), pantalla: Some(false), mic: false, altavoces: 2, tipo_pantalla: None },
        "wearable" => CapacidadesAparato { bluetooth_edr: false, bluetooth_le: true, wifi_direct: false, bateria: Some(50), botones: Some(true), pantalla: Some(true), mic: true, altavoces: 1, tipo_pantalla: Some("oled".to_string()) },
        _ => CapacidadesAparato { bluetooth_edr: true, bluetooth_le: true, wifi_direct: false, bateria: Some(80), botones: Some(false), pantalla: None, mic: true, altavoces: 1, tipo_pantalla: None },
    }
}

fn nombre_bluetooth(direccion: &str) -> String {
    let limpio = direccion.replace(&[':', '-'][..], "").to_uppercase();
    if limpio.len() == 12 { format!("BT:{}", &limpio[6..]) } else if limpio.len() == 32 { format!("BLE:{}", &limpio[16..]) } else { direccion.to_string() }
}

pub fn leer_oferta_aparato(bytes_b64: &str, prefijo: &str) -> Result<OfrecidaAparato, String> {
    let bytes = base64_decode(bytes_b64).map_err(|_| "base64 inválido")?;
    if bytes.is_empty() || bytes.len() > 255 {
        return Err("tamaño fuera de rango".into());
    }
    let texto = String::from_utf8_lossy(&bytes);
    let oob: NdefOobInterno = serde_json::from_str(&texto).map_err(|_| "JSON OOB inválido")?;
    if oob.direccion.is_empty() {
        return Err("faltan campos OOB".into());
    }
    let mac_regex = regex::Regex::new(r"^[0-9A-F:]{17}$").map_err(|_| "regex inválido")?;
    let ble_regex = regex::Regex::new(r"^[0-9A-F]{32}$").map_err(|_| "regex inválido")?;
    if !mac_regex.is_match(&oob.direccion) && !ble_regex.is_match(&oob.direccion) {
        return Err("dirección Bluetooth inválida".into());
    }
    let tipo = detectar_tipo_aparato(&oob.direccion);
    let nombre = if oob.nombre.is_empty() { nombre_bluetooth(&oob.direccion) } else { oob.nombre };
    let perfil = match tipo {
        "auriculares" => "normal",
        "bocina" => "normal",
        "wearable" => "treble",
        _ => "normal",
    };
    let volumen = match tipo {
        "auriculares" => 0.7,
        "bocina" => 0.8,
        "wearable" => 0.6,
        _ => 0.7,
    };
    let privacidad = match prefijo {
        "personal" => "personal",
        "compartido" => "compartido",
        "publico" => "publico",
        _ => "compartido",
    };
    Ok(OfrecidaAparato {
        tipo: tipo.to_string(),
        nombre,
        direccion: oob.direccion,
        perfil_audio: perfil.to_string(),
        volumen_inicial: volumen,
        privacidad: privacidad.to_string(),
    })
}

fn base64_decode(s: &str) -> Result<Vec<u8>, String> {
    base64::decode(s).map_err(|_| "decode error".into())
}

// ─────────────────────────────── Android ───────────────────────────────

#[cfg(target_os = "android")]
mod android_nfc {
    use super::*;
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::time::{Duration, Instant};
    use tauri::Emitter;

    static SECUENCIA: AtomicU64 = AtomicU64::new(0);
    static VIGILANDO: AtomicBool = AtomicBool::new(false);

    fn dir(app: &AppHandle) -> Option<std::path::PathBuf> {
        use tauri::Manager;
        let candidatas = crate::android::dir_datos().map(|d| d.join("nfc")).into_iter().chain(app.path().app_data_dir().ok().map(|d| d.join("files/starseed/nfc")));
        let v: Vec<_> = candidatas.collect();
        v.iter().find(|d| d.join("estado.json").is_file()).cloned().or_else(|| v.into_iter().next())
    }

    pub fn estado(app: &AppHandle) -> Option<serde_json::Value> {
        serde_json::from_str(&std::fs::read_to_string(dir(app)?.join("estado.json")).ok()?).ok()
    }

    fn id_nuevo() -> u64 {
        let base = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_micros() as u64).unwrap_or(0);
        SECUENCIA.fetch_update(Ordering::SeqCst, Ordering::SeqCst, |a| Some(a.max(base) + 1)).unwrap_or(0).max(base) + 1
    }

    /// Deja la petición y espera la respuesta de Kotlin (`respuestas.<id>`).
    pub fn enviar(app: &AppHandle, orden: &str, tarjeta: Option<&str>) -> bool {
        let (Some(d), id) = (dir(app), id_nuevo()) else { return false };
        let Ok(json) = peticion_json(id, orden, tarjeta) else { return false };
        let tmp = d.join(format!("peticion-{id}.tmp"));
        if std::fs::create_dir_all(&d).is_err() || std::fs::write(&tmp, json).is_err() || std::fs::rename(&tmp, d.join(format!("peticion-{id}.json"))).is_err() {
            return false;
        }
        let t0 = Instant::now();
        while t0.elapsed() < Duration::from_secs(5) {
            std::thread::sleep(Duration::from_millis(100));
            if let Some(r) = estado(app).and_then(|e| e.get("respuestas")?.get(id.to_string())?.as_bool()) {
                return r;
            }
        }
        false
    }

    /// Un solo hilo mientras esté encendido: pasa los encuentros nuevos a la web.
    pub fn vigilar(app: AppHandle) {
        if VIGILANDO.swap(true, Ordering::SeqCst) {
            return;
        }
        std::thread::spawn(move || {
            let mut visto = estado(&app).map(|e| encuentros_nuevos(&e, 0).last().map(|x| x.seq).unwrap_or(0)).unwrap_or(0);
            while VIGILANDO.load(Ordering::SeqCst) {
                std::thread::sleep(Duration::from_millis(400));
                let Some(e) = estado(&app) else { continue };
                for x in encuentros_nuevos(&e, visto) {
                    visto = x.seq;
                    let _ = app.emit(EVENTO_ENCUENTRO, x);
                }
            }
        });
    }

    pub fn dejar_de_vigilar() {
        VIGILANDO.store(false, Ordering::SeqCst);
    }
}

// ─────────────────────────────── Comandos ───────────────────────────────

/// Qué puede hacer este aparato con el NFC. No enciende nada ni pregunta.
#[tauri::command]
#[allow(unused_variables)]
pub async fn nfc_capacidad(app: AppHandle) -> CapacidadNfc {
    #[cfg(target_os = "android")]
    {
        let r = tauri::async_runtime::spawn_blocking(move || android_nfc::estado(&app).map(|e| capacidad_de_estado(&e, "android"))).await;
        return r.ok().flatten().unwrap_or_else(ninguno);
    }
    #[allow(unreachable_code)]
    ninguno()
}

/// Empieza a turnarse lector/tarjeta con la tarjeta ya firmada que da la web (base64).
#[tauri::command]
#[allow(unused_variables)]
pub async fn nfc_iniciar(app: AppHandle, tarjeta_b64: Option<String>) -> bool {
    #[cfg(target_os = "android")]
    {
        let a = app.clone();
        let ok = tauri::async_runtime::spawn_blocking(move || android_nfc::enviar(&a, "iniciar", tarjeta_b64.as_deref())).await.unwrap_or(false);
        if ok {
            android_nfc::vigilar(app);
        }
        return ok;
    }
    #[allow(unreachable_code)]
    false
}

#[tauri::command]
#[allow(unused_variables)]
pub async fn nfc_parar(app: AppHandle) -> bool {
    #[cfg(target_os = "android")]
    {
        android_nfc::dejar_de_vigilar();
        return tauri::async_runtime::spawn_blocking(move || android_nfc::enviar(&app, "parar", None)).await.unwrap_or(false);
    }
    #[allow(unreachable_code)]
    false
}

/// Escribe la tarjeta en la próxima etiqueta NDEF que se acerque (la persona acaba de pedirlo).
#[tauri::command]
#[allow(unused_variables)]
pub async fn nfc_escribir_etiqueta(app: AppHandle, tarjeta_b64: String) -> bool {
    #[cfg(target_os = "android")]
    {
        let a = app.clone();
        let ok = tauri::async_runtime::spawn_blocking(move || android_nfc::enviar(&a, "escribir", Some(&tarjeta_b64))).await.unwrap_or(false);
        if ok {
            android_nfc::vigilar(app);
        }
        return ok;
    }
    #[allow(unreachable_code)]
    false
}

/// Lee registro NDEF de emparejamiento Bluetooth OOB y devuelve la oferta para decidir conexión.
#[tauri::command]
pub fn nfc_leer_oferta_aparato(bytes_b64: String, prefijo: String) -> Result<OfrecidaAparato, String> {
    leer_oferta_aparato(&bytes_b64, &prefijo)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use serde_json::json;

    #[test]
    fn en_escritorio_responde_ninguno_sin_fallar() {
        let c = ninguno();
        assert_eq!((c.modo.as_str(), c.activo, c.apagado_en_sistema), ("ninguno", false, false));
    }

    #[test]
    fn la_capacidad_sale_del_estado_de_kotlin() {
        let c = capacidad_de_estado(&json!({"lector": true, "emulador": true, "encendido": false, "activo": true}), "android");
        assert_eq!((c.modo.as_str(), c.apagado_en_sistema, c.activo), ("lector_y_emulador", true, true));
        let sin = capacidad_de_estado(&json!({"lector": false, "emulador": false}), "android");
        assert!(sin.modo == "ninguno" && !sin.apagado_en_sistema, "sin chip no se dice «apagado»");
        assert_eq!(capacidad_de_estado(&json!({"lector": true, "encendido": true}), "android").modo, "lector");
    }

    #[test]
    fn solo_pasan_los_encuentros_nuevos_y_conocidos_en_orden() {
        let e = json!({"encuentros": [
            {"seq": 3, "via": "etiqueta", "bytes_b64": "QQ=="}, {"seq": 1, "via": "neurona", "bytes_b64": "Qg=="},
            {"seq": 2, "via": "leida"}, {"seq": 4, "via": "raro"}, {"via": "neurona"}]});
        let v = encuentros_nuevos(&e, 1);
        assert_eq!(v.iter().map(|x| x.seq).collect::<Vec<_>>(), vec![2, 3]);
        assert_eq!(v[0].bytes_b64, None);
        assert_eq!(v[1].bytes_b64.as_deref(), Some("QQ=="));
        assert!(encuentros_nuevos(&json!({}), 0).is_empty());
    }

    #[test]
    fn la_peticion_valida_la_orden_y_el_tamano() {
        assert!(peticion_json(1, "iniciar", Some("QQ==")).unwrap().contains("\"orden\":\"iniciar\""));
        assert!(peticion_json(1, "parar", None).is_ok());
        assert!(peticion_json(1, "formatear", None).is_err());
        assert!(peticion_json(1, "escribir", None).is_err() && peticion_json(1, "escribir", Some("")).is_err());
        assert!(peticion_json(1, "iniciar", Some(&"A".repeat(2000))).is_err());
        assert!(peticion_json(1, "iniciar", Some(&"A".repeat(1368))).is_ok(), "1 KB en base64 cabe");
    }

    #[test]
    fn peticion_leer_oferta_aparato_necesita_bytes() {
        assert!(peticion_json(1, "leer_oferta_aparato", None).is_err());
    }

    #[test]
    fn leer_oferta_aparato_analiza_registro_ndef_oob() {
        let oob = serde_json::json!({"direccion": "00:1A:2B:3C:4D:5E", "nombre": "Test Earbuds"});
        let bytes_b64 = base64::encode(serde_json::to_string(&oob).unwrap().as_bytes());
        let oferta = leer_oferta_aparato(&bytes_b64, "compartido").unwrap();
        assert_eq!(oferta.tipo, "auriculares");
        assert_eq!(oferta.nombre, "Test Earbuds");
        assert_eq!(oferta.direccion, "00:1A:2B:3C:4D:5E");
        assert_eq!(oferta.perfil_audio, "normal");
        assert_eq!(oferta.volumen_inicial, 0.7);
        assert_eq!(oferta.privacidad, "compartido");
    }

    #[test]
    fn leer_oferta_aparato_detecta_bocina_con_direccion_larga() {
        let oob = serde_json::json!({"direccion": "001A2B3C4D5E6F708192A3B4C5D6E7F8", "nombre": "Living Room Speaker"});
        let bytes_b64 = base64::encode(serde_json::to_string(&oob).unwrap().as_bytes());
        let oferta = leer_oferta_aparato(&bytes_b64, "publico").unwrap();
        assert_eq!(oferta.tipo, "bocina");
        assert_eq!(oferta.direccion, "001A2B3C4D5E6F708192A3B4C5D6E7F8");
        assert_eq!(oferta.volumen_inicial, 0.8);
        assert_eq!(oferta.privacidad, "publico");
    }

    #[test]
    fn leer_oferta_aparato_rechaza_direccion_invalida() {
        let oob = serde_json::json!({"direccion": "invalid-mac", "nombre": "Device"});
        let bytes_b64 = base64::encode(serde_json::to_string(&oob).unwrap().as_bytes());
        assert!(leer_oferta_aparato(&bytes_b64, "compartido").is_err());
    }

    #[test]
    fn leer_oferta_aparato_rechaza_json_malformed() {
        assert!(leer_oferta_aparato("no-valid-base64!!", "compartido").is_err());
        let bytes_b64 = base64::encode("not json".as_bytes());
        assert!(leer_oferta_aparato(&bytes_b64, "compartido").is_err());
    }

    #[test]
    fn leer_oferta_aparato_usa_nombre_bluetooth_si_falta() {
        let oob = serde_json::json!({"direccion": "00:1A:2B:3C:4D:5E", "nombre": ""});
        let bytes_b64 = base64::encode(serde_json::to_string(&oob).unwrap().as_bytes());
        let oferta = leer_oferta_aparato(&bytes_b64, "personal").unwrap();
        assert_eq!(oferta.nombre, "BT:3C4D5E");
    }

    #[test]
    fn detectar_tipo_aparato_clasifica_por_longitud_direccion() {
        assert_eq!(detectar_tipo_aparato("00:1A:2B:3C:4D:5E"), "auriculares");
        assert_eq!(detectar_tipo_aparato("001A2B3C4D5E6F708192A3B4C5D6E7F8"), "bocina");
    }

    #[test]
    fn capacidades_por_tipo_devuelve_estado_correcto() {
        let auriculares = capacidades_por_tipo("auriculares");
        assert!(auriculares.bluetooth_le);
        assert!(!auriculares.bluetooth_edr);
        assert_eq!(auriculares.altavoces, 1);

        let bocina = capacidades_por_tipo("bocina");
        assert!(bocina.bluetooth_edr);
        assert_eq!(bocina.altavoces, 2);
        assert_eq!(bocina.bateria, Some(80));

        let wearable = capacidades_por_tipo("wearable");
        assert!(wearable.pantalla.unwrap() == true);
        assert_eq!(wearable.volumen_inicial, 0.6);
    }
}
