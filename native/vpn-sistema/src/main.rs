// ═══════════════════════════════════════════════════════════════════════════
// starseed-vpn — la VPN de todo el aparato en Mac y Windows (VPN1224B, 2026-12-24). Contrato: architecture/vpn-y-malla-1223.md.
// ---------------------------------------------------------------------------
// Va dentro de StarSeed OS y habla con ella por su salida: una línea de JSON por orden.
//   Sin permisos:  estado · encender · apagar · automatica si|no
//   Los pide:      poner (el archivo llega por la entrada) · actualizar · quitar
//   Por dentro:    raiz-instalar · raiz-quitar · raiz-automatica (ya como administrador) · servicio (el que abre el túnel)
// El permiso de administrador se da UNA vez, al poner la VPN: entonces se copia a una carpeta que solo cambia un administrador.
// Encender y apagar ya no lo piden. La clave privada queda en un archivo que solo lee el sistema.
// ═══════════════════════════════════════════════════════════════════════════

#[path = "../../src-tauri/src/vpn_aparato_logica.rs"]
mod logica;

#[cfg(target_os = "macos")]
mod mac;
// En Linux la VPN la lleva NetworkManager: el motor solo se compila allí para probarlo.
#[cfg(any(target_os = "macos", all(target_os = "linux", test)))]
mod motor;
#[cfg(all(target_os = "linux", test))]
mod red_linux;
#[cfg(all(target_os = "linux", test))]
#[path = "../examples/servidor_prueba.rs"]
mod servidor_prueba;
#[cfg(any(target_os = "macos", all(target_os = "linux", test)))]
mod tun;
#[cfg(windows)]
mod win;

#[cfg(target_os = "macos")]
use mac as sistema;
#[cfg(windows)]
use win as sistema;

/// Sube cuando cambia lo que se instala con permiso de administrador: la app ofrece entonces actualizarlo.
/// Mac va por la 2: el camino propio al servidor (VPN0101B).
pub const REVISION: u32 = if cfg!(target_os = "macos") { 2 } else { 1 };

/// Un fallo con el código de salida que cruza el salto a administrador, donde el texto no siempre llega.
#[derive(Debug, PartialEq)]
pub enum Fallo {
    Rechazado,
    Permiso,
    Archivo(String),
    Copia(String),
    Servicio(String),
    Otro(String),
}

impl Fallo {
    pub fn codigo(&self) -> i32 {
        match self {
            Fallo::Rechazado => 10,
            Fallo::Permiso => 11,
            Fallo::Archivo(_) => 12,
            Fallo::Copia(_) => 13,
            Fallo::Servicio(_) => 14,
            Fallo::Otro(_) => 15,
        }
    }

    pub fn de_codigo(c: i32) -> Self {
        match c {
            10 => Fallo::Rechazado,
            11 => Fallo::Permiso,
            12 => Fallo::Archivo("El archivo de la VPN no es válido.".into()),
            13 => Fallo::Copia("No se pudo guardar la VPN en este equipo.".into()),
            14 => Fallo::Servicio("El sistema no aceptó la VPN.".into()),
            _ => Fallo::Otro("No se pudo cambiar la VPN de este equipo.".into()),
        }
    }

    pub fn mensaje(&self) -> &str {
        match self {
            Fallo::Rechazado => "No diste el permiso de administrador. No ha cambiado nada.",
            Fallo::Permiso => "Hace falta permiso de administrador.",
            Fallo::Archivo(m) | Fallo::Copia(m) | Fallo::Servicio(m) | Fallo::Otro(m) => m,
        }
    }
}

pub type Res<T = ()> = Result<T, Fallo>;

#[cfg(any(target_os = "macos", windows))]
fn orden(args: &[String]) -> Res<serde_json::Value> {
    use std::io::Read;
    let ok = || serde_json::json!({ "ok": true });
    let arg = |i: usize| args.get(i).map(String::as_str).unwrap_or("");
    match arg(0) {
        "estado" => serde_json::to_value(sistema::estado()).map_err(|e| Fallo::Otro(e.to_string())),
        "encender" => sistema::encender().map(|_| ok()),
        "apagar" => sistema::apagar().map(|_| ok()),
        "automatica" => sistema::automatica(arg(1) == "si").map(|_| ok()),
        "poner" => {
            let mut texto = String::new();
            std::io::stdin().take(logica::MAX_CONF as u64 + 1).read_to_string(&mut texto).map_err(|e| Fallo::Archivo(e.to_string()))?;
            let conf = logica::Conf::leer(&texto).map_err(Fallo::Archivo)?;
            let tmp = Temporal::con(&conf.a_texto(false))?;
            sistema::como_admin(&["raiz-instalar", &tmp.0.to_string_lossy()]).map(|_| ok())
        }
        "actualizar" => sistema::como_admin(&["raiz-instalar", "-"]).map(|_| ok()),
        "quitar" => sistema::como_admin(&["raiz-quitar"]).map(|_| ok()),
        "raiz-instalar" => sistema::raiz_instalar(arg(1), arg(2)).map(|_| ok()),
        "raiz-quitar" => sistema::raiz_quitar().map(|_| ok()),
        "raiz-automatica" => sistema::raiz_automatica(arg(1) == "si").map(|_| ok()),
        "servicio" => sistema::servicio(arg(1)).map(|_| ok()),
        otra => Err(Fallo::Otro(format!("Orden desconocida: {}", logica::acotar(otra)))),
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn orden(_: &[String]) -> Res<serde_json::Value> {
    Err(Fallo::Otro("En este sistema la VPN la lleva el propio sistema.".into()))
}

/// El archivo con la clave mientras se da el permiso: solo lo lee quien lo escribe, y se borra siempre.
#[cfg_attr(not(any(target_os = "macos", windows)), allow(dead_code))]
struct Temporal(std::path::PathBuf);

#[cfg_attr(not(any(target_os = "macos", windows)), allow(dead_code))]
impl Temporal {
    fn con(texto: &str) -> Res<Self> {
        use std::io::Write;
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
        let ruta = std::env::temp_dir().join(format!("starseed-vpn-{}-{t}.conf", std::process::id()));
        let mut o = std::fs::OpenOptions::new();
        o.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
        let mal = |e: std::io::Error| Fallo::Copia(format!("No se pudo preparar la VPN: {e}"));
        let mut f = o.open(&ruta).map_err(mal)?;
        let tmp = Temporal(ruta);
        f.write_all(texto.as_bytes()).map_err(mal)?;
        Ok(tmp)
    }
}

impl Drop for Temporal {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match orden(&args) {
        Ok(j) => println!("{j}"),
        Err(f) => {
            println!("{}", serde_json::json!({ "ok": false, "codigo": f.codigo(), "mensaje": f.mensaje() }));
            std::process::exit(f.codigo());
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn el_codigo_de_un_fallo_sobrevive_al_salto_a_administrador() {
        for f in [Fallo::Rechazado, Fallo::Permiso, Fallo::Archivo("a".into()), Fallo::Copia("a".into()), Fallo::Servicio("a".into()), Fallo::Otro("a".into())] {
            assert_eq!(Fallo::de_codigo(f.codigo()).codigo(), f.codigo());
            assert!(!Fallo::de_codigo(f.codigo()).mensaje().is_empty());
        }
    }

    #[test]
    fn el_archivo_temporal_se_borra_solo() {
        let t = Temporal::con("x").unwrap();
        let ruta = t.0.clone();
        assert_eq!(std::fs::read_to_string(&ruta).unwrap(), "x");
        #[cfg(unix)]
        assert_eq!(std::os::unix::fs::PermissionsExt::mode(&std::fs::metadata(&ruta).unwrap().permissions()) & 0o777, 0o600);
        drop(t);
        assert!(!ruta.exists());
    }
}
