# Incidente: Pánico en función que no puede hacer unwind (tokio-rt-worker)

**Fecha**: 2026-12-17  
**Estado**: causa comprobada y arreglada el 2026-12-23 (CIE1223A); llega con la próxima versión de la app  
**Versiones afectadas**: 0.6.1-prueba.87 (informes starseed-native-*.ips del 12, 13, 14, 15 y 17-12)

---

## Causa comprobada (2026-12-23, CIE1223A) · manda sobre el diagnóstico de abajo

No era un pánico nuestro ni el delegado de Bluetooth. Es una **excepción de WebKit que wry ya captura**:

1. La página se recarga (`web-vigia recarga motivo=sin-latido`, o al cambiar de capa) mientras la app le está sirviendo un
   archivo por el protocolo propio.
2. wry llama a `didReceiveResponse` / `didReceiveData` / `didFinish` sobre una petición que WebKit ya paró, y WebKit lanza una
   excepción de Objective-C. wry la espera: la llamada va dentro de `objc2::exception::catch`
   (`wry/src/wkwebview/class/url_scheme_handler.rs`) y vuelve a comprobar la petición justo antes, pero entre la comprobación y la
   llamada queda un instante.
3. Nuestro perfil de distribución usaba `panic = "abort"`. Con ese perfil Rust no deja pasar ninguna excepción por una función
   `extern "C-unwind"`: aborta con «panic in a function that cannot unwind» antes de que la captura la vea.

**Pruebas.** El código de la 0.6.1-prueba.91 en las direcciones de los informes es esa captura (marco `didReceiveData:`), y los seis
informes del 21 y 22-12 (versiones .89, .90 y .91) pasan por los mismos marcos. Un programa mínimo en la Mac con la misma versión de
`objc2` y una excepción de Apple dentro de `catch`: con `"abort"` sale con SIGABRT y el mismo mensaje; con `"unwind"` la captura y sigue.

**Arreglo.** `panic = "unwind"` en `[profile.release]` de `native/src-tauri/Cargo.toml`, con una prueba en `registro_panico.rs` que lee
el perfil (`cargo test` siempre usa "unwind" y no lo vería). Además, los `catch_unwind` de los puentes de Android (`ble_android.rs`)
no servían de nada con "abort" y ahora sí. En `enlaces.log` la línea pasa a llamarse `app panico-anterior`: un pánico ya no significa
siempre que la app se cerró.

**Sigue siendo cierto** que un pánico nuestro dentro de un callback de Apple (`extern "C"` sin `-unwind`) cierra la app: envolverlos en
`catch_unwind` es una defensa razonable, pero no era esto.

---

## Primer diagnóstico (17-12), descartado como causa

## Síntoma

La app de escritorio se cierra sola con **SIGABRT**. El registro del sistema dice:

```
panic in a function that cannot unwind
thread=tokio-rt-worker
location=library/core/src/panicking.rs:225
```

Ocurre **8 s después de** `web-vigia recarga motivo=sin-latido`.

---

## Causa raíz

Un **pánico de Rust cruza una frontera FFI** (extern "C", callback Objective-C, callback Carbon, bloque Network.framework). En el perfil de distribución `panic = "abort"` y sin símbolos, el pánico no puede hacer unwind a través de los frames C/ObjC y el proceso aborta.

El gancho global `registro_panico::instalar()` **sí se llama**, pero el pánico ocurre en un contexto donde `unwind` está prohibido → el gancho escribe la línea y luego el runtime aborta igual.

---

## Candidatos (bordes FFI sin `catch_unwind`)

| Archivo | Función / Callback | Tipo | Por qué es candidato |
|---------|-------------------|------|---------------------|
| `ble_macos.rs` | `Delegado` (CBCentralManagerDelegate, CBPeripheralDelegate, CBPeripheralManagerDelegate) | Objective-C | CoreBluetooth llama a estos métodos en su cola de despacho (`app.starseed.ble`). Cualquier `unwrap`, `expect`, índice fuera de rango o aserción en el delegado pánicoa en contexto ObjC. |
| `control_neuronas_macos.rs` | `al_atajo` (línea 532) | Carbon (`EventHandlerProcPtr`) | Carbon Event Manager llama a este callback desde el hilo principal. Un `unwrap` en `cn::APP.get()` o `cn::parar` pánicoa aquí. |
| `control_neuronas_macos.rs` | `al_punto`, `al_terminar`, `al_quitar`, `al_reanudar` (líneas 244-255) | Objective-C (`NSObject` method) | AppKit llama a estos selectores al pulsar botones del panel. `hacer()` usa `cn::APP.get()` y `std::thread::spawn` sin `catch_unwind`. |
| `awdl_macos.rs` | `RcBlock` callbacks (líneas 297, 323, 382, 446, 510, 515, 535) | Network.framework (block2) | Network.framework invoca estos bloques desde sus colas internas. Operaciones con `Mutex`, `Arc`, `malla_local::entregar_externo` pueden pánicoar. |
| `vigia_web.rs` (Linux) | `connect_web_process_terminated` closure (línea 132) | WebKitGTK signal | Solo Linux; el pánico es en macOS. |
| `ubicacion_macos.rs`, `permisos_sistema.rs`, `puerta_proxy.rs` | Varios `extern "C"` / `define_class` | Objective-C / C | Menos probables: no se disparan tras `web-vigia recarga`. |

**El más probable**: **delegado CoreBluetooth en `ble_macos.rs`**. El tic de BLE (cada 250 ms) y la recarga web pueden coincidir en operaciones sobre `CBPeripheralManager` / `CBCentralManager` que disparan callbacks del delegado mientras el hilo tokio procesa comandos Tauri (`web_latido`, navegación).

---

## Arreglo propuesto

**Regla**: *Todo callback FFI (extern "C", método ObjC, bloque Carbon/Network, JNI) debe envolver su cuerpo en `std::panic::catch_unwind` y registrar el pánico sin propagarlo.*

### 1. `ble_macos.rs` — Delegado CoreBluetooth
```rust
// En cada método del delegado (≈ 25 métodos):
#[unsafe(method(centralManager:didDiscoverPeripheral:advertisementData:RSSI:))]
fn centralManager_didDiscoverPeripheral_advertisementData_RSSI(&self, ...) {
    let _ = std::panic::catch_unwind(|| {
        al_ver(peripheral, advertisement_data, rssi);
    });
}
```

### 2. `control_neuronas_macos.rs` — Callbacks Carbon / ObjC
```rust
// al_atajo (Carbon)
extern "C" fn al_atajo(...) -> i32 {
    let _ = std::panic::catch_unwind(|| { ... });
    0
}

// al_punto / al_terminar / al_quitar / al_reanudar (ObjC)
unsafe extern "C" fn al_punto(...) {
    let _ = std::panic::catch_unwind(|| { hacer(Accion::Punto); });
}
```

### 3. `awdl_macos.rs` — Bloques Network.framework
```rust
let bloque = RcBlock::new(move |...| {
    let _ = std::panic::catch_unwind(|| { ... });
});
```

### 4. `ble_android.rs` — Ya protegido ✅
Los JNI `Java_app_starseed_nativa_PuenteBle_*` ya usan `catch_unwind` (líneas 215, 227, 238, 247, 258). **No tocar**.

---

## Archivos a modificar (≤ 3, ≤ 120 líneas c/u)

1. `native/src-tauri/src/ble_macos.rs` — envolver ~25 métodos delegado
2. `native/src-tauri/src/control_neuronas_macos.rs` — envolver 5 callbacks (1 Carbon + 4 ObjC)
3. `native/src-tauri/src/awdl_macos.rs` — envolver 7 bloques `RcBlock::new`

---

## Verificación (sin compilar)

- Cada callback FFI tiene un `catch_unwind` visible en el diff.
- No se añaden dependencias.
- El gancho `registro_panico` seguirá recibiendo pánicos *dentro* de código Rust puro (hilos `starseed-ble`, `web-vigia`, Tauri commands), que **sí pueden hacer unwind**.
- Pruebas unitarias existentes en `ble_macos.rs`, `control_neuronas_macos.rs`, `awdl_macos.rs` (si las hay) siguen compilando y pasando.

---

## Nota

Este diagnóstico **no toca código nativo**. La implementación requiere compilación aprobada (CI macOS + `cargo tauri build`). El parche se aplicará en la siguiente ola con puerta de compilación.