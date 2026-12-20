// ═══════════════════════════════════════════════════════════════════════════
// radio_escaneo — la orden `radio_escaneo` para el espectrograma del Router (RAD1217B).
// ---------------------------------------------------------------------------
// Contrato del lado web: src/lib/network/radios/escaneo-nativo.ts (`leerEscaneoNativo`) y
// src/components/network/use-lecturas-espectro.ts, que la llama cada 20 s solo dentro de la app.
// Nunca bloquea: devuelve lo último que se midió y, si hace falta, pide un escaneo nuevo en un hilo propio.
//   · macOS: Wi-Fi por CoreWLAN (radio_escaneo_macos.rs) y BLE por los anuncios que ya oye la central de
//     CoreBluetooth (ble_macos.rs → `anotar_ble`, TODOS los anuncios, no solo los de StarSeed).
//   · Android: lo deja EscaneoRadioStarSeed.kt en `radio_escaneo.json` de la carpeta compartida (pendiente de
//     cablear en build.rs y en ServicioAntenas: ver la nota de ese archivo).
//   · Windows y Linux: «no-disponible» con su motivo (ninguna lectura inventada).
// ⚠️ NECESITA UNA COMPILACIÓN DE PRUEBA DE LAS APPS que solo aprueba Maggasukha (capa nativa). Escrito y comprobado
// lo puro con `cargo test`; lo de macOS no se compila en Linux.
// ═══════════════════════════════════════════════════════════════════════════

#[allow(unused_imports)] // ParteBle no se usa en Android
use crate::radio_escaneo_logica::{self as logica, Escaneo, ParteBle, ParteWifi};
#[cfg(target_os = "macos")]
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub fn ahora_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[cfg(target_os = "macos")]
static REGISTRO_BLE: Mutex<Option<logica::RegistroBle>> = Mutex::new(None);

/// Lo llama la central de CoreBluetooth por CADA anuncio oído (StarSeed o no). Solo guarda un resumen del id.
#[cfg(target_os = "macos")]
pub fn anotar_ble(id: &str, rssi: i32) {
    if let Ok(mut g) = REGISTRO_BLE.lock() {
        g.get_or_insert_with(Default::default).anotar(logica::resumen(id), rssi, ahora_ms());
    }
}

#[cfg(target_os = "macos")]
fn escaneo_actual(permitir_activo: bool) -> Escaneo {
    let ahora = ahora_ms();
    let (medido, wifi) = crate::radio_escaneo_macos::wifi(permitir_activo);
    let ble_vivo = crate::ble::ble_estado();
    let ble = if ble_vivo.radio != "encendida" {
        ParteBle::sin(if ble_vivo.radio == "sin-permiso" { "sin-permiso" } else { "apagado" }, &format!("Bluetooth: {}", ble_vivo.motivo))
    } else {
        let d = REGISTRO_BLE.lock().ok().and_then(|g| g.as_ref().map(|r| r.foto(ahora))).unwrap_or_default();
        ParteBle { estado: "ok".into(), motivo: "anuncios BLE oídos por CoreBluetooth (sin canal: el sistema no lo da)".into(), dispositivos: d }
    };
    // Sin escaneo de Wi-Fi todavía, la hora es la de ahora para que el BLE sirva (la web mide la edad de cada anuncio aparte)
    Escaneo { v: logica::VERSION, medido_ms: if medido > 0 { medido } else { ahora }, plataforma: logica::plataforma().into(), wifi: Some(wifi), ble: Some(ble) }
}

#[cfg(target_os = "android")]
fn escaneo_actual(_permitir_activo: bool) -> Escaneo {
    let leido = crate::android::dir_datos()
        .and_then(|d| std::fs::read_to_string(d.join(logica::ARCHIVO_ANDROID)).ok())
        .and_then(|t| logica::leer_android(&t));
    leido.unwrap_or_else(|| Escaneo {
        v: logica::VERSION,
        medido_ms: 0,
        plataforma: "android".into(),
        wifi: Some(ParteWifi::sin("no-disponible", "Este APK aún no trae el escaneo de Wi-Fi para el espectro (RAD1217B).")),
        ble: None,
    })
}

#[cfg(not(any(target_os = "macos", target_os = "android")))]
fn escaneo_actual(_permitir_activo: bool) -> Escaneo {
    Escaneo {
        v: logica::VERSION,
        medido_ms: 0,
        plataforma: logica::plataforma().into(),
        wifi: Some(ParteWifi::sin("no-disponible", "En este sistema la app aún no escanea el Wi-Fi para el espectro.")),
        ble: Some(ParteBle::sin("no-disponible", "En este sistema la app aún no da los anuncios BLE para el espectro.")),
    }
}

/// Último escaneo de Wi-Fi y BLE de este aparato (no bloquea; RAD1217B).
/// REV1220-4: `activo: false` (la web lo manda con una llamada en curso o el espectrograma oculto) → no se lanza un
/// escaneo activo de Wi-Fi, que puede meter jitter en una llamada por Wi-Fi; se devuelve lo último. Sin `activo` (web
/// anterior) se comporta como antes.
#[tauri::command]
pub fn radio_escaneo(activo: Option<bool>) -> Escaneo {
    escaneo_actual(logica::escaneo_activo_permitido(activo))
}

#[cfg(test)]
mod pruebas {
    #[test]
    fn la_orden_responde_sin_inventar() {
        let e = super::radio_escaneo(None);
        assert_eq!(super::radio_escaneo(Some(false)).v, 1);
        assert_eq!(e.v, 1);
        let j = serde_json::to_value(&e).unwrap();
        assert!(j["wifi"]["estado"].is_string());
        // Sin radio (Linux de pruebas) no se promete nada
        if cfg!(not(any(target_os = "macos", target_os = "android"))) {
            assert_eq!(j["wifi"]["estado"], "no-disponible");
            assert_eq!(j["medido_ms"], 0);
        }
    }
}
