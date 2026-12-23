//! (CMP1223A) Programas de otros sistemas: la parte pura. Qué motores conoce la app, dónde se buscan, qué
//! orden exacta se lanza con cada uno y qué se le dice a la persona antes de lanzarla.
//! Contrato: architecture/programas-de-otros-sistemas-1223.md. Sin Tauri ni procesos: se prueba sola.

use std::path::{Path, PathBuf};

/// Imagen de los contenedores de Linux: Debian oficial, reducida, para Intel y ARM.
pub const IMAGEN_LINUX: &str = "docker.io/library/debian:stable-slim";
/// Tope de un archivo que llega sin ruta (como datos) desde la web.
pub const MAX_DATOS: usize = 64 * 1024 * 1024;
/// Lo que se guarda de la salida de un programa.
pub const MAX_SALIDA: usize = 256 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Motor {
    ContenedorApple,
    ContenedorWindows,
    Podman,
    Docker,
    Wine,
    Waydroid,
}

pub const MOTORES: [Motor; 6] =
    [Motor::ContenedorApple, Motor::ContenedorWindows, Motor::Podman, Motor::Docker, Motor::Wine, Motor::Waydroid];

impl Motor {
    pub fn id(self) -> &'static str {
        match self {
            Motor::ContenedorApple => "contenedor-apple",
            Motor::ContenedorWindows => "contenedor-windows",
            Motor::Podman => "podman",
            Motor::Docker => "docker",
            Motor::Wine => "wine",
            Motor::Waydroid => "waydroid",
        }
    }

    pub fn de(id: &str) -> Option<Motor> {
        MOTORES.into_iter().find(|m| m.id() == id)
    }

    /// Rutas fijas donde se instala, por sistema. Vacío = ese motor no existe en ese sistema.
    pub fn rutas(self, sistema: &str) -> &'static [&'static str] {
        match (self, sistema) {
            (Motor::ContenedorApple, "macos") => &["/usr/local/bin/container", "/opt/homebrew/bin/container"],
            (Motor::ContenedorWindows, "windows") => &["C:\\Program Files\\WSL\\wslc.exe"],
            (Motor::Podman, "macos") => &["/opt/podman/bin/podman", "/opt/homebrew/bin/podman", "/usr/local/bin/podman"],
            (Motor::Podman, "linux") => &["/usr/bin/podman", "/usr/local/bin/podman"],
            (Motor::Podman, "windows") => &["C:\\Program Files\\RedHat\\Podman\\podman.exe"],
            (Motor::Docker, "macos") => &["/usr/local/bin/docker", "/opt/homebrew/bin/docker"],
            (Motor::Docker, "linux") => &["/usr/bin/docker", "/usr/local/bin/docker"],
            (Motor::Docker, "windows") => &["C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe"],
            (Motor::Wine, "macos") => &[
                "/Applications/Wine Stable.app/Contents/Resources/wine/bin/wine",
                "/Applications/Wine Staging.app/Contents/Resources/wine/bin/wine",
                "/Applications/Wine Devel.app/Contents/Resources/wine/bin/wine",
            ],
            (Motor::Wine, "linux") => &["/usr/bin/wine", "/usr/local/bin/wine", "/opt/wine-stable/bin/wine"],
            (Motor::Waydroid, "linux") => &["/usr/bin/waydroid"],
            _ => &[],
        }
    }

    /// ¿El programa queda aislado del resto del aparato?
    pub fn aislado(self) -> bool {
        !matches!(self, Motor::Wine)
    }

    /// ¿Se le corta la red al programa? `container` de Apple no documenta cómo hacerlo, así que no se promete.
    pub fn sin_red(self) -> bool {
        matches!(self, Motor::Podman | Motor::Docker | Motor::ContenedorWindows)
    }
}

/// El primer sitio donde está instalado (`existe` se inyecta para probarlo).
pub fn buscar(motor: Motor, sistema: &str, existe: impl Fn(&Path) -> bool) -> Option<PathBuf> {
    motor.rutas(sistema).iter().map(PathBuf::from).find(|p| existe(p))
}

/// Nombre con el que se copia el archivo a la carpeta de intercambio: sin rutas, sin guion delante (se tomaría
/// por una opción) y sin caracteres que Windows o una terminal interpretan.
pub fn nombre_limpio(nombre: &str) -> String {
    let base = nombre.rsplit(['/', '\\']).next().unwrap_or("");
    let limpio: String = base
        .chars()
        .filter(|c| !c.is_control())
        .map(|c| if c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ' | '(' | ')') { c } else { '_' })
        .collect();
    let limpio = limpio.trim().trim_start_matches(['-', '.']).trim_end_matches('.');
    if limpio.is_empty() {
        return "programa".into();
    }
    // Se conserva el final (la extensión decide cómo se abre).
    let n = limpio.chars().count();
    limpio.chars().skip(n.saturating_sub(120)).collect()
}

fn termina(nombre: &str, ext: &str) -> bool {
    nombre.to_ascii_lowercase().ends_with(ext)
}

/// Arquitectura de un ejecutable de Linux por sus primeros octetos («amd64», «arm64», «386»); None si no lo es.
pub fn arquitectura_elf(b: &[u8]) -> Option<&'static str> {
    if b.len() < 20 || &b[..4] != b"\x7fELF" {
        return None;
    }
    let m = if b[5] == 2 { u16::from_be_bytes([b[18], b[19]]) } else { u16::from_le_bytes([b[18], b[19]]) };
    match m {
        0x3e => Some("amd64"),
        0xb7 => Some("arm64"),
        0x03 => Some("386"),
        _ => None,
    }
}

/// Las órdenes que se lanzan, en orden, sin pasar nunca por una terminal: el nombre del archivo viaja siempre
/// como un argumento suelto. `carpeta` es la de intercambio de ESTA apertura, lo único que ve el contenedor.
pub fn ordenes(motor: Motor, carpeta: &str, nombre: &str, cabecera: &[u8]) -> Result<Vec<Vec<String>>, String> {
    let s = |v: &[&str]| v.iter().map(|x| x.to_string()).collect::<Vec<_>>();
    match motor {
        Motor::Wine => {
            if termina(nombre, ".msi") {
                Ok(vec![s(&["msiexec", "/i", nombre])])
            } else if termina(nombre, ".exe") && cabecera.starts_with(b"MZ") {
                Ok(vec![s(&[nombre])])
            } else {
                Err("Wine solo abre programas de Windows (.exe y .msi).".into())
            }
        }
        Motor::Waydroid => {
            if !(termina(nombre, ".apk") && cabecera.starts_with(b"PK")) {
                return Err("Waydroid solo abre apps de Android (.apk).".into());
            }
            let ruta = format!("{}/{}", carpeta.trim_end_matches('/'), nombre);
            Ok(vec![s(&["app", "install", &ruta]), s(&["show-full-ui"])])
        }
        _ => {
            let arq = arquitectura_elf(cabecera);
            let guion = cabecera.starts_with(b"#!") || termina(nombre, ".sh");
            if arq.is_none() && !guion {
                return Err("El contenedor de Linux solo abre programas y guiones de Linux.".into());
            }
            let volumen = format!("{carpeta}:/host");
            let mut o = s(&["run", "--rm", "-v", &volumen]);
            if let Some(a) = arq {
                match motor {
                    Motor::ContenedorApple | Motor::Podman | Motor::Docker => o.extend(s(&["--platform", &format!("linux/{a}")])),
                    _ => {}
                }
            }
            if motor.sin_red() {
                o.extend(s(&["--network", "none"]));
            }
            let orden = if arq.is_some() {
                "cd /host && chmod +x \"./$1\" && exec \"./$1\""
            } else {
                "cd /host && exec sh \"./$1\""
            };
            o.extend(s(&[IMAGEN_LINUX, "sh", "-c", orden, "sh", nombre]));
            Ok(if motor == Motor::ContenedorApple {
                vec![s(&["system", "start", "--enable-kernel-install"]), o]
            } else {
                vec![o]
            })
        }
    }
}

/// Lo que la persona lee en el aviso nativo antes de que se ejecute nada.
pub fn aviso(motor: Motor, origen: &str, sistema: &str) -> String {
    let que = match motor {
        Motor::Wine => "Wine traduce el programa de Windows para este aparato. No lo aísla: podrá leer y cambiar tus archivos, como cualquier programa que instales.",
        Motor::Waydroid => "La app se instala en el Android de Waydroid, aparte de este sistema.",
        _ => "El programa corre en un Linux aparte y solo ve una copia de este archivo.",
    };
    let red = if motor.sin_red() { " No tendrá internet." } else { " Podrá usar internet." };
    let baja = match motor {
        Motor::Wine | Motor::Waydroid => "",
        Motor::ContenedorApple if sistema == "macos" => "\n\nLa primera vez se descargan el Linux de Debian y su núcleo.",
        _ => "\n\nLa primera vez se descarga el Linux de Debian (unos 30 MB).",
    };
    format!("{origen}\n\n{que}{red}{baja}\n\nÁbrelo solo si confías en quien lo hizo. ¿Lo abres?")
}

/// Añade texto sin pasar del tope (corta por un carácter entero). Devuelve si ya está lleno.
pub fn acumular(salida: &mut String, trozo: &str) -> bool {
    let cabe = MAX_SALIDA.saturating_sub(salida.len());
    if trozo.len() <= cabe {
        salida.push_str(trozo);
        return false;
    }
    let mut n = cabe;
    while n > 0 && !trozo.is_char_boundary(n) {
        n -= 1;
    }
    salida.push_str(&trozo[..n]);
    true
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn elf(maquina: u8) -> Vec<u8> {
        let mut b = vec![0u8; 20];
        b[..6].copy_from_slice(b"\x7fELF\x02\x01");
        b[18] = maquina;
        b
    }

    #[test]
    fn ids_de_ida_y_vuelta_y_rutas_por_sistema() {
        for m in MOTORES {
            assert_eq!(Motor::de(m.id()), Some(m));
        }
        assert_eq!(Motor::de("rm"), None);
        assert!(Motor::ContenedorApple.rutas("linux").is_empty());
        assert!(Motor::Waydroid.rutas("macos").is_empty());
        assert_eq!(buscar(Motor::Podman, "linux", |p| p == Path::new("/usr/local/bin/podman")), Some("/usr/local/bin/podman".into()));
        assert_eq!(buscar(Motor::Wine, "windows", |_| true), None);
    }

    #[test]
    fn el_nombre_nunca_sale_de_la_carpeta_ni_parece_una_opcion() {
        assert_eq!(nombre_limpio("../../etc/passwd"), "passwd");
        assert_eq!(nombre_limpio("C:\\a\\Juego.exe"), "Juego.exe");
        assert_eq!(nombre_limpio("--rm.sh"), "rm.sh");
        assert_eq!(nombre_limpio("..") , "programa");
        assert_eq!(nombre_limpio("a$(x);b\".sh"), "a_(x)_b_.sh");
        assert_eq!(nombre_limpio("canción ñ.exe"), "canción ñ.exe");
        assert!(nombre_limpio(&format!("{}.exe", "a".repeat(400))).ends_with(".exe"));
    }

    #[test]
    fn contenedor_solo_ve_su_carpeta_y_va_sin_red_donde_se_puede() {
        let o = ordenes(Motor::Podman, "/x/1", "p q", &elf(0x3e)).unwrap();
        assert_eq!(o.len(), 1);
        assert_eq!(o[0].iter().filter(|a| *a == "-v").count(), 1);
        assert!(o[0].contains(&"/x/1:/host".to_string()));
        assert!(o[0].windows(2).any(|w| w == ["--network", "none"]));
        assert!(o[0].windows(2).any(|w| w == ["--platform", "linux/amd64"]));
        assert_eq!(o[0].last().unwrap(), "p q");
        let a = ordenes(Motor::ContenedorApple, "/x/1", "p", &elf(0xb7)).unwrap();
        assert_eq!(a[0][..2], ["system".to_string(), "start".to_string()]);
        assert!(!a[1].contains(&"--network".to_string()));
        assert!(aviso(Motor::ContenedorApple, "p", "macos").contains("Podrá usar internet"));
        assert!(aviso(Motor::Podman, "p", "linux").contains("No tendrá internet"));
    }

    #[test]
    fn cada_motor_rechaza_lo_que_no_es_suyo() {
        assert!(ordenes(Motor::Podman, "/x", "a.exe", b"MZ....").is_err());
        assert!(ordenes(Motor::Wine, "/x", "a.exe", &elf(0x3e)).is_err());
        assert!(ordenes(Motor::Wine, "/x", "a.exe", b"MZ..").is_ok());
        assert_eq!(ordenes(Motor::Wine, "/x", "a.MSI", b"\xd0\xcf").unwrap()[0][0], "msiexec");
        assert!(ordenes(Motor::Waydroid, "/x", "a.apk", b"no").is_err());
        assert_eq!(ordenes(Motor::Waydroid, "/x/", "a.apk", b"PK\x03\x04").unwrap()[0], ["app", "install", "/x/a.apk"]);
        assert!(ordenes(Motor::Docker, "/x", "g", b"#!/bin/sh\n").is_ok());
    }

    #[test]
    fn wine_avisa_de_que_no_aisla() {
        assert!(!Motor::Wine.aislado());
        assert!(aviso(Motor::Wine, "a.exe", "macos").contains("No lo aísla"));
    }

    #[test]
    fn la_salida_tiene_tope_y_no_parte_letras() {
        let mut s = "a".repeat(MAX_SALIDA - 1);
        assert!(acumular(&mut s, "ñandú"));
        assert_eq!(s.len(), MAX_SALIDA - 1);
        let mut t = String::new();
        assert!(!acumular(&mut t, "hola"));
    }
}
