// ═══════════════════════════════════════════════════════════════════════════
// archivos_abiertos_logica — lo puro de «Abrir con StarSeed OS» (ABR1223, 2026-12-23).
// Contrato: architecture/abrir-con-starseed-os-1223.md. Solo std: se prueba en cualquier sistema.
// ---------------------------------------------------------------------------
//   · qué argumentos del programa son archivos y cuáles opciones o enlaces;
//   · `file://…` → ruta (macOS e iOS entregan los archivos así);
//   · el buzón: un archivo de texto con una ruta por línea, codificada (una ruta puede llevar saltos de
//     línea). Lo escriben un segundo proceso de la app (escritorio) y Kotlin (Android);
//   · los textos que se escriben en el escritorio de Linux y en el registro de Windows.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

/// Lo que lee la persona en el menú del botón derecho, igual en todos los sistemas.
pub const ROTULO: &str = "Abrir con StarSeed OS";
/// La pantalla de la app que recibe los archivos.
pub const RUTA_ABRIR: &str = "/abrir-con";
/// Archivos que se atienden a la vez como mucho (seleccionar mil y pulsar no debe tumbar la app).
pub const MAX_ARCHIVOS: usize = 50;
const MAX_BUZON_BYTES: usize = 512 * 1024;

fn hex(b: u8) -> Option<u8> {
    (b as char).to_digit(16).map(|d| d as u8)
}

/// Deshace `%XX`. Un `%` suelto se deja tal cual. None si el resultado no es UTF-8.
pub fn descodificar(texto: &str) -> Option<String> {
    let b = texto.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let (Some(a), Some(c)) = (hex(b[i + 1]), hex(b[i + 2])) {
                out.push(a * 16 + c);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8(out).ok()
}

/// Codifica una ruta para una línea del buzón: `%`, los caracteres de control y los espacios de los bordes.
pub fn codificar(ruta: &str) -> String {
    let mut out = String::with_capacity(ruta.len());
    for c in ruta.chars() {
        if c == '%' || c == ' ' || (c as u32) < 0x20 || c as u32 == 0x7f {
            out.push_str(&format!("%{:02X}", c as u32));
        } else {
            out.push(c);
        }
    }
    out
}

/// Lo que se guarda en el buzón para estas rutas.
pub fn escribir_buzon<S: AsRef<str>>(rutas: &[S]) -> String {
    rutas.iter().take(MAX_ARCHIVOS).map(|r| codificar(r.as_ref()) + "\n").collect()
}

/// Las rutas de un buzón (sin vacías ni relativas).
pub fn leer_buzon(texto: &str) -> Vec<String> {
    if texto.len() > MAX_BUZON_BYTES {
        return Vec::new();
    }
    texto.lines().filter(|l| !l.trim().is_empty()).filter_map(|l| descodificar(l.trim())).filter(|r| es_absoluta(r)).take(MAX_ARCHIVOS).collect()
}

/// Absoluta en Unix (`/…`) o en Windows (`C:\…`, `C:/…`, `\\servidor\…`).
pub fn es_absoluta(ruta: &str) -> bool {
    let b = ruta.as_bytes();
    ruta.starts_with('/') || ruta.starts_with("\\\\") || (b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/'))
}

/// `file:///ruta%20con%20espacios` → ruta. Solo archivos de ESTE aparato.
pub fn ruta_de_file_url(url: &str) -> Option<String> {
    let t = url.trim();
    if !t.get(..7)?.eq_ignore_ascii_case("file://") {
        return None;
    }
    let resto = t[7..].split(['?', '#']).next().unwrap_or("");
    let resto = resto.strip_prefix("localhost").unwrap_or(resto);
    if !resto.starts_with('/') {
        return None;
    }
    let ruta = descodificar(resto)?;
    if ruta.contains('\0') {
        return None;
    }
    // `file:///C:/x` → `C:/x`.
    let b = ruta.as_bytes();
    if b.len() >= 4 && b[1].is_ascii_alphabetic() && b[2] == b':' && b[3] == b'/' {
        return Some(ruta[1..].to_string());
    }
    Some(ruta)
}

/// ¿`starseed://…`, `https://…`? Un disco de Windows (`C:\`) no lo es: el esquema lleva dos letras o más.
fn es_enlace(a: &str) -> bool {
    match a.find("://") {
        Some(i) => i >= 2 && a[..i].chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.')),
        None => false,
    }
}

/// Rutas absolutas que piden los argumentos (sin mirar el disco): ni opciones (`--segundo-plano`) ni enlaces.
pub fn rutas_de_argumentos<S: AsRef<str>>(args: impl IntoIterator<Item = S>, carpeta_actual: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for a in args {
        let a = a.as_ref();
        if a.trim().is_empty() || a.starts_with('-') {
            continue;
        }
        let ruta = if let Some(r) = ruta_de_file_url(a) {
            r
        } else if es_enlace(a) {
            continue;
        } else if es_absoluta(a) {
            a.to_string()
        } else if es_absoluta(carpeta_actual) {
            let sep = if carpeta_actual.contains('\\') { '\\' } else { '/' };
            format!("{}{sep}{a}", carpeta_actual.trim_end_matches(['/', '\\']))
        } else {
            continue;
        };
        if !out.contains(&ruta) {
            out.push(ruta);
        }
        if out.len() >= MAX_ARCHIVOS {
            break;
        }
    }
    out
}

/// Nombre para enseñar (la última parte de la ruta).
pub fn nombre_de(ruta: &str) -> String {
    ruta.rsplit(['/', '\\']).find(|p| !p.is_empty()).unwrap_or("archivo").to_string()
}

// ── Linux ──────────────────────────────────────────────────────────────────

pub const LINUX_DESKTOP: &str = "applications/starseed-os-abrir.desktop";
pub const LINUX_KDE: &str = "kio/servicemenus/starseed-os-abrir.desktop";
pub const LINUX_NEMO: &str = "nemo/actions/starseed-os-abrir.nemo_action";
pub const LINUX_NAUTILUS: &str = "nautilus/scripts/Abrir con StarSeed OS";

/// Tipos que se pueden declarar. Los gestores de archivos con GIO (GNOME, Cinnamon, Xfce…) no heredan de
/// `application/octet-stream`: cada tipo tiene que ir por su nombre. Cuáles se declaran de verdad lo decide
/// [`tipos_seguros`].
pub const TIPOS_LINUX: &[&str] = &[
    "application/octet-stream", "text/plain", "text/markdown", "text/html", "text/csv", "application/json", "application/xml",
    "application/pdf", "application/epub+zip", "application/zip", "application/gzip", "application/x-tar",
    "application/x-7z-compressed", "application/vnd.rar", "application/rtf", "application/msword", "application/vnd.ms-excel",
    "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/vnd.oasis.opendocument.text",
    "application/vnd.oasis.opendocument.spreadsheet", "application/vnd.oasis.opendocument.presentation",
    "application/x-ms-dos-executable", "application/vnd.microsoft.portable-executable", "application/x-msi",
    "application/x-apple-diskimage", "application/vnd.android.package-archive", "application/x-iso9660-image",
    // Sistemas enteros (.iso, .img, .qcow2): los nombres nuevos y los viejos de la base de freedesktop.
    "application/vnd.efi.iso", "application/x-cd-image", "application/vnd.efi.img", "application/x-raw-disk-image", "application/x-qemu-disk",
    // Discos y máquinas de VirtualBox, VMware y Hyper-V (.vdi, .vhd, .ova).
    "application/x-vdi-disk", "application/x-vhd-disk", "application/ovf",
    "application/vnd.debian.binary-package", "application/x-rpm", "image/png", "image/jpeg", "image/gif", "image/webp",
    "image/avif", "image/bmp", "image/svg+xml", "image/heif", "image/tiff", "image/vnd.adobe.photoshop", "video/mp4",
    "video/webm", "video/quicktime", "video/x-matroska", "video/x-msvideo", "video/ogg", "audio/mpeg", "audio/x-wav",
    "audio/ogg", "audio/flac", "audio/mp4", "audio/aac", "model/gltf-binary", "model/gltf+json", "model/stl", "model/obj",
];

/// Tipo del que desciende otro en la base de freedesktop (solo los de [`TIPOS_LINUX`] que tienen un padre con programa).
fn padre_linux(tipo: &str) -> Option<&'static str> {
    match tipo {
        "text/plain" => None,
        "application/json" | "application/xml" | "image/svg+xml" | "model/gltf+json" | "model/obj" | "application/rtf" => Some("text/plain"),
        t if t.starts_with("text/") => Some("text/plain"),
        "application/epub+zip" | "application/vnd.android.package-archive" => Some("application/zip"),
        "application/ovf" => Some("application/x-tar"),
        t if t.contains("openxmlformats") || t.contains("opendocument") => Some("application/zip"),
        _ => None,
    }
}

/// Un mismo archivo .iso o .img tiene varios nombres según la versión de la base de freedesktop (unos son alias de otros):
/// si otro programa abre cualquiera de ellos, StarSeed OS no declara ninguno. VirtualBox declara los suyos por el alias.
const MISMO_ARCHIVO: &[&[&str]] = &[
    &[
        "application/x-iso9660-image", "application/vnd.efi.iso", "application/x-cd-image", "application/vnd.efi.img",
        "application/x-raw-disk-image",
    ],
    &["application/x-vdi-disk", "application/x-virtualbox-vdi"],
    &["application/x-vhd-disk", "application/x-virtualbox-vhd"],
    &["application/ovf", "application/x-virtualbox-ova"],
];

/// Lee un grupo de `mimeapps.list` o `mimeinfo.cache`: (tipo, lanzadores).
pub fn leer_asociaciones(texto: &str, grupo: &str) -> Vec<(String, Vec<String>)> {
    let mut dentro = false;
    let mut out = Vec::new();
    for l in texto.lines().map(str::trim) {
        if l.starts_with('[') {
            dentro = l.trim_matches(['[', ']']) == grupo;
        } else if let (true, Some((tipo, apps))) = (dentro && !l.starts_with('#'), l.split_once('=')) {
            let apps = apps.split(';').map(str::trim).filter(|a| !a.is_empty()).map(String::from).collect();
            out.push((tipo.trim().to_string(), apps));
        }
    }
    out
}

/// Tipos que se declaran sin quitarle el sitio a ningún programa. La carpeta de la persona pesa más que la del sistema:
/// declarar un tipo que otro programa abre y que no tiene uno fijado pondría StarSeed OS POR DEFECTO (comprobado con
/// `gio mime`, 23-12). Se declara si hay uno fijado o si aquí nadie lo abre, ni a él ni a su tipo padre.
pub fn tipos_seguros(fijado: impl Fn(&str) -> bool, lo_abre_otro: impl Fn(&str) -> bool) -> Vec<&'static str> {
    let ocupado = |t: &str| fijado(t) || lo_abre_otro(t);
    let alias_ocupado = |t: &str| MISMO_ARCHIVO.iter().any(|g| g.contains(&t) && g.iter().any(|x| ocupado(x)));
    TIPOS_LINUX
        .iter()
        .copied()
        .filter(|t| fijado(t) || !(ocupado(t) || padre_linux(t).is_some_and(ocupado) || alias_ocupado(t)))
        .collect()
}

/// `Exec=` de un lanzador: entre comillas y con lo especial escapado; `%` se duplica (es el signo de los campos).
fn exec_lanzador(programa: &str) -> String {
    let mut s = String::from("\"");
    for c in programa.chars() {
        match c {
            '"' | '`' | '$' | '\\' => {
                // El valor pasa por dos lecturas (la del archivo .desktop y la de Exec): la barra va doble.
                s.push_str("\\\\");
                if c == '\\' {
                    s.push_str("\\\\");
                } else {
                    s.push(c);
                }
            }
            '%' => s.push_str("%%"),
            _ => s.push(c),
        }
    }
    s.push('"');
    s
}

/// Lanzador para «Abrir con…»: no sale en el menú de aplicaciones (NoDisplay) y nunca se pone por defecto.
pub fn desktop_abrir(programa: &str, tipos: &[&str]) -> String {
    format!(
        "[Desktop Entry]\nType=Application\nVersion=1.0\nName={ROTULO}\nComment=Ver, convertir, guardar en tu Biblioteca o compartir este archivo\n\
Exec={} %F\nIcon=starseed-os\nTerminal=false\nNoDisplay=true\nStartupNotify=true\nMimeType={};\n",
        exec_lanzador(programa),
        tipos.join(";")
    )
}

/// Menú del botón derecho de Dolphin (KDE Plasma 5.85 o posterior).
pub fn menu_kde(programa: &str) -> String {
    format!(
        "[Desktop Entry]\nType=Service\nMimeType=application/octet-stream;all/allfiles;\nActions=abrirStarSeed;\nX-KDE-Priority=TopLevel\n\n\
[Desktop Action abrirStarSeed]\nName={ROTULO}\nIcon=starseed-os\nExec={} %F\n",
        exec_lanzador(programa)
    )
}

/// Acción del botón derecho de Nemo (Linux Mint).
pub fn accion_nemo(programa: &str) -> String {
    format!(
        "[Nemo Action]\nName={ROTULO}\nComment=Ver, convertir, guardar en tu Biblioteca o compartir\nExec={} %F\nIcon-Name=starseed-os\nSelection=notnone\nExtensions=nodirs;\nQuote=double\n",
        exec_lanzador(programa)
    )
}

/// Guion de Nautilus (GNOME): sale en botón derecho › Scripts.
pub fn guion_nautilus(programa: &str) -> String {
    let entre_comillas = format!("'{}'", programa.replace('\'', "'\\''"));
    format!("#!/bin/sh\n# Lo escribe StarSeed OS (Abrir con StarSeed OS).\nexec {entre_comillas} \"$@\"\n")
}

/// Todo lo que se escribe en Linux: (ruta relativa a la carpeta de datos, texto, ejecutable).
pub fn archivos_linux(programa: &str, tipos: &[&str]) -> Vec<(&'static str, String, bool)> {
    vec![
        (LINUX_DESKTOP, desktop_abrir(programa, tipos), false),
        // KDE solo ejecuta los menús propios de la persona si el archivo es ejecutable.
        (LINUX_KDE, menu_kde(programa), true),
        (LINUX_NEMO, accion_nemo(programa), false),
        (LINUX_NAUTILUS, guion_nautilus(programa), true),
    ]
}

// ── Windows ────────────────────────────────────────────────────────────────

/// Clave del menú del botón derecho para CUALQUIER archivo (de la persona, sin administrador).
pub const WIN_MENU: &str = r"Software\Classes\*\shell\StarSeedOS";

/// Clave con la que Windows ofrece el programa en «Abrir con». None si el ejecutable no acaba en `.exe`.
pub fn win_aplicacion(exe: &str) -> Option<String> {
    let n = nombre_de(exe);
    n.to_ascii_lowercase().ends_with(".exe").then(|| format!(r"Software\Classes\Applications\{n}"))
}

/// Valores que se escriben en HKEY_CURRENT_USER: (clave, nombre del valor, texto). Nombre vacío = predeterminado.
pub fn valores_windows(exe: &str) -> Vec<(String, &'static str, String)> {
    let orden = format!("\"{exe}\" \"%1\"");
    let icono = format!("\"{exe}\",0");
    let mut v = vec![
        (WIN_MENU.to_string(), "", ROTULO.to_string()),
        (WIN_MENU.to_string(), "Icon", icono.clone()),
        (format!(r"{WIN_MENU}\command"), "", orden.clone()),
    ];
    if let Some(app) = win_aplicacion(exe) {
        v.push((app.clone(), "FriendlyAppName", "StarSeed OS".to_string()));
        v.push((format!(r"{app}\DefaultIcon"), "", icono));
        v.push((format!(r"{app}\shell\open\command"), "", orden));
    }
    v
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn los_argumentos_que_son_archivos_y_los_que_no() {
        let args = ["--segundo-plano", "/casa/a b.psd", "starseed://malla/internet-gratuito", "file:///casa/%C3%B1.txt", "notas.md", "/casa/a b.psd", ""];
        assert_eq!(rutas_de_argumentos(args, "/casa/docs"), ["/casa/a b.psd", "/casa/ñ.txt", "/casa/docs/notas.md"]);
        assert_eq!(rutas_de_argumentos([r"C:\Mis cosas\plano.dwg"], ""), [r"C:\Mis cosas\plano.dwg"]);
        assert_eq!(rutas_de_argumentos(["plano.dwg"], r"C:\Mis cosas\"), [r"C:\Mis cosas\plano.dwg"]);
        assert!(rutas_de_argumentos(["suelto.txt"], "").is_empty());
        assert_eq!(rutas_de_argumentos((0..200).map(|i| format!("/x/{i}")), "/").len(), MAX_ARCHIVOS);
    }

    #[test]
    fn file_url_solo_de_este_aparato() {
        assert_eq!(ruta_de_file_url("file:///Users/m/Mi%20foto.heic").as_deref(), Some("/Users/m/Mi foto.heic"));
        assert_eq!(ruta_de_file_url("FILE://localhost/a").as_deref(), Some("/a"));
        assert_eq!(ruta_de_file_url("file:///C:/x/y.txt").as_deref(), Some("C:/x/y.txt"));
        for malo in ["file://otro-equipo/a", "https://x/a", "file:///a%00b", "", "ñandú://x", "file:"] {
            assert_eq!(ruta_de_file_url(malo), None, "{malo}");
        }
    }

    #[test]
    fn el_buzon_devuelve_lo_mismo_que_se_guardo() {
        let rutas = ["/a/con espacio.txt", "/a/100%/ñ.txt", "/a/dos\nlineas", r"C:\x\y.txt", " relativa"];
        assert_eq!(leer_buzon(&escribir_buzon(&rutas)), &rutas[..4]);
        assert!(leer_buzon("relativa.txt\n\n").is_empty());
        assert_eq!(descodificar("100%").as_deref(), Some("100%"));
        assert_eq!(descodificar("%41").as_deref(), Some("A"));
    }

    #[test]
    fn linux_ofrece_cualquier_archivo_sin_ponerse_por_defecto() {
        let d = desktop_abrir("/opt/Star Seed/100%.AppImage", &["application/pdf", "image/png"]);
        assert!(d.contains("Name=Abrir con StarSeed OS\n") && d.contains("NoDisplay=true"));
        assert!(d.contains("Exec=\"/opt/Star Seed/100%%.AppImage\" %F\n"), "{d}");
        assert!(d.contains("MimeType=application/pdf;image/png;\n") && !d.contains("Default"));
        assert!(menu_kde("/x").contains("all/allfiles;") && accion_nemo("/x").contains("Extensions=nodirs;"));
        assert!(guion_nautilus("/a/b'c").contains(r"exec '/a/b'\''c' "));
        assert_eq!(archivos_linux("/x", &[]).iter().filter(|(_, _, ej)| *ej).count(), 2);
    }

    #[test]
    fn linux_no_le_quita_el_sitio_a_ningun_programa() {
        // PDF: lo abre otro y no hay uno fijado. PNG: hay uno fijado. PSD: nadie. JSON: lo abre el editor de texto (padre).
        let t = tipos_seguros(|t| t == "image/png", |t| ["application/pdf", "image/png", "text/plain"].contains(&t));
        assert!(t.contains(&"image/png") && t.contains(&"image/vnd.adobe.photoshop") && t.contains(&"application/x-msi"));
        for no in ["application/pdf", "text/plain", "application/json", "text/markdown"] {
            assert!(!t.contains(&no), "{no}");
        }
        assert_eq!(tipos_seguros(|_| false, |_| false).len(), TIPOS_LINUX.len());
        assert!(tipos_seguros(|_| false, |_| true).is_empty());
        // Discos (.iso, .img): basta con que otro abra uno de sus nombres; .qcow2 va aparte.
        let t = tipos_seguros(|_| false, |t| t == "application/x-cd-image");
        assert!(t.contains(&"application/x-qemu-disk") && !MISMO_ARCHIVO[0].iter().any(|d| t.contains(d)));
        // Con VirtualBox instalado, sus discos siguen siendo suyos; un .ova es un .tar y lo abre el gestor de archivos comprimidos.
        let t = tipos_seguros(|_| false, |t| t == "application/x-virtualbox-vdi" || t == "application/x-tar");
        assert!(t.contains(&"application/x-vhd-disk") && !t.contains(&"application/x-vdi-disk") && !t.contains(&"application/ovf"));
    }

    #[test]
    fn lee_solo_el_grupo_pedido() {
        let m = "[Added Associations]\nimage/png=gimp.desktop;\n[Default Applications]\n#a=b\napplication/pdf = evince.desktop; okular.desktop;\n";
        assert_eq!(leer_asociaciones(m, "Default Applications"), [("application/pdf".to_string(), vec!["evince.desktop".to_string(), "okular.desktop".to_string()])]);
        assert_eq!(leer_asociaciones(m, "Added Associations").len(), 1);
        assert!(leer_asociaciones("", "MIME Cache").is_empty());
    }

    #[test]
    fn windows_escribe_el_menu_y_abrir_con_en_la_cuenta_de_la_persona() {
        let v = valores_windows(r"C:\Program Files\StarSeed OS\starseed-native.exe");
        assert!(v.contains(&(WIN_MENU.into(), "", ROTULO.into())));
        assert!(v.iter().any(|(c, _, t)| c.ends_with(r"StarSeedOS\command") && t == "\"C:\\Program Files\\StarSeed OS\\starseed-native.exe\" \"%1\""));
        assert!(v.iter().any(|(c, _, _)| c.ends_with(r"Applications\starseed-native.exe\shell\open\command")));
        assert!(v.iter().all(|(c, _, _)| c.starts_with(r"Software\Classes\")));
        assert_eq!(win_aplicacion("/usr/bin/starseed"), None);
    }

    #[test]
    fn nombres() {
        assert_eq!(nombre_de(r"C:\a\b.txt"), "b.txt");
        assert_eq!(nombre_de("/a/b/"), "b");
        assert_eq!(nombre_de("/"), "archivo");
    }
}
