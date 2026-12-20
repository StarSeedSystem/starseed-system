// ═══════════════════════════════════════════════════════════════════════════
// radio_escaneo_macos — redes Wi-Fi cercanas para el espectrograma, con CoreWLAN (RAD1217B). SOLO macOS.
// ---------------------------------------------------------------------------
// Igual que enlace_wifi_macos.rs (objc2 0.6, ya en el árbol; sin Swift ni crates nuevas):
//   `CWWiFiClient.sharedWiFiClient.interface` → `cachedScanResults` (no bloquea) y, si lo último tiene más de
//   30 s, `scanForNetworksWithName:nil error:` en un hilo propio (CoreWLAN tarda varios segundos).
// De cada `CWNetwork` se lee SOLO `rssiValue`, `noiseMeasurement` y `wlanChannel` (número, banda, ancho): ni ssid ni
// bssid (desde macOS 14 piden «Ubicación», y para el espectro no hacen falta).
// Cada selector se comprueba con `respondsToSelector:` antes de llamarlo: una excepción de Objective-C no puede
// cruzar Rust. ⚠️ Sin compilar en Linux: pide la compilación de prueba de la app (aprobación de Maggasukha).
// ═══════════════════════════════════════════════════════════════════════════

use crate::radio_escaneo::ahora_ms;
use crate::radio_escaneo_logica::{self as logica, ParteWifi, RedEscaneo};
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::{AnyClass, AnyObject, NSObject, Sel};
use objc2::{msg_send, sel};
use objc2_foundation::{NSArray, NSString};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;

/// Cada cuánto se pide un escaneo nuevo (la web lee cada 20 s).
const CADA_MS: u64 = 30_000;

static ULTIMO: Mutex<Option<(u64, ParteWifi)>> = Mutex::new(None);
static PEDIDO_EN: AtomicU64 = AtomicU64::new(0);
static ESCANEANDO: AtomicBool = AtomicBool::new(false);

fn responde(obj: &AnyObject, s: Sel) -> bool {
    unsafe { msg_send![obj, respondsToSelector: s] }
}

fn interfaz() -> Option<Retained<AnyObject>> {
    let cls = AnyClass::get(c"CWWiFiClient")?;
    let cliente: Option<Retained<AnyObject>> = unsafe { msg_send![cls, sharedWiFiClient] };
    let cliente = cliente?;
    if !responde(&cliente, sel!(interface)) {
        return None;
    }
    unsafe { msg_send![&*cliente, interface] }
}

/// Una `CWNetwork` → red del escaneo (None si no tiene canal).
fn red(n: &AnyObject) -> Option<RedEscaneo> {
    if !responde(n, sel!(wlanChannel)) {
        return None;
    }
    let canal: Option<Retained<AnyObject>> = unsafe { msg_send![n, wlanChannel] };
    let canal = canal?;
    let numero: isize = if responde(&canal, sel!(channelNumber)) { unsafe { msg_send![&*canal, channelNumber] } } else { 0 };
    let banda: isize = if responde(&canal, sel!(channelBand)) { unsafe { msg_send![&*canal, channelBand] } } else { 0 };
    let ancho: isize = if responde(&canal, sel!(channelWidth)) { unsafe { msg_send![&*canal, channelWidth] } } else { 0 };
    let rssi: isize = if responde(n, sel!(rssiValue)) { unsafe { msg_send![n, rssiValue] } } else { 0 };
    let ruido: isize = if responde(n, sel!(noiseMeasurement)) { unsafe { msg_send![n, noiseMeasurement] } } else { 0 };
    if numero <= 0 {
        return None;
    }
    Some(RedEscaneo {
        canal: Some(numero as u32),
        banda: logica::banda_texto(banda as i64).map(String::from),
        frecuencia_mhz: None,
        ancho_mhz: logica::ancho_de_corewlan(ancho as i64),
        rssi_dbm: logica::dbm_valido(rssi as i64),
        ruido_dbm: logica::dbm_valido(ruido as i64),
    })
}

/// Las redes de un `NSSet<CWNetwork>`.
fn redes_de(conjunto: &AnyObject) -> Vec<RedEscaneo> {
    if !responde(conjunto, sel!(allObjects)) {
        return vec![];
    }
    let lista: Option<Retained<NSArray<AnyObject>>> = unsafe { msg_send![conjunto, allObjects] };
    let mut v: Vec<RedEscaneo> = lista.map(|l| l.to_vec()).unwrap_or_default().iter().filter_map(|n| red(n)).collect();
    v.truncate(logica::TOPE);
    v
}

fn guardar(parte: ParteWifi) {
    if let Ok(mut g) = ULTIMO.lock() {
        *g = Some((ahora_ms(), parte));
    }
}

/// Escaneo nuevo en un hilo propio (CoreWLAN bloquea varios segundos). Uno a la vez.
/// REV1220-4: `ESCANEANDO` vuelve a false con una guarda (`Drop`), también si el hilo entra en pánico o no se crea.
fn pedir_escaneo() {
    if ESCANEANDO.swap(true, Ordering::SeqCst) {
        return;
    }
    PEDIDO_EN.store(ahora_ms(), Ordering::SeqCst);
    let hilo = std::thread::Builder::new().name("radio-escaneo-wifi".into()).spawn(|| {
        let _guarda = logica::GuardaBandera(&ESCANEANDO);
        autoreleasepool(|_| {
            let parte = match interfaz() {
                None => ParteWifi::sin("no-disponible", "Este Mac no tiene Wi-Fi (o CoreWLAN no está)."),
                Some(i) if !(responde(&i, sel!(powerOn)) && unsafe { msg_send![&*i, powerOn] }) => ParteWifi::sin("apagado", "El Wi-Fi está apagado."),
                Some(i) if !responde(&i, sel!(scanForNetworksWithName:error:)) => ParteWifi::sin("no-disponible", "Este macOS no deja buscar redes con CoreWLAN."),
                Some(i) => {
                    let nada: Option<&NSString> = None;
                    let r: Result<Retained<AnyObject>, Retained<NSObject>> = unsafe { msg_send![&*i, scanForNetworksWithName: nada, error: _] };
                    match r {
                        Ok(c) => ParteWifi { estado: "ok".into(), motivo: "CoreWLAN (escaneo de la app)".into(), redes: redes_de(&c) },
                        Err(_) => ParteWifi::sin("no-disponible", "CoreWLAN no pudo escanear ahora (se reintenta en 30 s)."),
                    }
                }
            };
            guardar(parte);
        });
    });
    if hilo.is_err() {
        ESCANEANDO.store(false, Ordering::SeqCst);
    }
}

/// Lo último (hora del escaneo y redes). Nunca espera: si es viejo o no hay, pide uno nuevo y devuelve lo que haya
/// (o, la primera vez, `cachedScanResults` del sistema, que no bloquea).
/// REV1220-4: con `permitir_activo = false` (llamada en curso o espectrograma oculto) nunca lanza un escaneo activo.
pub fn wifi(permitir_activo: bool) -> (u64, ParteWifi) {
    let ahora = ahora_ms();
    if permitir_activo && ahora.saturating_sub(PEDIDO_EN.load(Ordering::SeqCst)) > CADA_MS {
        pedir_escaneo();
    }
    if let Some((t, p)) = ULTIMO.lock().ok().and_then(|g| g.clone()) {
        return (t, p);
    }
    autoreleasepool(|_| {
        let Some(i) = interfaz() else { return (0, ParteWifi::sin("no-disponible", "Este Mac no tiene Wi-Fi (o CoreWLAN no está).")) };
        if !responde(&i, sel!(cachedScanResults)) {
            return (0, ParteWifi::sin("no-disponible", "Escaneando por primera vez…"));
        }
        let c: Option<Retained<AnyObject>> = unsafe { msg_send![&*i, cachedScanResults] };
        match c {
            Some(c) => (ahora, ParteWifi { estado: "ok".into(), motivo: "CoreWLAN (últimas redes vistas por el sistema)".into(), redes: redes_de(&c) }),
            None => (0, ParteWifi::sin("no-disponible", "Escaneando por primera vez…")),
        }
    })
}
