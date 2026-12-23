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
    Qemu,
    Boxcraft,
}

pub const MOTORES: [Motor; 8] = [
    Motor::ContenedorApple,
    Motor::ContenedorWindows,
    Motor::Podman,
    Motor::Docker,
    Motor::Wine,
    Motor::Waydroid,
    Motor::Qemu,
    Motor::Boxcraft,
];

impl Motor {
    pub fn id(self) -> &'static str {
        match self {
            Motor::ContenedorApple => "contenedor-apple",
            Motor::ContenedorWindows => "contenedor-windows",
            Motor::Podman => "podman",
            Motor::Docker => "docker",
            Motor::Wine => "wine",
            Motor::Waydroid => "waydroid",
            Motor::Qemu => "qemu",
            Motor::Boxcraft => "boxcraft",
        }
    }

    pub fn de(id: &str) -> Option<Motor> {
        MOTORES.into_iter().find(|m| m.id() == id)
    }

    /// Rutas fijas donde se instala, por sistema («~/» es la carpeta personal). Vacío = ese motor no existe en ese
    /// sistema.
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
            (Motor::Qemu, "macos") => &["/opt/homebrew/bin/qemu-system-x86_64", "/usr/local/bin/qemu-system-x86_64"],
            (Motor::Qemu, "linux") => &["/usr/bin/qemu-system-x86_64", "/usr/local/bin/qemu-system-x86_64"],
            (Motor::Qemu, "windows") => &["C:\\Program Files\\qemu\\qemu-system-x86_64.exe"],
            // Las de `~/.cargo` son las de quien lo compila: BoxCraft aún no publica instaladores.
            (Motor::Boxcraft, "macos") => &["/Applications/BoxCraft.app/Contents/MacOS/boxcraft", "~/.cargo/bin/boxcraft"],
            (Motor::Boxcraft, "linux") => &["/usr/bin/boxcraft", "/usr/local/bin/boxcraft", "~/.cargo/bin/boxcraft"],
            (Motor::Boxcraft, "windows") => &["C:\\Program Files\\BoxCraft\\boxcraft.exe", "~/.cargo/bin/boxcraft.exe"],
            _ => &[],
        }
    }

    /// ¿El programa queda aislado del resto del aparato?
    pub fn aislado(self) -> bool {
        !matches!(self, Motor::Wine)
    }

    /// ¿Se le corta la red al programa? `container` de Apple no documenta cómo hacerlo, así que no se promete.
    pub fn sin_red(self) -> bool {
        matches!(self, Motor::Podman | Motor::Docker | Motor::ContenedorWindows | Motor::Qemu)
    }

    /// ¿Abre el archivo donde está, en vez de una copia? Una imagen de sistema pesa varios GB: QEMU la usa solo
    /// para leer y lo que cambie dentro se descarta al cerrar; BoxCraft instala en un disco nuevo y no la toca.
    pub fn sin_copia(self) -> bool {
        matches!(self, Motor::Qemu | Motor::Boxcraft)
    }
}

/// El primer sitio donde está instalado (`casa`, la carpeta personal, y `existe` se inyectan para probarlo).
pub fn buscar(motor: Motor, sistema: &str, casa: Option<&Path>, existe: impl Fn(&Path) -> bool) -> Option<PathBuf> {
    motor
        .rutas(sistema)
        .iter()
        .filter_map(|r| match r.strip_prefix("~/") {
            Some(resto) => casa.map(|c| c.join(resto)),
            None => Some(PathBuf::from(r)),
        })
        .find(|p| existe(p))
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

const DEPENDE: &str = "Esta imagen depende de otro archivo del aparato y no se abre por seguridad.";

/// El archivo de imagen tal y como lo entiende QEMU. Lleva siempre el formato escrito: si QEMU lo adivinara, una
/// imagen podría hacerse pasar por otro formato y señalar a otros archivos del aparato.
fn unidad_qemu(ruta: &str, cabecera: &[u8]) -> Result<String, String> {
    let archivo = ruta.replace(',', ",,");
    if termina(ruta, ".iso") {
        return Ok(format!("file={archivo},format=raw,media=cdrom,readonly=on"));
    }
    if termina(ruta, ".img") {
        return Ok(format!("file={archivo},format=raw,snapshot=on"));
    }
    // Discos de VirtualBox y de Hyper-V: solo los que no dependen de otro disco.
    if termina(ruta, ".vdi") && cabecera.len() >= 80 && cabecera[64..68] == [0x7f, 0x10, 0xda, 0xbe] {
        return match cabecera[76] {
            1 | 2 => Ok(format!("file={archivo},format=vdi,snapshot=on")),
            _ => Err(DEPENDE.into()),
        };
    }
    if termina(ruta, ".vhd") && cabecera.len() >= 64 && cabecera.starts_with(b"conectix") {
        return match cabecera[63] {
            3 => Ok(format!("file={archivo},format=vpc,snapshot=on")),
            _ => Err(DEPENDE.into()),
        };
    }
    if !(termina(ruta, ".qcow2") && cabecera.len() >= 72 && cabecera.starts_with(b"QFI\xfb")) {
        return Err("QEMU solo abre imágenes de sistema (.iso, .img, .qcow2, .vdi y .vhd de tamaño variable).".into());
    }
    let base = cabecera[8..16].iter().any(|b| *b != 0);
    // Bit 2 de las características incompatibles (versión 3): los datos están en otro archivo.
    let datos_fuera = cabecera[7] >= 3 && cabecera.get(79).map_or(true, |b| b & 4 != 0);
    if base || datos_fuera {
        return Err(DEPENDE.into());
    }
    Ok(format!("file={archivo},format=qcow2,snapshot=on"))
}

/// Las órdenes que se lanzan, en orden, sin pasar nunca por una terminal: el nombre del archivo viaja siempre
/// como un argumento suelto. `carpeta` es la de intercambio de ESTA apertura, lo único que ve el contenedor.
/// Con los motores `sin_copia`, `nombre` es la ruta completa del archivo.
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
        Motor::Qemu => {
            let unidad = unidad_qemu(nombre, cabecera)?;
            // Prueba la aceleración de cada sistema y, si no la hay, emula el procesador.
            Ok(vec![s(&[
                "-name", "StarSeed OS", "-machine", "q35", "-accel", "kvm", "-accel", "hvf", "-accel",
                "whpx,kernel-irqchip=off", "-accel", "tcg", "-cpu", "max", "-m", "2048", "-nic", "none", "-usb",
                "-device", "usb-tablet", "-drive", &unidad,
            ])])
        }
        // Ninguna de las dos órdenes arranca nada: abren la ventana de BoxCraft con la propuesta para que la persona decida.
        Motor::Boxcraft if termina(nombre, ".iso") => Ok(vec![s(&["--iso", nombre])]),
        Motor::Boxcraft if termina(nombre, ".ova") || termina(nombre, ".ovf") => Ok(vec![s(&["--inspect", nombre])]),
        Motor::Boxcraft => Err("BoxCraft recibe desde aquí instaladores (.iso) y máquinas exportadas (.ova y .ovf).".into()),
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
        Motor::Qemu => "El sistema de la imagen arranca en un ordenador simulado, sin ver tus archivos. La imagen no se modifica: lo que hagas dentro se pierde al cerrar la ventana.",
        Motor::Boxcraft => "BoxCraft te enseña qué contiene y no arranca nada hasta que tú lo digas. Lo que instales se guarda en una máquina virtual tuya, y tu archivo no se modifica.",
        _ => "El programa corre en un Linux aparte y solo ve una copia de este archivo.",
    };
    let red = match motor {
        Motor::Boxcraft => " Empieza sin internet: lo activas tú en BoxCraft.",
        _ if motor.sin_red() => " No tendrá internet.",
        _ => " Podrá usar internet.",
    };
    let baja = match motor {
        Motor::Wine | Motor::Waydroid | Motor::Qemu | Motor::Boxcraft => "",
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
        assert_eq!(buscar(Motor::Podman, "linux", None, |p| p == Path::new("/usr/local/bin/podman")), Some("/usr/local/bin/podman".into()));
        assert_eq!(buscar(Motor::Wine, "windows", None, |_| true), None);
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
    fn qemu_arranca_la_imagen_sin_red_sin_tocarla_y_sin_adivinar_el_formato() {
        let o = ordenes(Motor::Qemu, "/x", "/iso/a, b.iso", b"").unwrap();
        assert_eq!(o[0].last().unwrap(), "file=/iso/a,, b.iso,format=raw,media=cdrom,readonly=on");
        assert!(o[0].windows(2).any(|w| w == ["-nic", "none"]));
        assert!(ordenes(Motor::Qemu, "/x", "/d.IMG", b"").unwrap()[0].last().unwrap().ends_with("format=raw,snapshot=on"));
        assert!(ordenes(Motor::Qemu, "/x", "/a.exe", b"MZ").is_err());
        assert!(Motor::Qemu.sin_copia() && !Motor::Podman.sin_copia());
        assert!(aviso(Motor::Qemu, "a.iso", "macos").contains("No tendrá internet"));
    }

    #[test]
    fn qemu_rechaza_un_qcow2_que_senala_a_otro_archivo() {
        let mut q = vec![0u8; 80];
        q[..8].copy_from_slice(b"QFI\xfb\0\0\0\x03");
        let abre = |b: &[u8]| ordenes(Motor::Qemu, "/x", "/d.qcow2", b);
        assert!(abre(&q).unwrap()[0].last().unwrap().ends_with("format=qcow2,snapshot=on"));
        assert!(abre(&q[..75]).is_err());
        assert!(abre(b"otra cosa").is_err());
        let mut base = q.clone();
        base[14] = 2;
        assert!(abre(&base).is_err());
        q[79] = 4;
        assert!(abre(&q).is_err());
    }

    #[test]
    fn qemu_abre_discos_de_virtualbox_y_hyper_v_que_no_dependen_de_otro() {
        let mut vdi = vec![0u8; 80];
        vdi[64..68].copy_from_slice(&[0x7f, 0x10, 0xda, 0xbe]);
        vdi[76] = 1;
        assert!(ordenes(Motor::Qemu, "/x", "/d.vdi", &vdi).unwrap()[0].last().unwrap().ends_with("format=vdi,snapshot=on"));
        vdi[76] = 4;
        assert!(ordenes(Motor::Qemu, "/x", "/d.vdi", &vdi).is_err());
        let mut vhd = vec![0u8; 80];
        vhd[..8].copy_from_slice(b"conectix");
        vhd[63] = 3;
        assert!(ordenes(Motor::Qemu, "/x", "/d.vhd", &vhd).unwrap()[0].last().unwrap().ends_with("format=vpc,snapshot=on"));
        vhd[63] = 4;
        assert!(ordenes(Motor::Qemu, "/x", "/d.vhd", &vhd).is_err());
    }

    #[test]
    fn boxcraft_ensena_el_archivo_y_se_encuentra_tambien_si_se_compilo() {
        assert_eq!(ordenes(Motor::Boxcraft, "/x", "/a b.iso", b"").unwrap()[0], ["--iso", "/a b.iso"]);
        assert_eq!(ordenes(Motor::Boxcraft, "/x", "/m.OVA", b"").unwrap()[0], ["--inspect", "/m.OVA"]);
        assert!(ordenes(Motor::Boxcraft, "/x", "/d.qcow2", b"").is_err());
        assert!(Motor::Boxcraft.sin_copia());
        let aqui = Path::new("/home/ana/.cargo/bin/boxcraft");
        assert_eq!(buscar(Motor::Boxcraft, "linux", Some(Path::new("/home/ana")), |p| p == aqui), Some(aqui.into()));
        assert_eq!(buscar(Motor::Boxcraft, "linux", None, |p| p == aqui), None);
        assert!(aviso(Motor::Boxcraft, "a.iso", "linux").contains("Empieza sin internet"));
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
