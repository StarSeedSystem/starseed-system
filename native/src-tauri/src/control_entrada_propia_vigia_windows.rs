//! FF1221NI · Vigía de entrada FÍSICA de la puerta propia en Windows.
//!
//! Ganchos de bajo nivel de SOLO ESCUCHA (`WH_KEYBOARD_LL` y `WH_MOUSE_LL`) en un hilo propio con su bucle de mensajes
//! (sin bucle, Windows no llama a los ganchos). Nunca se come un evento: siempre `CallNextHookEx`. Lo que inyecta el motor
//! lleva `MARCA_PROPIA` en `dwExtraInfo` y no es una mano; ningún evento inyectado (`LLKHF_INJECTED`/`LLMHF_INJECTED`)
//! lo es. Solo se sabe que hubo un evento (y si era Esc), nunca qué se tecleó ni dónde.
//!
//! El gancho solo apunta (rápido: Windows corta un gancho lento). La parada por Esc doble (que suelta teclas con
//! `SendInput` y escribe a disco) se hace fuera del gancho, en el bucle del hilo. Un temporizador despierta el bucle para
//! mirar `en_marcha()`: con la puerta apagada o parada, se quitan los ganchos y el hilo termina.

use crate::control_entrada_propia as nucleo;
use crate::control_entrada_propia_vigia_logica::{relevo, win as vw, Filtro, Senal};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, KillTimer, PostThreadMessageW, SetTimer, SetWindowsHookExW, UnhookWindowsHookEx, HC_ACTION,
    KBDLLHOOKSTRUCT, MSG, MSLLHOOKSTRUCT, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_APP,
};

static EN_MARCHA: AtomicBool = AtomicBool::new(false);
static FILTRO: Mutex<Filtro> = Mutex::new(Filtro::nueva());
/// Esc de la mano vistos en el gancho y aún sin pasar al núcleo (hora `ahora_ms`).
static ESC_PENDIENTES: Mutex<Vec<u64>> = Mutex::new(Vec::new());
static HILO: AtomicU32 = AtomicU32::new(0);
/// Cada cuánto despierta el bucle para mirar si la puerta sigue en marcha.
const LATIDO_MS: u32 = 200;

fn senal(s: Senal, t: u64) {
    match s {
        Senal::Entrada => nucleo::nota_entrada_local(t),
        Senal::Esc => {
            // La entrada cuenta ya (pausa); la parada, fuera del gancho.
            nucleo::nota_entrada_local(t);
            ESC_PENDIENTES.lock().unwrap_or_else(|e| e.into_inner()).push(t);
            let h = HILO.load(Ordering::SeqCst);
            if h != 0 {
                let _ = unsafe { PostThreadMessageW(h, WM_APP, WPARAM(0), LPARAM(0)) };
            }
        }
        Senal::Nada => {}
    }
}

unsafe extern "system" fn gancho_teclado(codigo: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if codigo == HC_ACTION as i32 && l.0 != 0 {
        let k = unsafe { &*(l.0 as *const KBDLLHOOKSTRUCT) };
        let t = nucleo::ahora_ms();
        let s = vw::teclado_windows(&mut FILTRO.lock().unwrap_or_else(|e| e.into_inner()), w.0 as u32, k.vkCode, k.flags.0, k.dwExtraInfo, t);
        senal(s, t);
    }
    unsafe { CallNextHookEx(None, codigo, w, l) }
}

unsafe extern "system" fn gancho_raton(codigo: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if codigo == HC_ACTION as i32 && l.0 != 0 {
        let m = unsafe { &*(l.0 as *const MSLLHOOKSTRUCT) };
        let t = nucleo::ahora_ms();
        let s = vw::raton_windows(&mut FILTRO.lock().unwrap_or_else(|e| e.into_inner()), m.flags, m.dwExtraInfo, t);
        senal(s, t);
    }
    unsafe { CallNextHookEx(None, codigo, w, l) }
}

fn pasar_esc_al_nucleo() {
    let pendientes = std::mem::take(&mut *ESC_PENDIENTES.lock().unwrap_or_else(|e| e.into_inner()));
    for t in pendientes {
        nucleo::nota_esc_fisico(t);
    }
}

/// Relevos seguidos hechos (los pone a cero cada arranque pedido por el núcleo).
static RELEVOS: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// Arranca (una sola vez a la vez) el vigía mientras la puerta esté encendida y sin parar.
pub fn arrancar() {
    RELEVOS.store(0, Ordering::SeqCst);
    lanzar();
}

/// (FF1221NR) El hilo del vigía. Al acabar, `relevo` decide si hay otro: solo tras un final limpio, con espera y tope;
/// nunca tras un error (Wayland, sin XInput2, gancho que no se puso), que dejaría un bucle de hilos.
fn lanzar() {
    if EN_MARCHA.swap(true, Ordering::SeqCst) {
        return;
    }
    let r = std::thread::Builder::new().name("vigia-puerta-propia-windows".into()).spawn(|| {
        let r = mirar();
        if let Err(m) = r {
            eprintln!("[entrada-propia/windows] vigía: {m}");
        }
        nucleo::vigia_ausente();
        HILO.store(0, Ordering::SeqCst);
        EN_MARCHA.store(false, Ordering::SeqCst);
        // Se volvió a encender justo mientras este vigía se apagaba: otro relevo (solo si acabó limpio).
        if let Some(ms) = relevo(r.is_ok(), RELEVOS.fetch_add(1, Ordering::SeqCst), nucleo::en_marcha()) {
            std::thread::sleep(std::time::Duration::from_millis(ms));
            if nucleo::en_marcha() {
                lanzar();
            }
        }
    });
    if r.is_err() {
        EN_MARCHA.store(false, Ordering::SeqCst);
    }
}

fn mirar() -> Result<(), &'static str> {
    unsafe {
        HILO.store(GetCurrentThreadId(), Ordering::SeqCst);
        *FILTRO.lock().unwrap_or_else(|e| e.into_inner()) = Filtro::nueva();
        let modulo = GetModuleHandleW(None).ok().map(Into::into);
        let teclado = SetWindowsHookExW(WH_KEYBOARD_LL, Some(gancho_teclado), modulo, 0).map_err(|_| "no se pudo poner el gancho de teclado")?;
        let raton = match SetWindowsHookExW(WH_MOUSE_LL, Some(gancho_raton), modulo, 0) {
            Ok(h) => h,
            Err(_) => {
                let _ = UnhookWindowsHookEx(teclado);
                return Err("no se pudo poner el gancho de ratón");
            }
        };
        let latido = SetTimer(None, 0, LATIDO_MS, None);
        nucleo::vigia_presente();
        let mut msg = MSG::default();
        while nucleo::en_marcha() {
            // 0 = WM_QUIT, -1 = error: se termina.
            if GetMessageW(&mut msg, None, 0, 0).0 <= 0 {
                break;
            }
            pasar_esc_al_nucleo();
            if msg.hwnd.0.is_null() {
                continue; // temporizador o aviso del gancho: solo despiertan el bucle
            }
            DispatchMessageW(&msg);
        }
        pasar_esc_al_nucleo();
        if latido != 0 {
            let _ = KillTimer(None, latido);
        }
        let _ = UnhookWindowsHookEx(teclado);
        let _ = UnhookWindowsHookEx(raton);
    }
    Ok(())
}
