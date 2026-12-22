//! FF1221 · FFS1221-11 — Motor de ENTRADA PROPIA de Windows del control directo (antes Windows no tenía entrada nativa).
//!
//! - `eventos`: `SendInput` con la marca `MARCA_PROPIA` en `dwExtraInfo` (el vigía de solo escucha la reconoce). Ratón en
//!   coordenadas absolutas normalizadas sobre el escritorio virtual, botones, rueda por líneas; teclas por nombre → VK;
//!   texto con `KEYEVENTF_UNICODE` (pares sustitutos). Todo se planifica antes (`control_entrada_propia_windows_logica`):
//!   si algo no se puede hacer, no se inyecta nada. En `fondo` los eventos de puntero son `SinSoporte` (nunca se mueve
//!   el puntero de la persona).
//! - `estado`: bloqueo (escritorio de entrada ajeno, de `prestamo_ventana`, y marca WTS de la sesión), contraseña con el
//!   foco (UI Automation `IsPassword`; reserva: «Edit» clásico con `ES_PASSWORD`, de `prestamo_ventana`), y UIPI (una
//!   ventana en primer plano con más integridad que la nuestra descarta en silencio lo que inyectamos → `SinPermisoSistema`).
//! - `elemento`: patrones de UI Automation (Invoke, Toggle, SelectionItem, Value.SetValue fuera de contraseñas, SetFocus)
//!   sobre la última tabla (`tabla_elementos`), vuelta a encontrar por huella. Nunca se lee el valor de una contraseña.
//! - `abrir`: `ShellExecuteW("open")` con la cadena validada, sin parámetros y sin cmd.exe.
//!
//! El núcleo llama a `estado()`, a `decidir` y solo entonces a estas funciones: este motor no decide por su cuenta, solo
//! añade sus propias negativas cuando el sistema no puede hacer algo de verdad.
//!
//! UI Automation se usa siempre en un hilo propio con COM multihilo y un tope de tiempo: una app colgada no cuelga la
//! puerta (si no contesta a tiempo, «no se sabe», y el texto se niega).

use crate::control_entrada_propia_logica::{
    Elemento, EstadoSistema, Evento, Modo, MotorEntradaPropia, Observado, Rechazo, TablaNativa,
};
use crate::control_entrada_propia_windows_logica as wl;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;
use windows::core::{BSTR, HSTRING, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, POINT};
use windows::Win32::Security::{
    GetSidSubAuthority, GetSidSubAuthorityCount, GetTokenInformation, TokenIntegrityLevel, TOKEN_MANDATORY_LABEL, TOKEN_QUERY,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT, COINIT_APARTMENTTHREADED,
    COINIT_DISABLE_OLE1DDE, COINIT_MULTITHREADED,
};
use windows::Win32::System::RemoteDesktop::{
    WTSFreeMemory, WTSQuerySessionInformationW, WTSSessionInfoEx, WTSINFOEXW, WTS_CURRENT_SESSION,
};
use windows::Win32::System::Threading::{GetCurrentProcess, GetCurrentProcessId, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationInvokePattern, IUIAutomationSelectionItemPattern,
    IUIAutomationTogglePattern, IUIAutomationValuePattern, TreeScope_Children, TreeScope_Descendants, UIA_InvokePatternId,
    UIA_SelectionItemPatternId, UIA_TogglePatternId, UIA_ValuePatternId,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    MapVirtualKeyW, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYBD_EVENT_FLAGS, MAPVK_VK_TO_VSC,
    MOUSEINPUT, MOUSE_EVENT_FLAGS, VIRTUAL_KEY,
};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::{
    GetAncestor, GetCursorPos, WindowFromPoint, GA_ROOT,
    GetClassNameW, GetForegroundWindow, GetSystemMetrics, GetWindow, GetWindowTextW, GetWindowThreadProcessId, GW_OWNER,
    SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SW_SHOWNORMAL,
};

/// Nombre del motor (va en `observado`).
pub const NOMBRE: &str = "windows-sendinput";
/// Tope para preguntar a UIA por el foco (en cada `estado()`).
const TOPE_FOCO: Duration = Duration::from_millis(800);
/// Tope para recorrer la ventana y armar la tabla, o para actuar sobre un elemento.
const TOPE_TABLA: Duration = Duration::from_secs(4);
/// Elementos que se miran como mucho al recorrer (una página web enorme no bloquea la tabla).
const MAX_RECORRIDO: i32 = 2_000;
/// Entradas por llamada a `SendInput` (un texto largo va en tandas).
const TANDA: usize = 256;

/// Teclas y botones que lo inyectado dejó pulsados.
static SOSTENIDAS: Mutex<wl::Sostenidas> = Mutex::new(wl::Sostenidas::nueva());
/// La última tabla entregada: huellas por número (las referencias COM no cruzan hilos).
static TABLA: Mutex<Option<TablaGuardada>> = Mutex::new(None);
static CONTADOR_TABLAS: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone)]
struct TablaGuardada {
    id: String,
    ventana: isize,
    huellas: Vec<wl::Huella>,
}

/// El motor de Windows para el núcleo (`control_entrada_propia.rs`).
pub fn motor() -> Box<dyn MotorEntradaPropia> {
    Box::new(MotorWindows)
}

struct MotorWindows;

impl MotorEntradaPropia for MotorWindows {
    fn nombre(&self) -> &'static str {
        NOMBRE
    }

    fn estado(&self) -> EstadoSistema {
        let bloqueada = wl::bloqueo(Some(crate::prestamo_ventana::sistema::pantalla_bloqueada()), estado_wts());
        EstadoSistema {
            pantalla_bloqueada: bloqueada,
            foco_contrasena: foco_contrasena(),
            permiso_sistema: permiso_uipi(),
            cmd_es_super: true,
        }
    }

    /// (FF1221NR) Sobre el VK que de verdad se inyecta (con sus alias).
    fn tecla_escribe(&self, e: &Evento) -> bool {
        wl::tecla_escribe(e)
    }

    /// (FF1221NR) UIA preguntado otra vez (sin caché): antes de cada tramo que escribe.
    fn foco_contrasena_ahora(&self) -> Option<bool> {
        foco_contrasena()
    }

    fn propia_al_frente(&self) -> Option<bool> {
        unsafe { pid_de_ventana(GetForegroundWindow()).map(|pid| pid == GetCurrentProcessId()) }
    }

    /// La ventana de primer nivel bajo el punto (`GA_ROOT`: el área de WebView2 es una ventana hija de OTRO proceso,
    /// `msedgewebview2.exe`; su raíz es la de StarSeed).
    fn ventana_propia_en(&self, punto: Option<(f64, f64)>) -> Option<bool> {
        unsafe {
            let p = match punto {
                Some((x, y)) => POINT { x: x.round().clamp(i32::MIN as f64, i32::MAX as f64) as i32, y: y.round().clamp(i32::MIN as f64, i32::MAX as f64) as i32 },
                None => {
                    let mut p = POINT::default();
                    GetCursorPos(&mut p).ok()?;
                    p
                }
            };
            let h = WindowFromPoint(p);
            if h.is_invalid() {
                return None;
            }
            let raiz = GetAncestor(h, GA_ROOT);
            let v = if raiz.is_invalid() { h } else { raiz };
            pid_de_ventana(v).map(|pid| pid == GetCurrentProcessId())
        }
    }

    fn eventos(&self, eventos: &[Evento], modo: Modo) -> Result<Observado, Rechazo> {
        let _uno = uno_a_la_vez();
        // La ventana en primer plano pudo cambiar desde `estado()`: UIPI se mira justo antes de inyectar.
        if permiso_uipi() != Some(true) {
            eprintln!("[entrada-propia/windows] {}", wl::MOTIVO_UIPI);
            return Err(Rechazo::SinPermisoSistema);
        }
        let esc = escritorio();
        let pasos = wl::planificar(eventos, modo, &esc)?;
        let n = inyectar(&pasos)?;
        Ok(vec![("motor".into(), NOMBRE.into()), ("eventos".into(), eventos.len().to_string()), ("entradas".into(), n.to_string())])
    }

    fn elemento(&self, el: &Elemento, modo: Modo) -> Result<Observado, Rechazo> {
        let _uno = uno_a_la_vez();
        if permiso_uipi() != Some(true) {
            eprintln!("[entrada-propia/windows] {}", wl::MOTIVO_UIPI);
            return Err(Rechazo::SinPermisoSistema);
        }
        let el = el.clone();
        // Si UIA no contesta a tiempo, el hilo sigue vivo: con `vigente` a falso ya no actúa cuando por fin conteste
        // (la persona o el núcleo pueden haber seguido; nada debe pasar «tarde»).
        let vigente = Arc::new(AtomicBool::new(true));
        let v = vigente.clone();
        match en_hilo(TOPE_TABLA, COINIT_MULTITHREADED, move |a| match a {
            Some(a) => actuar_elemento(&a, &el, modo, &v),
            None => Err(Rechazo::FalloSistema),
        }) {
            Some(r) => r,
            None => {
                vigente.store(false, Ordering::SeqCst);
                Err(Rechazo::FalloSistema) // no se sabe si pasó: no se dice «ejecutado»
            }
        }
    }

    fn abrir(&self, que: &str) -> Result<Observado, Rechazo> {
        let a = wl::validar_abrir(que).map_err(|m| {
            eprintln!("[entrada-propia/windows] abrir negado: {m}");
            Rechazo::SobreInvalido
        })?;
        // (FF1221NR) Una ruta sin documento tiene que ser una carpeta; un nombre suelto, una app registrada (App Paths o
        // menú Inicio): nunca PATH ni la carpeta actual.
        let texto = match &a {
            wl::Abrible::Ruta(r) => {
                if wl::extension(r).is_none() && !std::path::Path::new(r).is_dir() {
                    eprintln!("[entrada-propia/windows] abrir negado: no es carpeta ni documento");
                    return Err(Rechazo::SinSoporte);
                }
                r.clone()
            }
            wl::Abrible::App(n) => match wl::resolver_app(n, &ruta_app_paths, &accesos_menu_inicio()) {
                Some(r) => r,
                None => {
                    eprintln!("[entrada-propia/windows] abrir negado: app no registrada");
                    return Err(Rechazo::SinSoporte);
                }
            },
            wl::Abrible::Enlace(e) => e.clone(),
        };
        // ShellExecute quiere COM de apartamento (y sin DDE de OLE1), en su propio hilo.
        let ok = en_hilo(Duration::from_secs(10), COINIT(COINIT_APARTMENTTHREADED.0 | COINIT_DISABLE_OLE1DDE.0), move |_| unsafe {
            let r = ShellExecuteW(None, &HSTRING::from("open"), &HSTRING::from(texto.as_str()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL);
            wl::shell_execute_ok(r.0 as isize)
        });
        match ok {
            Some(true) => {
                let tipo = match a {
                    wl::Abrible::Enlace(_) => "enlace",
                    wl::Abrible::App(_) => "app",
                    wl::Abrible::Ruta(_) => "ruta",
                };
                Ok(vec![("motor".into(), NOMBRE.into()), ("abierto".into(), tipo.into())])
            }
            _ => Err(Rechazo::FalloSistema),
        }
    }

    fn tabla(&self) -> Result<TablaNativa, Rechazo> {
        tabla_elementos().map(wl::a_tabla_nativa)
    }

    fn soltar_todo(&self) {
        let pasos = match SOSTENIDAS.lock() {
            Ok(mut s) => s.soltar(),
            Err(e) => e.into_inner().soltar(),
        };
        if !pasos.is_empty() {
            let entradas: Vec<INPUT> = pasos.iter().filter_map(a_input).collect();
            unsafe {
                SendInput(&entradas, std::mem::size_of::<INPUT>() as i32);
            }
        }
    }
}

// ── SendInput ──────────────────────────────────────────────────────────────────────────────────────────────────────

fn a_input(p: &wl::Paso) -> Option<INPUT> {
    match p {
        wl::Paso::Raton(r) => Some(INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dx: r.dx,
                    dy: r.dy,
                    mouseData: r.datos as u32,
                    dwFlags: MOUSE_EVENT_FLAGS(r.banderas),
                    time: 0,
                    dwExtraInfo: wl::MARCA_PROPIA,
                },
            },
        }),
        wl::Paso::Tecla(t) => {
            let escaneo = if t.banderas & wl::KEYEVENTF_UNICODE != 0 {
                t.unidad
            } else {
                // El código de escaneo ayuda a apps que leen el escaneo (juegos, escritorio remoto).
                unsafe { MapVirtualKeyW(t.vk as u32, MAPVK_VK_TO_VSC) as u16 }
            };
            Some(INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: VIRTUAL_KEY(t.vk),
                        wScan: escaneo,
                        dwFlags: KEYBD_EVENT_FLAGS(t.banderas),
                        time: 0,
                        dwExtraInfo: wl::MARCA_PROPIA,
                    },
                },
            })
        }
        wl::Paso::Dormir(_) => None,
    }
}

/// Inyecta los pasos en tandas (cortando en cada pausa). Si Windows acepta menos entradas de las enviadas (otro
/// escritorio, UIPI, la sesión se bloqueó), se sueltan las teclas mantenidas y se devuelve `FalloSistema`: nunca un
/// «ejecutado» a medias.
fn inyectar(pasos: &[wl::Paso]) -> Result<usize, Rechazo> {
    let mut total = 0usize;
    let mut tanda: Vec<(INPUT, wl::Paso)> = Vec::new();
    let enviar = |tanda: &mut Vec<(INPUT, wl::Paso)>, total: &mut usize| -> Result<(), Rechazo> {
        if tanda.is_empty() {
            return Ok(());
        }
        // La persona tocó algo o paró la puerta a mitad del sobre: no se sigue (y se suelta lo pulsado, abajo).
        crate::control_entrada_propia::sin_interrupcion()?;
        let entradas: Vec<INPUT> = tanda.iter().map(|(i, _)| *i).collect();
        let n = unsafe { SendInput(&entradas, std::mem::size_of::<INPUT>() as i32) } as usize;
        {
            let mut s = SOSTENIDAS.lock().unwrap_or_else(|e| e.into_inner());
            for (_, p) in tanda.iter().take(n) {
                s.anotar(p);
            }
        }
        *total += n;
        let completa = n == tanda.len();
        tanda.clear();
        if completa {
            Ok(())
        } else {
            eprintln!("[entrada-propia/windows] SendInput aceptó {n} de {} entradas", entradas.len());
            Err(Rechazo::FalloSistema)
        }
    };
    let r = (|| {
        for p in pasos {
            match p {
                wl::Paso::Dormir(ms) => {
                    enviar(&mut tanda, &mut total)?;
                    std::thread::sleep(Duration::from_millis(*ms));
                }
                _ => {
                    if let Some(i) = a_input(p) {
                        tanda.push((i, *p));
                    }
                    if tanda.len() >= TANDA {
                        enviar(&mut tanda, &mut total)?;
                    }
                }
            }
        }
        enviar(&mut tanda, &mut total)
    })();
    if r.is_err() {
        MotorWindows.soltar_todo();
    }
    r.map(|_| total)
}

fn escritorio() -> wl::Escritorio {
    unsafe {
        wl::Escritorio {
            x: GetSystemMetrics(SM_XVIRTUALSCREEN),
            y: GetSystemMetrics(SM_YVIRTUALSCREEN),
            ancho: GetSystemMetrics(SM_CXVIRTUALSCREEN),
            alto: GetSystemMetrics(SM_CYVIRTUALSCREEN),
        }
    }
}

// ── Estado del sistema ─────────────────────────────────────────────────────────────────────────────────────────────

/// `SessionFlags` de la sesión actual (`WTS_SESSIONSTATE_LOCK` / `UNLOCK` / `UNKNOWN`), o `None` si la llamada falla.
fn estado_wts() -> Option<i32> {
    unsafe {
        let mut buf = windows::core::PWSTR::null();
        let mut n = 0u32;
        WTSQuerySessionInformationW(None, WTS_CURRENT_SESSION, WTSSessionInfoEx, &mut buf, &mut n).ok()?;
        if buf.is_null() {
            return None;
        }
        let r = if (n as usize) >= std::mem::size_of::<WTSINFOEXW>() {
            let info = &*(buf.0 as *const WTSINFOEXW);
            if info.Level == 1 {
                Some(info.Data.WTSInfoExLevel1.SessionFlags)
            } else {
                None
            }
        } else {
            None
        };
        WTSFreeMemory(buf.0 as *mut core::ffi::c_void);
        r
    }
}

/// RID de integridad del testigo de un proceso.
fn integridad_de(proceso: HANDLE) -> Option<u32> {
    unsafe {
        let mut testigo = HANDLE::default();
        OpenProcessToken(proceso, TOKEN_QUERY, &mut testigo).ok()?;
        let r = (|| {
            let mut largo = 0u32;
            let _ = GetTokenInformation(testigo, TokenIntegrityLevel, None, 0, &mut largo);
            if largo == 0 || largo > 4_096 {
                return None;
            }
            // u64 para que la etiqueta (que lleva un puntero) quede alineada.
            let mut buf = vec![0u64; (largo as usize).div_ceil(8)];
            GetTokenInformation(testigo, TokenIntegrityLevel, Some(buf.as_mut_ptr() as *mut _), largo, &mut largo).ok()?;
            let etiqueta = &*(buf.as_ptr() as *const TOKEN_MANDATORY_LABEL);
            let sid = etiqueta.Label.Sid;
            let cuenta = GetSidSubAuthorityCount(sid);
            if cuenta.is_null() || *cuenta == 0 {
                return None;
            }
            let rid = GetSidSubAuthority(sid, (*cuenta - 1) as u32);
            if rid.is_null() {
                None
            } else {
                Some(*rid)
            }
        })();
        let _ = CloseHandle(testigo);
        r
    }
}

fn integridad_primer_plano() -> wl::IntegridadPrimerPlano {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_invalid() {
            return wl::IntegridadPrimerPlano::SinVentana;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return wl::IntegridadPrimerPlano::Desconocida;
        }
        if pid == GetCurrentProcessId() {
            return match integridad_de(GetCurrentProcess()) {
                Some(n) => wl::IntegridadPrimerPlano::Nivel(n),
                None => wl::IntegridadPrimerPlano::Desconocida,
            };
        }
        let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return wl::IntegridadPrimerPlano::Desconocida;
        };
        let n = integridad_de(p);
        let _ = CloseHandle(p);
        match n {
            Some(n) => wl::IntegridadPrimerPlano::Nivel(n),
            None => wl::IntegridadPrimerPlano::Desconocida,
        }
    }
}

/// `App Paths\<nombre>.exe` (usuario y luego equipo): la ruta registrada del programa.
fn ruta_app_paths(nombre_exe: &str) -> Option<String> {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ};
    let clave = HSTRING::from(format!(r"Software\Microsoft\Windows\CurrentVersion\App Paths\{nombre_exe}"));
    for raiz in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        let mut buf = vec![0u16; 1_024];
        let mut largo = (buf.len() * 2) as u32;
        let r = unsafe { RegGetValueW(raiz, &clave, PCWSTR::null(), RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut largo)) };
        if r.is_ok() {
            let n = (largo as usize / 2).min(buf.len());
            let t = String::from_utf16_lossy(&buf[..n]).trim_end_matches('\0').to_string();
            if !t.is_empty() {
                return Some(t);
            }
        }
    }
    None
}

/// Los accesos `.lnk` del menú Inicio (de todos y de la persona): nombre sin extensión → ruta.
fn accesos_menu_inicio() -> Vec<(String, String)> {
    let mut fuera = Vec::new();
    let mut pila: Vec<(std::path::PathBuf, usize)> = ["ProgramData", "APPDATA"]
        .iter()
        .filter_map(|v| std::env::var_os(v))
        .map(|b| (std::path::PathBuf::from(b).join(r"Microsoft\Windows\Start Menu\Programs"), 0))
        .collect();
    while let Some((dir, prof)) = pila.pop() {
        let Ok(it) = std::fs::read_dir(&dir) else { continue };
        for e in it.flatten().take(2_000) {
            let p = e.path();
            if p.is_dir() {
                if prof < 4 {
                    pila.push((p, prof + 1));
                }
            } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk")) {
                if let Some(t) = p.file_stem().and_then(|t| t.to_str()) {
                    fuera.push((t.to_string(), p.to_string_lossy().into_owned()));
                }
            }
        }
    }
    fuera
}

/// El proceso dueño de una ventana (`None` si no hay ventana o no se sabe).
fn pid_de_ventana(h: HWND) -> Option<u32> {
    if h.is_invalid() {
        return None;
    }
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(h, Some(&mut pid)) };
    (pid != 0).then_some(pid)
}

/// ¿Es una contraseña el foco? UIA en su hilo con tope, más la entrada segura del sistema.
fn foco_contrasena() -> Option<bool> {
    let uia = en_hilo(TOPE_FOCO, COINIT_MULTITHREADED, |a| foco_es_contrasena(a.as_ref()?)).flatten();
    wl::foco_contrasena(uia, crate::prestamo_ventana::sistema::entrada_segura())
}

/// `Some(true)` salvo que UIPI bloquee (o no se pueda saber) la ventana en primer plano.
fn permiso_uipi() -> Option<bool> {
    let propia = integridad_de(unsafe { GetCurrentProcess() });
    wl::permiso_uipi(propia, integridad_primer_plano())
}

/// `IsPassword` del elemento con el foco según UI Automation (`None` si no contesta).
fn foco_es_contrasena(a: &IUIAutomation) -> Option<bool> {
    unsafe {
        let e = a.GetFocusedElement().ok()?;
        e.CurrentIsPassword().ok().map(|b| b.as_bool())
    }
}

// ── Hilo propio con COM ────────────────────────────────────────────────────────────────────────────────────────────

/// Ejecuta `f` en un hilo nuevo con COM iniciado (`modelo`) y un `IUIAutomation` si se pudo crear. Devuelve `None` si
/// no acaba antes de `tope` (el hilo sigue y muere solo; nada de lo que haga después se da por hecho).
fn en_hilo<T, F>(tope: Duration, modelo: COINIT, f: F) -> Option<T>
where
    T: Send + 'static,
    F: FnOnce(Option<IUIAutomation>) -> T + Send + 'static,
{
    // Un hilo que no vuelve a tiempo (UIA colgada en otra app) sigue vivo hasta que la app le responde.
    // Se cuentan y, con demasiados colgados, no se abren más: la respuesta es «no se sabe» (y se niega).
    if HILOS_VIVOS.fetch_add(1, Ordering::SeqCst) >= wl::MAX_HILOS_UIA {
        HILOS_VIVOS.fetch_sub(1, Ordering::SeqCst);
        return None;
    }
    struct Cuenta;
    impl Drop for Cuenta {
        fn drop(&mut self) {
            HILOS_VIVOS.fetch_sub(1, Ordering::SeqCst);
        }
    }
    let (tx, rx) = mpsc::channel();
    let lanzado = std::thread::Builder::new()
        .name("starseed-entrada-propia".into())
        .spawn(move || unsafe {
            let _cuenta = Cuenta;
            let iniciado = CoInitializeEx(None, modelo).is_ok();
            let r = {
                let a: Option<IUIAutomation> = if modelo == COINIT_MULTITHREADED {
                    CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()
                } else {
                    None
                };
                f(a) // `a` y todo lo de COM se sueltan aquí, antes de CoUninitialize
            };
            if iniciado {
                CoUninitialize();
            }
            let _ = tx.send(r);
        });
    if lanzado.is_err() {
        HILOS_VIVOS.fetch_sub(1, Ordering::SeqCst);
        return None;
    }
    rx.recv_timeout(tope).ok()
}

/// Un sobre a la vez: dos órdenes seguidas no se entrelazan en SendInput.
fn uno_a_la_vez() -> std::sync::MutexGuard<'static, ()> {
    static U: Mutex<()> = Mutex::new(());
    U.lock().unwrap_or_else(|e| e.into_inner())
}

/// Hilos de UI Automation en marcha (incluidos los que se colgaron).
static HILOS_VIVOS: AtomicUsize = AtomicUsize::new(0);

// ── Tabla de elementos (UI Automation) ─────────────────────────────────────────────────────────────────────────────

fn texto_ventana(hwnd: HWND) -> String {
    let mut buf = [0u16; 256];
    let n = unsafe { GetWindowTextW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

fn clase_ventana(hwnd: HWND) -> String {
    let mut buf = [0u16; 64];
    let n = unsafe { GetClassNameW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

fn bstr(r: windows::core::Result<BSTR>) -> String {
    r.map(|b| b.to_string()).unwrap_or_default()
}

/// Lee un elemento como candidato. Nunca lee el valor si no se sabe que NO es una contraseña.
fn candidato(e: &IUIAutomationElement, fuente: wl::Fuente) -> Option<wl::Candidato> {
    unsafe {
        if e.CurrentIsOffscreen().map(|b| b.as_bool()).unwrap_or(false) {
            return None;
        }
        let tipo = e.CurrentControlType().ok()?.0;
        let r = e.CurrentBoundingRectangle().ok()?;
        let contrasena = e.CurrentIsPassword().ok().map(|b| b.as_bool());
        let valor = if contrasena == Some(false) && (tipo == wl::tipo_uia::EDIT || tipo == wl::tipo_uia::COMBOBOX) {
            e.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId)
                .ok()
                .and_then(|p| p.CurrentValue().ok())
                .map(|b| wl::recortar(&b.to_string(), wl::LIMITE_VALOR))
        } else {
            None
        };
        Some(wl::Candidato {
            tipo,
            nombre: wl::recortar(&bstr(e.CurrentName()), wl::LIMITE_NOMBRE),
            id_automatizacion: wl::recortar(&bstr(e.CurrentAutomationId()), wl::LIMITE_NOMBRE),
            valor,
            x: r.left,
            y: r.top,
            w: r.right - r.left,
            h: r.bottom - r.top,
            habilitado: e.CurrentIsEnabled().map(|b| b.as_bool()).unwrap_or(true),
            contrasena,
            fuente,
        })
    }
}

fn recorrer(a: &IUIAutomation, raiz: &IUIAutomationElement, fuente: wl::Fuente, fuera: &mut Vec<(IUIAutomationElement, wl::Candidato)>) {
    unsafe {
        let Ok(cond) = a.ControlViewCondition() else { return };
        let Ok(arr) = raiz.FindAll(TreeScope_Descendants, &cond) else { return };
        let n = arr.Length().unwrap_or(0).min(MAX_RECORRIDO);
        for i in 0..n {
            if let Ok(e) = arr.GetElement(i) {
                if let Some(c) = candidato(&e, fuente) {
                    fuera.push((e, c));
                }
            }
        }
    }
}

/// Recoge los elementos de la ventana en primer plano y de los menús emergentes de su mismo proceso.
fn recoger(a: &IUIAutomation) -> (HWND, Vec<(IUIAutomationElement, wl::Candidato)>) {
    let mut fuera = Vec::new();
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_invalid() {
            return (hwnd, fuera);
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let dueno = GetWindow(hwnd, GW_OWNER).map(|h| !h.is_invalid()).unwrap_or(false);
        let fuente = if dueno || clase_ventana(hwnd) == "#32770" { wl::Fuente::Dialogo } else { wl::Fuente::Ventana };
        // Menús emergentes (clase «#32768» o UIA Menu de primer nivel) del mismo proceso: van primero en la tabla.
        if let (Ok(raiz), Ok(cond)) = (a.GetRootElement(), a.ControlViewCondition()) {
            if let Ok(hijos) = raiz.FindAll(TreeScope_Children, &cond) {
                for i in 0..hijos.Length().unwrap_or(0).min(64) {
                    let Ok(h) = hijos.GetElement(i) else { continue };
                    let mismo = h.CurrentProcessId().map(|p| p as u32 == pid).unwrap_or(false);
                    let menu = h.CurrentControlType().map(|t| t.0 == wl::tipo_uia::MENU).unwrap_or(false)
                        || bstr(h.CurrentClassName()) == "#32768";
                    if mismo && menu {
                        recorrer(a, &h, wl::Fuente::MenuEmergente, &mut fuera);
                    }
                }
            }
        }
        if let Ok(raiz) = a.ElementFromHandle(hwnd) {
            recorrer(a, &raiz, fuente, &mut fuera);
        }
        (hwnd, fuera)
    }
}

/// Arma la tabla de elementos de la ventana en primer plano (máx. `MAX_ELEMENTOS`, menús y diálogos primero) y la
/// guarda para las órdenes `#N`. Con la pantalla bloqueada (o sin saberlo) no se lee nada.
pub fn tabla_elementos() -> Result<wl::TablaElementosWin, Rechazo> {
    if wl::bloqueo(Some(crate::prestamo_ventana::sistema::pantalla_bloqueada()), estado_wts()) != Some(false) {
        return Err(Rechazo::PantallaBloqueada);
    }
    let r = en_hilo(TOPE_TABLA, COINIT_MULTITHREADED, |a| {
        let a = a?;
        let (hwnd, cosas) = recoger(&a);
        let candidatos: Vec<wl::Candidato> = cosas.into_iter().map(|(_, c)| c).collect();
        let (items, idx, cortada) = wl::numerar(&candidatos, wl::MAX_ELEMENTOS);
        let titulo = if hwnd.is_invalid() { String::new() } else { texto_ventana(hwnd) };
        let huellas = idx.iter().map(|&i| wl::Huella::de(&candidatos[i])).collect();
        Some((hwnd.0 as isize, titulo, items, cortada, huellas))
    })
    .flatten();
    let Some((ventana, titulo, items, cortada, huellas)) = r else {
        return Err(Rechazo::FalloSistema);
    };
    let id = format!("w{}", CONTADOR_TABLAS.fetch_add(1, Ordering::SeqCst) + 1);
    *TABLA.lock().unwrap_or_else(|e| e.into_inner()) = Some(TablaGuardada { id: id.clone(), ventana, huellas });
    let titulo = wl::recortar(&titulo, wl::LIMITE_NOMBRE);
    Ok(wl::TablaElementosWin { table: id, ventana: Some(titulo).filter(|t| !t.is_empty()), items, truncated: cortada })
}

fn patrones(e: &IUIAutomationElement) -> (wl::Patrones, Option<IUIAutomationValuePattern>) {
    unsafe {
        let valor = e.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId).ok();
        let p = wl::Patrones {
            invocar: e.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId).is_ok(),
            alternar: e.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId).is_ok(),
            seleccionar: e.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId).is_ok(),
            valor: valor.is_some(),
            valor_solo_lectura: valor.as_ref().map(|v| v.CurrentIsReadOnly().map(|b| b.as_bool()).unwrap_or(true)).unwrap_or(false),
        };
        (p, valor)
    }
}

fn actuar_elemento(a: &IUIAutomation, el: &Elemento, modo: Modo, vigente: &AtomicBool) -> Result<Observado, Rechazo> {
    let guardada = TABLA.lock().unwrap_or_else(|e| e.into_inner()).clone().ok_or(Rechazo::ElementoObsoleto)?;
    if el.tabla.as_deref().is_some_and(|t| t != guardada.id) {
        eprintln!("[entrada-propia/windows] #{} de otra tabla", el.n);
        return Err(Rechazo::ElementoObsoleto);
    }
    // Un número que la tabla no tiene: la tabla que vio el modelo no es esta.
    let huella = guardada.huellas.get((el.n as usize).wrapping_sub(1)).ok_or(Rechazo::ElementoObsoleto)?.clone();
    let (hwnd, cosas) = recoger(a);
    if hwnd.0 as isize != guardada.ventana {
        eprintln!("[entrada-propia/windows] la ventana en primer plano cambió desde la tabla {}", guardada.id);
        return Err(Rechazo::ElementoObsoleto);
    }
    let ahora: Vec<wl::Huella> = cosas.iter().map(|(_, c)| wl::Huella::de(c)).collect();
    let i = wl::buscar_por_huella(&huella, &ahora).ok_or_else(|| {
        eprintln!("[entrada-propia/windows] #{} ya no está donde estaba (tabla vieja)", el.n);
        Rechazo::ElementoObsoleto
    })?;
    let e = &cosas[i].0;
    let contrasena = unsafe { e.CurrentIsPassword().ok().map(|b| b.as_bool()) };
    let (p, valor) = patrones(e);
    let plan = wl::plan_elemento(el.accion, modo, p, contrasena, el.texto.as_deref())?;
    if !vigente.load(Ordering::SeqCst) {
        return Err(Rechazo::FalloSistema);
    }
    let fallo = |r: windows::core::Result<()>| r.map_err(|_| Rechazo::FalloSistema);
    let hecho: &str = unsafe {
        match &plan {
            wl::AccionUia::Invocar => {
                let x: IUIAutomationInvokePattern = e.GetCurrentPatternAs(UIA_InvokePatternId).map_err(|_| Rechazo::FalloSistema)?;
                fallo(x.Invoke())?;
                "invoke"
            }
            wl::AccionUia::Alternar => {
                let x: IUIAutomationTogglePattern = e.GetCurrentPatternAs(UIA_TogglePatternId).map_err(|_| Rechazo::FalloSistema)?;
                fallo(x.Toggle())?;
                "toggle"
            }
            wl::AccionUia::Seleccionar => {
                let x: IUIAutomationSelectionItemPattern =
                    e.GetCurrentPatternAs(UIA_SelectionItemPatternId).map_err(|_| Rechazo::FalloSistema)?;
                fallo(x.Select())?;
                "select"
            }
            wl::AccionUia::PonerValor(t) => {
                let v = valor.ok_or(Rechazo::FalloSistema)?;
                fallo(v.SetValue(&BSTR::from(t.as_str())))?;
                "set_value"
            }
            wl::AccionUia::Foco => {
                fallo(e.SetFocus())?;
                "focus"
            }
            wl::AccionUia::FocoYTeclear(t) => {
                fallo(e.SetFocus())?;
                // Tras el foco se vuelve a preguntar: si lo que tiene el foco es (o puede ser) una contraseña, no se teclea.
                if wl::foco_contrasena(foco_es_contrasena(a), crate::prestamo_ventana::sistema::entrada_segura()) != Some(false) {
                    return Err(Rechazo::SecureField);
                }
                let pasos: Vec<wl::Paso> = wl::pulsos_texto(t).into_iter().map(wl::Paso::Tecla).collect();
                inyectar(&pasos)?;
                "focus_type"
            }
            wl::AccionUia::ClicCentro | wl::AccionUia::MoverCentro => {
                let (cx, cy) = wl::centro(&huella);
                let (dx, dy) = wl::normalizar(cx, cy, &escritorio()).ok_or(Rechazo::FalloSistema)?;
                let mover = wl::MOUSEEVENTF_MOVE | wl::MOUSEEVENTF_ABSOLUTE | wl::MOUSEEVENTF_VIRTUALDESK;
                let mut pasos = vec![wl::Paso::Raton(wl::PulsoRaton { dx, dy, datos: 0, banderas: mover })];
                if plan == wl::AccionUia::ClicCentro {
                    for b in [wl::MOUSEEVENTF_LEFTDOWN, wl::MOUSEEVENTF_LEFTUP] {
                        pasos.push(wl::Paso::Raton(wl::PulsoRaton { dx, dy, datos: 0, banderas: mover | b }));
                    }
                }
                inyectar(&pasos)?;
                if plan == wl::AccionUia::ClicCentro {
                    "click"
                } else {
                    "point"
                }
            }
        }
    };
    Ok(vec![
        ("motor".into(), "windows-uia".into()),
        ("tabla".into(), guardada.id),
        ("n".into(), el.n.to_string()),
        ("accion".into(), hecho.into()),
    ])
}
