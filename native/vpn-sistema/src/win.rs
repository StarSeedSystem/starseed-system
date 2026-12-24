// ═══════════════════════════════════════════════════════════════════════════
// win — la VPN de todo el aparato en Windows sin app externa (VPN1224B).
// ---------------------------------------------------------------------------
// La abre el servicio oficial de WireGuard, que va dentro de StarSeed OS (tunnel.dll y wireguard.dll). Con permiso de
// administrador, una vez, se deja en %ProgramFiles%\StarSeed OS VPN, que solo cambia un administrador:
//   starseed-vpn.exe · tunnel.dll · wireguard.dll      el servicio `WireGuardTunnel$starseed-os`
//   datos\starseed-os.conf                             la VPN, con su clave; solo la leen el sistema y los administradores
// Quien usa el equipo puede encenderla, apagarla y ver si está puesta; no puede cambiar qué ejecuta ni a qué servidor va.
// ═══════════════════════════════════════════════════════════════════════════

use crate::logica::{Conf, EstadoMotor, Fase, MAX_CONF, TUNEL};
use crate::{Fallo, Res, REVISION};
use std::ffi::OsString;
use std::io::Read;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};
use windows_sys::core::{GUID, PWSTR};
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_TABLE2};
use windows_sys::Win32::System::Com::CoTaskMemFree;
use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32};
use windows_sys::Win32::System::Services::*;
use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;
use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
use windows_sys::Win32::UI::Shell::{FOLDERID_ProgramFiles, SHGetKnownFolderPath, ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

const CARPETA: &str = "StarSeed OS VPN";
const PROGRAMA: &str = "starseed-vpn.exe";
const BIBLIOTECAS: [&str; 2] = ["tunnel.dll", "wireguard.dll"];
const SIN_VENTANA: u32 = 0x0800_0000;
/// Los permisos de fábrica de un servicio, y además encender y apagar (RPWP) para quien está usando el equipo (IU).
const PERMISOS: &str = "D:(A;;CCLCSWRPWPDTLOCRRC;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCSWRPWPLOCRRC;;;IU)(A;;CCLCSWLOCRRC;;;SU)";

fn servicio_nombre() -> String {
    format!("WireGuardTunnel${TUNEL}")
}

fn ancho(t: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
    t.as_ref().encode_wide().chain([0]).collect()
}

/// Las carpetas se le preguntan a Windows: una variable de entorno la puede cambiar cualquiera.
fn carpeta_conocida(id: &GUID) -> Res<PathBuf> {
    let mut p: PWSTR = std::ptr::null_mut();
    // SAFETY: Windows reserva el texto y aquí se libera tras copiarlo.
    unsafe {
        let r = SHGetKnownFolderPath(id, 0, std::ptr::null_mut(), &mut p);
        let ruta = (r >= 0 && !p.is_null()).then(|| {
            let n = (0..).take_while(|i| *p.add(*i) != 0).count();
            PathBuf::from(OsString::from_wide(std::slice::from_raw_parts(p, n)))
        });
        CoTaskMemFree(p as *const _);
        ruta.ok_or_else(|| Fallo::Copia("Windows no dijo dónde se guardan los programas.".into()))
    }
}

fn instalada() -> Res<PathBuf> {
    Ok(carpeta_conocida(&FOLDERID_ProgramFiles)?.join(CARPETA))
}

fn del_sistema(programa: &str) -> PathBuf {
    let mut b = [0u16; 260];
    // SAFETY: se escriben como mucho 260 letras.
    let n = unsafe { GetSystemDirectoryW(b.as_mut_ptr(), b.len() as u32) } as usize;
    PathBuf::from(OsString::from_wide(&b[..n.min(b.len())])).join(programa)
}

fn correr(programa: &str, args: &[&str]) -> Result<(), String> {
    let s = Command::new(del_sistema(programa)).args(args).creation_flags(SIN_VENTANA).output().map_err(|e| format!("{programa}: {e}"))?;
    if s.status.success() {
        return Ok(());
    }
    Err(format!("{programa} {}: código {}", args.first().unwrap_or(&""), s.status.code().unwrap_or(-1)))
}

// ─────────────────────────────── El servicio, visto desde fuera ───────────────────────────────

struct Asa(SC_HANDLE);

impl Drop for Asa {
    fn drop(&mut self) {
        // SAFETY: un asa abierta por `abrir`.
        unsafe { CloseServiceHandle(self.0) };
    }
}

fn abrir(permisos: u32) -> Result<Asa, u32> {
    // SAFETY: textos terminados en cero que viven durante la llamada.
    unsafe {
        let gestor = OpenSCManagerW(std::ptr::null(), std::ptr::null(), SC_MANAGER_CONNECT);
        if gestor.is_null() {
            return Err(GetLastError());
        }
        let gestor = Asa(gestor);
        let s = OpenServiceW(gestor.0, ancho(servicio_nombre()).as_ptr(), permisos);
        if s.is_null() { Err(GetLastError()) } else { Ok(Asa(s)) }
    }
}

fn como_esta(s: &Asa) -> Option<SERVICE_STATUS> {
    // SAFETY: estructura a cero que rellena Windows.
    unsafe {
        let mut e: SERVICE_STATUS = std::mem::zeroed();
        (QueryServiceStatus(s.0, &mut e) != 0).then_some(e)
    }
}

fn se_enciende_sola(s: &Asa) -> bool {
    // El bloque lleva la estructura y detrás sus textos.
    let mut b = [0u64; 1024];
    let mut falta = 0;
    // SAFETY: 8 KB, el máximo que Windows devuelve aquí, bien alineados.
    unsafe {
        QueryServiceConfigW(s.0, b.as_mut_ptr().cast(), std::mem::size_of_val(&b) as u32, &mut falta) != 0
            && (*b.as_ptr().cast::<QUERY_SERVICE_CONFIGW>()).dwStartType == SERVICE_AUTO_START
    }
}

/// Lo que ha pasado por la interfaz: (recibidos, enviados).
fn trafico() -> Option<(u64, u64)> {
    let mut t: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
    // SAFETY: Windows reserva la tabla y aquí se libera tras leerla.
    unsafe {
        if GetIfTable2(&mut t) != NO_ERROR || t.is_null() {
            return None;
        }
        let filas = std::slice::from_raw_parts((*t).Table.as_ptr(), (*t).NumEntries as usize);
        let mia: Vec<u16> = TUNEL.encode_utf16().chain([0]).collect();
        let r = filas.iter().find(|f| f.Alias.starts_with(&mia)).map(|f| (f.InOctets, f.OutOctets));
        FreeMibTable(t as *const _);
        r
    }
}

pub fn estado() -> EstadoMotor {
    let Ok(s) = abrir(SERVICE_QUERY_STATUS | SERVICE_QUERY_CONFIG) else { return EstadoMotor::default() };
    let mut e = EstadoMotor { fase: Fase::Apagada, automatica: se_enciende_sola(&s), ..Default::default() };
    match como_esta(&s) {
        Some(x) if x.dwCurrentState == SERVICE_RUNNING => {
            let t = trafico();
            (e.recibidos, e.enviados) = (t.map(|t| t.0), t.map(|t| t.1));
            // El servicio no cuenta los saludos: si llega algo, el servidor contesta.
            let contesta = t.is_some_and(|t| t.0 > 0);
            e.fase = if contesta { Fase::Encendida } else { Fase::Conectando };
            if t.is_some_and(|t| t.0 == 0 && t.1 > 20_000) {
                e.error = Some("El servidor no contesta. Hasta que conteste o la apagues, no sale nada por fuera de la VPN.".into());
            }
        }
        Some(x) if x.dwCurrentState == SERVICE_START_PENDING => e.fase = Fase::Conectando,
        Some(x) if x.dwCurrentState == SERVICE_STOPPED && ![NO_ERROR, ERROR_SERVICE_NEVER_STARTED].contains(&x.dwWin32ExitCode) => {
            e.fase = Fase::Error;
            let c = if x.dwWin32ExitCode == ERROR_SERVICE_SPECIFIC_ERROR { x.dwServiceSpecificExitCode } else { x.dwWin32ExitCode };
            e.error = Some(format!("Windows no pudo abrir la VPN (código {c})."));
        }
        _ => {}
    }
    let revision = instalada().ok().and_then(|d| std::fs::read_to_string(d.join("revision")).ok());
    e.vieja = revision.and_then(|r| r.trim().parse().ok()) != Some(REVISION);
    e
}

fn sin_servicio(e: u32) -> Fallo {
    match e {
        ERROR_SERVICE_DOES_NOT_EXIST => Fallo::Otro("No hay ninguna VPN puesta en este equipo.".into()),
        ERROR_ACCESS_DENIED => Fallo::Otro("Este usuario no puede cambiar la VPN.".into()),
        e => Fallo::Servicio(format!("Windows no pudo cambiar la VPN (código {e}).")),
    }
}

pub fn encender() -> Res {
    let s = abrir(SERVICE_START | SERVICE_QUERY_STATUS).map_err(sin_servicio)?;
    // SAFETY: asa abierta con permiso para encender.
    if unsafe { StartServiceW(s.0, 0, std::ptr::null()) } == 0 {
        match unsafe { GetLastError() } {
            ERROR_SERVICE_ALREADY_RUNNING => {}
            e => return Err(sin_servicio(e)),
        }
    }
    Ok(())
}

pub fn apagar() -> Res {
    let s = abrir(SERVICE_STOP | SERVICE_QUERY_STATUS).map_err(sin_servicio)?;
    // SAFETY: asa abierta con permiso para apagar.
    unsafe {
        let mut e: SERVICE_STATUS = std::mem::zeroed();
        if ControlService(s.0, SERVICE_CONTROL_STOP, &mut e) == 0 {
            match GetLastError() {
                ERROR_SERVICE_NOT_ACTIVE => return Ok(()),
                e => return Err(sin_servicio(e)),
            }
        }
    }
    let t = Instant::now();
    while como_esta(&s).is_some_and(|e| e.dwCurrentState != SERVICE_STOPPED) {
        if t.elapsed() > Duration::from_secs(15) {
            return Err(Fallo::Servicio("Windows está tardando en apagar la VPN.".into()));
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Ok(())
}

pub fn automatica(si: bool) -> Res {
    como_admin(&["raiz-automatica", if si { "si" } else { "no" }])
}

/// Repite este programa como administrador: es Windows quien pregunta.
pub fn como_admin(args: &[&str]) -> Res {
    let mio = std::env::current_exe().map_err(|e| Fallo::Otro(e.to_string()))?;
    // Los argumentos son nuestros: ninguno lleva comillas ni acaba en barra.
    let linea = args.iter().map(|a| format!("\"{a}\"")).collect::<Vec<_>>().join(" ");
    let (verbo, archivo, linea) = (ancho("runas"), ancho(&mio), ancho(linea));
    // SAFETY: estructura a cero con su tamaño y textos que viven hasta el final.
    unsafe {
        let mut i: SHELLEXECUTEINFOW = std::mem::zeroed();
        i.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        i.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC;
        i.lpVerb = verbo.as_ptr();
        i.lpFile = archivo.as_ptr();
        i.lpParameters = linea.as_ptr();
        i.nShow = SW_HIDE;
        if ShellExecuteExW(&mut i) == 0 {
            return Err(if GetLastError() == ERROR_CANCELLED { Fallo::Rechazado } else { Fallo::Permiso });
        }
        let mut codigo = 1u32;
        WaitForSingleObject(i.hProcess, INFINITE);
        GetExitCodeProcess(i.hProcess, &mut codigo);
        CloseHandle(i.hProcess);
        if codigo == 0 { Ok(()) } else { Err(Fallo::de_codigo(codigo as i32)) }
    }
}

// ─────────────────────────────── Como administrador ───────────────────────────────

fn leer_conf(ruta: &Path) -> Res<Conf> {
    let mal = |_| Fallo::Archivo("No se pudo leer el archivo de la VPN.".into());
    let mut t = String::new();
    std::fs::File::open(ruta).map_err(mal)?.take(MAX_CONF as u64 + 1).read_to_string(&mut t).map_err(mal)?;
    Conf::leer(&t).map_err(Fallo::Archivo)
}

/// Solo el sistema y los administradores, sin heredar nada de la carpeta de arriba.
fn cerrar_carpeta(d: &Path) -> Result<(), String> {
    correr("icacls.exe", &[&d.to_string_lossy(), "/inheritance:r", "/grant:r", "*S-1-5-18:(OI)(CI)F", "*S-1-5-32-544:(OI)(CI)F"])
}

pub fn raiz_instalar(origen: &str, _: &str) -> Res {
    let destino = instalada()?;
    let (datos, nombre) = (destino.join("datos"), format!("{TUNEL}.conf"));
    let conf = leer_conf(&if origen == "-" { datos.join(&nombre) } else { PathBuf::from(origen) })?;
    let yo = std::env::current_exe().map_err(|e| Fallo::Copia(e.to_string()))?;
    let mia = yo.parent().map(Path::to_path_buf).unwrap_or_default();

    let habia = abrir(SERVICE_QUERY_STATUS).is_ok();
    if habia {
        apagar()?;
    }
    // Tras apagarse, el proceso del servicio tarda un poco en soltar sus archivos.
    let copiar = |de: &Path, a: &Path| -> std::io::Result<()> {
        let t = Instant::now();
        loop {
            match std::fs::copy(de, a) {
                Err(_) if t.elapsed() < Duration::from_secs(5) => std::thread::sleep(Duration::from_millis(200)),
                r => return r.map(|_| ()),
            }
        }
    };
    let mal = |e: std::io::Error| Fallo::Copia(format!("No se pudo guardar la VPN: {e}"));
    std::fs::create_dir_all(&datos).map_err(mal)?;
    cerrar_carpeta(&datos).map_err(Fallo::Copia)?;
    copiar(&yo, &destino.join(PROGRAMA)).map_err(mal)?;
    for b in BIBLIOTECAS {
        // Junto a la app van en su carpeta de recursos; al lado de este programa, en las pruebas.
        let de = [mia.join(b), mia.join("vpn").join(b)].into_iter().find(|r| r.is_file());
        copiar(&de.ok_or_else(|| Fallo::Copia(format!("A esta versión de StarSeed OS le falta {b}.")))?, &destino.join(b)).map_err(mal)?;
    }
    std::fs::write(datos.join(&nombre), conf.a_texto(false)).map_err(mal)?;
    std::fs::write(destino.join("revision"), REVISION.to_string()).map_err(mal)?;

    let s = servicio_nombre();
    if !habia {
        let que = format!("\"{}\" servicio \"{}\"", destino.join(PROGRAMA).display(), datos.join(&nombre).display());
        correr("sc.exe", &["create", &s, "type=", "own", "start=", "demand", "error=", "normal", "depend=", "Nsi/TcpIp", "binPath=", &que, "DisplayName=", "StarSeed OS · VPN del aparato"])
            .map_err(Fallo::Servicio)?;
    }
    // Lo pide el túnel oficial para poder poner su filtro.
    correr("sc.exe", &["sidtype", &s, "unrestricted"]).and_then(|_| correr("sc.exe", &["sdset", &s, PERMISOS])).map_err(Fallo::Servicio)
}

pub fn raiz_quitar() -> Res {
    if abrir(SERVICE_QUERY_STATUS).is_ok() {
        let _ = apagar();
        correr("sc.exe", &["delete", &servicio_nombre()]).map_err(Fallo::Servicio)?;
    }
    let d = instalada()?;
    let t = Instant::now();
    loop {
        match std::fs::remove_dir_all(&d) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(_) if t.elapsed() < Duration::from_secs(5) => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => return Err(Fallo::Copia(format!("No se pudo quitar todo: {e}"))),
            Ok(()) => return Ok(()),
        }
    }
}

pub fn raiz_automatica(si: bool) -> Res {
    correr("sc.exe", &["config", &servicio_nombre(), "start=", if si { "auto" } else { "demand" }]).map_err(Fallo::Servicio)
}

// ─────────────────────────────── El servicio ───────────────────────────────

/// Lo arranca Windows, no la app. Todo lo hace la biblioteca oficial, que está al lado de este programa.
pub fn servicio(conf: &str) -> Res {
    let dll = std::env::current_exe().map_err(|e| Fallo::Otro(e.to_string()))?.with_file_name(BIBLIOTECAS[0]);
    // SAFETY: la firma es la que publica WireGuard: `bool WireGuardTunnelService(const unsigned short *settings)`.
    unsafe {
        let m = LoadLibraryExW(ancho(&dll).as_ptr(), std::ptr::null_mut(), LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
        if m.is_null() {
            return Err(Fallo::Servicio(format!("No se pudo cargar tunnel.dll (código {}).", GetLastError())));
        }
        let f = GetProcAddress(m, c"WireGuardTunnelService".as_ptr().cast()).ok_or_else(|| Fallo::Servicio("tunnel.dll no es la esperada.".into()))?;
        let f: unsafe extern "C" fn(*const u16) -> u8 = std::mem::transmute(f);
        if f(ancho(conf).as_ptr()) == 0 { Err(Fallo::Servicio("El túnel no pudo abrirse.".into())) } else { Ok(()) }
    }
}
