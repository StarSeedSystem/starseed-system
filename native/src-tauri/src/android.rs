// ═══════════════════════════════════════════════════════════════════════════
// android — el lado Rust del servicio de antenas de Android (2026-10-10).
// Contrato: architecture/apps-nativas-segundo-plano.md §2.3.
// ---------------------------------------------------------------------------
// Kotlin (native/src-tauri/android/*.kt, inyectado por build.rs) y Rust se hablan
// con archivos JSON pequeños en `filesDir/starseed`:
//   · Kotlin → Rust: llama `PuenteNativo.iniciarGuardian(dir)` (JNI, abajo) al
//     arrancar el proceso; escribe `servicio.json` (vivo, motivo, permisos).
//   · Rust → Kotlin: `estado-antenas.json` (resumen para la notificación),
//     `segundo-plano.json` (preferencia), `peticion.json` (p. ej. batería) y
//     `compartir.json` (si comparte internet y si alguien lo usa; INT1222-R).
// Sin crates nuevos: el JNI se hace con la tabla de funciones de JNIEnv (índices
// fijos de jni.h: GetStringUTFChars = 169, ReleaseStringUTFChars = 170).
// Lo que no es JNI es puro y se prueba en cualquier sistema.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use crate::antenas::{resumen, EstadoAntenas};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

pub const PREFERENCIA: &str = "segundo-plano.json";
pub const PETICION: &str = "peticion.json";
pub const SERVICIO: &str = "servicio.json";
pub const RESUMEN: &str = "estado-antenas.json";
pub const COMPARTIR: &str = "compartir.json";

static DIR: OnceLock<PathBuf> = OnceLock::new();

/// La carpeta que fijó Kotlin al arrancar el proceso (None si el parche no se aplicó).
pub fn dir_datos() -> Option<PathBuf> {
    DIR.get().cloned()
}

/// Preferencia compartida con Kotlin (por defecto encendida: es la petición de Alex).
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct PreferenciaAndroid {
    pub activo: bool,
    pub arranque: bool,
    /// (ENC1222A) Abrir StarSeed OS a la vista al encender el aparato. De fábrica sí: es un nodo.
    #[serde(default = "crate::encendido::abrir_de_fabrica")]
    pub abrir: bool,
}

impl Default for PreferenciaAndroid {
    fn default() -> Self {
        PreferenciaAndroid { activo: true, arranque: true, abrir: true }
    }
}

/// Lo que escribe el servicio Kotlin (`servicio.json`).
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct ServicioAndroid {
    #[serde(default)]
    pub vivo: bool,
    #[serde(default)]
    pub motivo: String,
    #[serde(default)]
    pub desde_ms: u64,
    #[serde(default)]
    pub sdk: u32,
    #[serde(default)]
    pub bateria_exenta: bool,
    #[serde(default)]
    pub notificaciones: bool,
    // (PER1108A) Permisos del primer arranque que Kotlin mide al reescribir el estado.
    #[serde(default)]
    pub microfono: bool,
    #[serde(default)]
    pub camara: bool,
    #[serde(default)]
    pub instalar_apps: bool,
    // (PER1111S) Accesos especiales que Kotlin mide desde PER1111S. `None` = un APK anterior que no los
    // mide: la lista dice «no se puede leer» en vez de inventar un «no».
    #[serde(default)]
    pub superposicion: Option<bool>,
    #[serde(default)]
    pub no_molestar: Option<bool>,
    #[serde(default)]
    pub escribir_ajustes: Option<bool>,
    #[serde(default)]
    pub todos_archivos: Option<bool>,
    #[serde(default)]
    pub ubicacion: Option<bool>,
    /// (PRM1221C) «Notificaciones a pantalla completa» (Android 14+: `canUseFullScreenIntent`; antes siempre `true`).
    /// Lo mide el mismo Kotlin que los accesos especiales, al volver de Ajustes, sin depender del módulo de llamadas.
    #[serde(default)]
    pub pantalla_completa: Option<bool>,
    /// (INT1222-V) Un nodo recibe ahora el Wi-Fi de este aparato por Bluetooth. `false` no es «apagado»: nadie lo usa.
    #[serde(default)]
    pub comparte_bluetooth: Option<bool>,
    /// (INT1222-W) El interruptor «Anclaje de Bluetooth», lo use alguien o no. `None` = no se puede leer.
    #[serde(default)]
    pub anclaje_bluetooth: Option<bool>,
    // (PIN1224A) Lo que deja viva la malla en segundo plano. `None` = un APK anterior que no lo mide.
    #[serde(default)]
    pub datos_segundo_plano: Option<bool>,
    #[serde(default)]
    pub sin_pausa: Option<bool>,
    #[serde(default)]
    pub alarmas: Option<bool>,
}

fn escribir_atomico(dir: &Path, nombre: &str, texto: &str) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = dir.join(format!("{nombre}.tmp"));
    std::fs::write(&tmp, texto).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join(nombre)).map_err(|e| e.to_string())
}

pub fn leer_preferencia(dir: &Path) -> PreferenciaAndroid {
    std::fs::read_to_string(dir.join(PREFERENCIA))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

pub fn guardar_preferencia(dir: &Path, p: PreferenciaAndroid) -> Result<(), String> {
    escribir_atomico(dir, PREFERENCIA, &serde_json::to_string(&p).map_err(|e| e.to_string())?)
}

/// None si el servicio nunca escribió (parche no aplicado o app recién instalada).
pub fn leer_servicio(dir: &Path) -> Option<ServicioAndroid> {
    std::fs::read_to_string(dir.join(SERVICIO)).ok().and_then(|t| serde_json::from_str(&t).ok())
}

/// Pide a Kotlin una acción que necesita una pantalla del sistema: «bateria» o «ajustes» (la ficha
/// de la app, para el micrófono y la cámara; MIC1108A).
pub fn pedir(dir: &Path, accion: &str, ahora_ms: u64) -> Result<(), String> {
    let j = serde_json::json!({ "accion": accion, "t": ahora_ms });
    escribir_atomico(dir, PETICION, &j.to_string())
}

/// (INT1222-R) Lo que la página dice de su internet compartido: con esto Kotlin decide si no deja dormir la CPU.
pub fn decir_compartir(dir: &Path, activo: bool, usando: bool, ahora_ms: u64) -> Result<(), String> {
    let j = serde_json::json!({ "activo": activo, "usando": usando, "t": ahora_ms });
    escribir_atomico(dir, COMPARTIR, &j.to_string())
}

/// JSON del resumen para la notificación (puro).
pub fn json_resumen(estado: &EstadoAntenas) -> String {
    let vivas: Vec<&str> = estado.antenas.iter().filter(|a| a.estado == "viva").map(|a| a.id.as_str()).collect();
    serde_json::json!({ "texto": resumen(estado), "vivas": vivas, "medido_ms": estado.medido_ms }).to_string()
}

static ULTIMO: Mutex<String> = Mutex::new(String::new());

/// Escribe el resumen solo si cambió el texto (la notificación no parpadea cada 15 s).
pub fn escribir_resumen(dir: &Path, estado: &EstadoAntenas) {
    let texto = resumen(estado);
    if let Ok(mut u) = ULTIMO.lock() {
        if *u == texto {
            return;
        }
        *u = texto;
    }
    let _ = escribir_atomico(dir, RESUMEN, &json_resumen(estado));
}

/// Arranca el guardián en `dir` (una sola vez por proceso) y engancha el resumen.
pub fn iniciar_en(dir: PathBuf) -> bool {
    if DIR.set(dir.clone()).is_err() {
        return true; // ya arrancado (Kotlin lo llama desde el proveedor, el servicio y el arranque)
    }
    let g = crate::antenas::Guardian::iniciar(dir.clone());
    let d = dir;
    g.al_cambiar(std::sync::Arc::new(move |e: &EstadoAntenas| escribir_resumen(&d, e)));
    true
}

/// `#[no_mangle]` exporta el símbolo de la librería aunque el módulo sea privado (referencia de
/// Rust); se deja `pub` igualmente para que nadie dude de que Kotlin lo encuentra.
#[cfg(target_os = "android")]
pub mod jni {
    use std::ffi::{c_char, c_void, CStr};

    type Env = *mut *const *const c_void;
    type GetUtf = unsafe extern "system" fn(Env, *mut c_void, *mut u8) -> *const c_char;
    type RelUtf = unsafe extern "system" fn(Env, *mut c_void, *const c_char);

    /// jstring → String con GetStringUTFChars/ReleaseStringUTFChars (jni.h, índices 169/170).
    unsafe fn texto(env: Env, s: *mut c_void) -> Option<String> {
        if env.is_null() || s.is_null() || (*env).is_null() {
            return None;
        }
        let tabla: *const *const c_void = *env;
        let get: GetUtf = std::mem::transmute(*tabla.add(169));
        let rel: RelUtf = std::mem::transmute(*tabla.add(170));
        let p = get(env, s, std::ptr::null_mut());
        if p.is_null() {
            return None;
        }
        let r = CStr::from_ptr(p).to_string_lossy().into_owned();
        rel(env, s, p);
        Some(r)
    }

    /// `PuenteNativo.iniciarGuardian(dirDatos: String): Boolean` (Kotlin, @JvmStatic).
    #[no_mangle]
    pub extern "system" fn Java_app_starseed_nativa_PuenteNativo_iniciarGuardian(env: Env, _clase: *mut c_void, dir: *mut c_void) -> u8 {
        let Some(ruta) = (unsafe { texto(env, dir) }) else { return 0 };
        if ruta.is_empty() {
            return 0;
        }
        super::iniciar_en(std::path::PathBuf::from(ruta)) as u8
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn preferencia_por_defecto_encendida_e_ida_y_vuelta() {
        let dir = std::env::temp_dir().join(format!("ss-android-pref-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(leer_preferencia(&dir), PreferenciaAndroid { activo: true, arranque: true, abrir: true });
        guardar_preferencia(&dir, PreferenciaAndroid { activo: false, arranque: true, abrir: false }).unwrap();
        assert!(!leer_preferencia(&dir).activo && !leer_preferencia(&dir).abrir);
        assert!(leer_servicio(&dir).is_none(), "sin servicio.json no se inventa un estado");
        std::fs::write(dir.join(SERVICIO), r#"{"vivo":true,"motivo":"ok","bateria_exenta":false}"#).unwrap();
        let s = leer_servicio(&dir).unwrap();
        assert!(s.vivo && !s.bateria_exenta && !s.notificaciones);
        pedir(&dir, "bateria", 5).unwrap();
        assert!(std::fs::read_to_string(dir.join(PETICION)).unwrap().contains("\"bateria\""));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// INT1222-R: Kotlin lee estas claves con estos nombres, y el bloqueo de CPU va siempre con caducidad.
    #[test]
    fn compartir_internet_para_kotlin() {
        let dir = std::env::temp_dir().join(format!("starseed-compartir-{}", std::process::id()));
        decir_compartir(&dir, true, false, 1_700_000_000_000).unwrap();
        let j: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(dir.join(COMPARTIR)).unwrap()).unwrap();
        assert_eq!(j, serde_json::json!({ "activo": true, "usando": false, "t": 1_700_000_000_000u64 }));
        let _ = std::fs::remove_dir_all(&dir);
        let puente = include_str!("../android/PuenteNativo.kt");
        assert!(puente.contains(&format!("const val COMPARTIR = \"{COMPARTIR}\"")));
        let servicio = include_str!("../android/ServicioAntenas.kt");
        for clave in ["optBoolean(\"activo\")", "optBoolean(\"usando\")", "optLong(\"t\", 0L)", "acquire(VALE_MS)"] {
            assert!(servicio.contains(clave), "{clave}");
        }
        // Solo su parte: el multicast de más arriba sí se toma sin caducidad y se suelta al parar el servicio.
        let velar = &servicio[servicio.find("object CompartirDespierto").expect("CompartirDespierto")..];
        assert!(!velar.contains("acquire()"), "un bloqueo sin caducidad gastaría la batería si la página muere");
    }

    /// PSP0102C: con la app detrás la página sigue viva, y todo lo que se fuerza se devuelve al parar el servicio o al volver.
    #[test]
    fn la_pagina_sigue_viva_con_la_app_detras() {
        let k = include_str!("../android/ServicioAntenas.kt");
        let puerta = &k[k.find("object PuertaSegundoPlano").unwrap()..k.find("object CompartirDespierto").unwrap()];
        let mascara = puerta.find("$MASCARA(true)").expect("máscara");
        assert!(mascara < puerta.find("dispatchWindowVisibilityChanged(View.VISIBLE)").expect("ventana visible"));
        assert!(puerta.contains("if (activo && detras) w.dispatchWindowVisibilityChanged(View.VISIBLE)"));
        assert!(puerta.contains("principal.post { if (!activo) soltar() }"), "«Detener» lo deja como lo pone Android");
        assert!(puerta.contains("detras = false\n        if (activo) soltar()"), "al volver delante se quita");
    }

    #[test]
    fn resumen_para_la_notificacion() {
        let e = EstadoAntenas::sin_guardian("x");
        let j: serde_json::Value = serde_json::from_str(&json_resumen(&e)).unwrap();
        assert_eq!(j["texto"], "Antenas: sin medir");
        assert!(j["vivas"].as_array().unwrap().is_empty());
    }
}
