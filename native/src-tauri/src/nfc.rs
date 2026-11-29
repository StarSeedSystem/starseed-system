// ═══════════════════════════════════════════════════════════════════════════
// nfc — comandos del NFC de las neuronas (NFC1126B). Contrato: architecture/nfc-neuronas.md §2.
// ---------------------------------------------------------------------------
//   · `nfc_capacidad`        → qué puede este aparato: lector, emulador (HCE), las dos o ninguna. No enciende nada.
//   · `nfc_iniciar`          → empieza a turnarse lector/tarjeta con la tarjeta de neurona que da la web (base64, ≤ 1 KB,
//                              ya firmada: aquí no se firma ni se guarda nada). Cada encuentro sale como evento
//                              `nfc://encuentro` { seq, via, bytes_b64 }: la FIRMA y los 30 s de vida los comprueba la web
//                              con `src/lib/nfc/tarjeta.ts` antes de enseñar nada.
//   · `nfc_parar`            → apaga los dos papeles y olvida la tarjeta.
//   · `nfc_escribir_etiqueta`→ escribe la tarjeta en la PRÓXIMA etiqueta NDEF que se acerque (la persona acaba de pedirlo).
// Android: Kotlin en NfcStarSeed.kt/HceStarSeed.kt, por archivos como la ubicación. Escritorio e iOS: responden
// `ninguno` / `false` sin fallar (el lector USB es NFC1126G; iOS, NFC1126G también).
// NFC1126J (§10): análisis del NDEF de emparejamiento Bluetooth (OOB `application/vnd.bluetooth.ep.oob`
// y `.le.oob`) de las etiquetas que traen audífonos, bocinas y wearables: dirección, nombre y variante;
// el emparejar/conectar con preferencias por aparato lo decide la web (`src/lib/nfc/aparatos-personales.ts`).
// ═══════════════════════════════════════════════════════════════════════════

use crate::nfc_logica::{self as logica, Modo};
use serde::Serialize;
use tauri::AppHandle;

pub const EVENTO_ENCUENTRO: &str = "nfc://encuentro";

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
    if !["iniciar", "parar", "escribir"].contains(&orden) {
        return Err(format!("orden NFC desconocida: {orden}"));
    }
    if tarjeta_b64.map(|t| t.len() > logica::MAX_TARJETA * 4 / 3 + 4).unwrap_or(false) {
        return Err("la tarjeta de neurona pasa de 1 KB".into());
    }
    if orden == "escribir" && tarjeta_b64.map(str::is_empty).unwrap_or(true) {
        return Err("escribir pide la tarjeta".into());
    }
    Ok(serde_json::json!({ "id": id, "orden": orden, "tarjeta_b64": tarjeta_b64.unwrap_or("") }).to_string())
}

// ──────────────── NFC1126J: etiqueta OOB de emparejamiento Bluetooth (§10) ────────────────

/// Registro NDEF MIME de emparejamiento Bluetooth según la especificación de traspaso del NFC Forum.
pub const TIPO_OOB_EP: &str = "application/vnd.bluetooth.ep.oob";
pub const TIPO_OOB_LE: &str = "application/vnd.bluetooth.le.oob";

/// Lo que una etiqueta de emparejamiento dice del aparato. `ep` = clásico/BR-EDR, `le` = BLE.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RegistroOob {
    /// «ep» o «le».
    pub variante: &'static str,
    /// Dirección del aparato en orden de exposición (AA:BB:CC:DD:EE:FF).
    pub direccion: String,
    /// Nombre amable, si la etiqueta lo trae.
    pub nombre: Option<String>,
    /// Tamaño del cuerpo OOB según su propia longitud (incluye los 2 bytes de longitud).
    pub bytes: usize,
}

fn dos_le(p: &[u8]) -> usize {
    (p[0] as usize) | ((p[1] as usize) << 8)
}

/// Dirección de 6 bytes a la forma AA:BB:CC:DD:EE:FF: en el aire va octeto menos significativo
/// primero, igual que la escribe la especificación Bluetooth, así que se invierte para mostrar.
fn direccion_de(b: &[u8]) -> String {
    b.iter().rev().map(|x| format!("{x:02X}")).collect::<Vec<_>>().join(":")
}

/// Nombre UTF-8 que trae la etiqueta: sin el NUL final y sin vacíos.
fn nombre_de(b: &[u8]) -> Option<String> {
    let fin = b.iter().position(|&c| c == 0).unwrap_or(b.len());
    let t = std::str::from_utf8(&b[..fin]).ok()?.trim();
    (!t.is_empty()).then(|| t.to_string())
}

/// Cuerpo OOB «ep» (clásico): longitud (2), dirección (6), clase (3) y nombre NUL-terminado opcional.
fn oob_ep(p: &[u8]) -> Result<RegistroOob, String> {
    let largo = dos_le(p);
    if largo < 11 || largo > p.len() {
        return Err(format!("cuerpo OOB ep inválido: {largo} de {} bytes", p.len()));
    }
    let cuerpo = &p[2..largo];
    Ok(RegistroOob { variante: "ep", direccion: direccion_de(&cuerpo[..6]), nombre: cuerpo.get(9..).and_then(nombre_de), bytes: largo })
}

/// Cuerpo OOB «le» (BLE): longitud (2), rol/apariencia/indicadores y estructuras AD. Se busca de forma
/// tolerante la estructura de dirección (0x1B, longitud 8: tipo + 6 bytes + tipo de dirección) y el
/// nombre (0x08/0x09), porque el NFC Forum deja campos opcionales delante y cada aparato corta donde quiere.
/// En una estructura AD el byte de longitud incluye el propio tipo: valor = l - 1 bytes.
fn oob_le(p: &[u8]) -> Result<RegistroOob, String> {
    let largo = dos_le(p);
    if largo < 5 || largo > p.len() {
        return Err(format!("cuerpo OOB le inválido: {largo} de {} bytes", p.len()));
    }
    let cuerpo = &p[2..largo];
    let (mut direccion, mut nombre) = (None, None);
    let mut i = 0usize;
    while i + 2 <= cuerpo.len() {
        let l = cuerpo[i] as usize;
        let tipo = cuerpo[i + 1];
        let cabe = i + 1 + l <= cuerpo.len();
        let acepta = (tipo == 0x1B && l == 8 && cabe)
            || ((tipo == 0x08 || tipo == 0x09) && l >= 2 && cabe);
        if acepta {
            let valor = &cuerpo[i + 2..i + 1 + l];
            if tipo == 0x1B {
                if direccion.is_none() {
                    direccion = Some(direccion_de(&valor[..6]));
                }
            } else {
                nombre = nombre_de(valor).or(nombre);
            }
            i += 1 + l;
        } else {
            i += 1;
        }
    }
    let direccion = direccion.ok_or("la etiqueta le.oob no trae dirección de aparato")?;
    Ok(RegistroOob { variante: "le", direccion, nombre, bytes: largo })
}

/// Registros de un mensaje NDEF: (tnf, tipo, cuerpo). `Err` si el mensaje está mal formado.
fn registros_ndef(msg: &[u8]) -> Result<Vec<(u8, Vec<u8>, Vec<u8>)>, String> {
    let mut r: Vec<(u8, Vec<u8>, Vec<u8>)> = Vec::new();
    let mut i = 0usize;
    while i < msg.len() {
        let cabecera = *msg.get(i).ok_or("NDEF incompleto")?;
        let (sr, tnf) = (cabecera & 0x10 != 0, cabecera & 0x07);
        let len_tipo = *msg.get(i + 1).ok_or("NDEF incompleto")? as usize;
        let mut pos = i + 2;
        let len_cuerpo = if sr {
            let v = *msg.get(pos).ok_or("NDEF incompleto")? as usize;
            pos += 1;
            v
        } else {
            let v = msg.get(pos..pos + 4).ok_or("NDEF incompleto")?.iter().fold(0usize, |a, &b| (a << 8) | b as usize);
            pos += 4;
            v
        };
        let len_id = if cabecera & 0x08 != 0 { let v = *msg.get(pos).ok_or("NDEF incompleto")? as usize; pos += 1; v } else { 0 };
        let fin = pos + len_tipo + len_id + len_cuerpo;
        if fin > msg.len() {
            return Err("longitudes NDEF que no cuadran".into());
        }
        r.push((tnf, msg[pos..pos + len_tipo].to_vec(), msg[pos + len_tipo + len_id..fin].to_vec()));
        i = fin;
        if cabecera & 0x40 != 0 {
            break;
        }
    }
    if r.is_empty() {
        return Err("mensaje NDEF vacío".into());
    }
    Ok(r)
}

/// Analiza los bytes de una etiqueta NDEF y devuelve el registro de emparejamiento Bluetooth
/// (OOB) que traiga: el primer registro MIME `application/vnd.bluetooth.ep.oob` o `.le.oob`.
/// Lo que no sea una etiqueta de emparejamiento devuelve `Err` y no se empareja nada.
pub fn analizar_ndef_oob(msg: &[u8]) -> Result<RegistroOob, String> {
    for (tnf, tipo, cuerpo) in registros_ndef(msg)? {
        if tnf != 0x02 {
            continue;
        }
        match std::str::from_utf8(&tipo) {
            Ok(t) if t == TIPO_OOB_EP => return oob_ep(&cuerpo),
            Ok(t) if t == TIPO_OOB_LE => return oob_le(&cuerpo),
            _ => continue,
        }
    }
    Err("la etiqueta no trae registro de emparejamiento Bluetooth (OOB)".into())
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

    // ─────────── NFC1126J: análisis NDEF del emparejamiento OOB Bluetooth ───────────

    /// Un registro NDEF MIME corto (MB+ME+SR, tnf 0x02) con el tipo y cuerpo que le pasen.
    fn registro_mime(tipo: &str, cuerpo: &[u8]) -> Vec<u8> {
        let mut v = vec![0xD2, tipo.len() as u8, cuerpo.len() as u8];
        v.extend_from_slice(tipo.as_bytes());
        v.extend_from_slice(cuerpo);
        v
    }

    /// Cuerpo OOB «ep»: longitud (2 LE), dirección LSB-primero, clase (3) y nombre NUL-terminado.
    fn cuerpo_ep(direccion: [u8; 6], nombre: &str) -> Vec<u8> {
        let mut v = vec![0u8; 0];
        let largo = 2 + 6 + 3 + nombre.len() + 1;
        v.extend_from_slice(&(largo as u16).to_le_bytes());
        v.extend_from_slice(&direccion);
        v.extend_from_slice(&[0x40, 0x04, 0x2C]);
        v.extend_from_slice(nombre.as_bytes());
        v.push(0);
        v
    }

    #[test]
    fn la_etiqueta_ep_trae_direccion_y_nombre_en_orden_de_exposicion() {
        let msg = registro_mime(TIPO_OOB_EP, &cuerpo_ep([0x06, 0x05, 0x04, 0x03, 0x02, 0x01], "Auriculares Casa"));
        let r = analizar_ndef_oob(&msg).expect("la etiqueta ep se analiza");
        assert_eq!(r.variante, "ep");
        assert_eq!(r.direccion, "01:02:03:04:05:06", "en el aire va el octeto menos significativo primero");
        assert_eq!(r.nombre.as_deref(), Some("Auriculares Casa"));
        assert!(r.bytes >= 11);
    }

    #[test]
    fn la_etiqueta_le_trae_direccion_y_nombre_de_las_estructuras_ad() {
        // rol (1), apariencia (2) e indicadores (1), y luego las estructuras AD:
        // banderas, dirección pública (0x1B: 6 bytes + tipo) y nombre completo (0x09).
        let mut resto: Vec<u8> = vec![0x00, 0x40, 0x03, 0x06, 0x02, 0x01, 0x06, 0x08, 0x1B];
        resto.extend_from_slice(&[0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF, 0x00]);
        let mut nombre_ad: Vec<u8> = vec![0x09];
        nombre_ad.extend_from_slice(b"Bocina de Sala");
        let mut ad_nombre = vec![nombre_ad.len() as u8];
        ad_nombre.extend_from_slice(&nombre_ad);
        resto.extend_from_slice(&ad_nombre);
        let mut cuerpo: Vec<u8> = ((resto.len() + 2) as u16).to_le_bytes().to_vec();
        cuerpo.extend_from_slice(&resto);
        let msg = registro_mime(TIPO_OOB_LE, &cuerpo);
        let r = analizar_ndef_oob(&msg).expect("la etiqueta le se analiza");
        assert_eq!(r.variante, "le");
        assert_eq!(r.direccion, "FF:EE:DD:CC:BB:AA");
        assert_eq!(r.nombre.as_deref(), Some("Bocina de Sala"));
        assert_eq!(r.bytes, cuerpo.len());
    }

    #[test]
    fn el_oob_entra_aunque_venga_detras_de_otro_registro() {
        let mut msg = registro_mime("application/vnd.starseed.neurona", b"{\"v\":1}");
        msg.extend_from_slice(&registro_mime(TIPO_OOB_EP, &cuerpo_ep([0x01, 0x02, 0x03, 0x04, 0x05, 0x06], "")));
        let r = analizar_ndef_oob(&msg).expect("encuentra el OOB en el segundo registro");
        assert_eq!(r.direccion, "06:05:04:03:02:01");
        assert_eq!(r.nombre, None, "sin nombre no se inventa");
    }

    #[test]
    fn lo_que_no_es_emparejamiento_no_se_empareja() {
        let tarjeta = registro_mime("application/vnd.starseed.neurona", b"{\"version\":1}");
        assert_eq!(analizar_ndef_oob(&tarjeta).unwrap_err(), "la etiqueta no trae registro de emparejamiento Bluetooth (OOB)");
        assert!(analizar_ndef_oob(&[]).is_err());
        assert!(analizar_ndef_oob(&[0xD2, 0x02, 0x01, b'a', b'b', b'c']).is_err(), "longitudes que no cuadran");
    }

    #[test]
    fn los_cuerpos_oob_malformados_se_rechazan() {
        let corto = registro_mime(TIPO_OOB_EP, &[0x08, 0x00, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF]);
        assert!(analizar_ndef_oob(&corto).is_err(), "ep sin clase de aparato");
        let largo_miente = registro_mime(TIPO_OOB_EP, &[0xFF, 0xFF, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF, 0x40, 0x04, 0x2C]);
        assert!(analizar_ndef_oob(&largo_miente).is_err(), "la longitud propia pasa del cuerpo");
        let le_sin_direccion = registro_mime(TIPO_OOB_LE, &[0x06, 0x00, 0x00, 0x40, 0x03, 0x02, 0x01, 0x06]);
        assert_eq!(analizar_ndef_oob(&le_sin_direccion).unwrap_err(), "la etiqueta le.oob no trae dirección de aparato");
    }
}
