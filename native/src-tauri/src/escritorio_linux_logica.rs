// ═══════════════════════════════════════════════════════════════════════════
// escritorio_linux_logica — decisiones puras de la integración de escritorio
// en Linux (LNX1128A · 2026-11-29). Solo std: se prueba con
//   bash scripts/ci/probar-logica-rust.sh native/src-tauri/src/escritorio_linux_logica.rs
// ---------------------------------------------------------------------------
// Qué decide esta lógica (sin tocar el sistema):
//   · el contenido exacto del `.desktop`: qué se añade y qué NO se pisa si la
//     persona ya lo editó (solo se corrige una ruta `Exec` que ya no existe);
//   · dónde van los iconos de hicolor y cómo se lanza el AppImage o el binario;
//   · si tras actualizar la app debe abrir ventana o seguir en segundo plano
//     (nunca hereda `--segundo-plano` a ciegas);
//   · la marca que sobrevive al reinicio y el aviso «se actualizó a la X».
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

/// Nombre visible de la app (menú, panel y conmutador).
pub const NOMBRE_APP: &str = "StarSeed OS";
/// Clase de ventana estable: se fija en GTK y se escribe en `StartupWMClass`.
pub const CLASE_WM: &str = "starseed-os";
/// Archivo `.desktop` que instala la app (idempotente).
pub const ARCHIVO_DESKTOP: &str = "starseed-os.desktop";
/// Nombre que le pone el empaquetador de Tauri al `.desktop` del .deb/.rpm.
pub const DESKTOP_DEL_PAQUETE: &str = "StarSeed OS.desktop";
/// Contenido mínimo que oculta la entrada duplicada del paquete en el menú.
pub const CONTENIDO_OCULTO: &str =
    "[Desktop Entry]\nType=Application\nName=StarSeed OS\nHidden=true\nNoDisplay=true\n";
/// Nombre del icono (sin extensión) que busca el `.desktop`.
pub const NOMBRE_ICONO: &str = "starseed-os";

/// Datos mínimos para escribir la entrada de escritorio.
pub struct DatosDesktop<'a> {
    /// Línea `Exec` completa, con `%U` (p. ej. `"/home/x/StarSeed OS.AppImage" %U`).
    pub exec: &'a str,
    pub nombre: &'a str,
    pub icono: &'a str,
    pub clase_wm: &'a str,
}

/// Ruta del `.desktop` del usuario (sin sudo).
pub fn ruta_desktop(casa: &str) -> String {
    format!("{casa}/.local/share/applications/{ARCHIVO_DESKTOP}")
}

/// Ruta del icono en el tema hicolor del usuario.
pub fn ruta_icono(casa: &str, tamano: u32) -> String {
    format!("{casa}/.local/share/icons/hicolor/{tamano}x{tamano}/apps/{NOMBRE_ICONO}.png")
}

/// ¿Hay que ocultar la entrada del paquete? Solo si existe en el sistema y la
/// persona no tiene ya una propia con ese mismo nombre (esa no se pisa nunca).
pub fn debe_ocultar_paquete(existe_en_sistema: bool, existe_del_usuario: bool) -> bool {
    existe_en_sistema && !existe_del_usuario
}

/// Iconos del paquete que se instalan y su tamaño real en píxeles.
pub const ICONOS: [(&str, u32); 3] = [
    ("32x32.png", 32),
    ("128x128.png", 128),
    ("128x128@2x.png", 256),
];

/// Qué hacer al volver tras aplicar una actualización.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reapertura {
    /// Enseñar la ventana principal.
    Mostrar,
    /// Seguir en segundo plano (bandeja) y avisar de la versión.
    SegundoPlano,
}

/// Marca que se escribe antes de reiniciar y se lee al volver.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarcaReinicio {
    pub mostrar: bool,
    pub version: String,
}

impl Default for MarcaReinicio {
    fn default() -> Self {
        Self { mostrar: true, version: String::new() }
    }
}

// ─────────────────────────── Lanzamiento ───────────────────────────

/// Línea `Exec` para el `.desktop`. En AppImage manda `$APPIMAGE` (la ruta que
/// la persona ve y puede mover); si no, el binario real. Entrecomilla lo que
/// lleve espacios o caracteres que el formato de escritorio interpreta.
pub fn exec_de_lanzamiento(appimage: Option<&str>, exe: &str) -> String {
    let ruta = match appimage {
        Some(a) if !a.trim().is_empty() => a.trim(),
        _ => exe.trim(),
    };
    let necesita_comillas = ruta.chars().any(|c| {
        c.is_whitespace() || matches!(c, '"' | '\'' | '\\' | '$' | '`' | ';' | '&' | '|' | '<' | '>')
    });
    let ruta = if necesita_comillas {
        let escapada = ruta
            .replace('\\', "\\\\")
            .replace('"', "\\\"")
            .replace('`', "\\`")
            .replace('$', "\\$");
        format!("\"{escapada}\"")
    } else {
        ruta.to_string()
    };
    format!("{ruta} %U")
}

/// Extrae la ruta (primer argumento) de una línea `Exec=` ya existente.
pub fn ruta_de_exec(linea: &str) -> Option<String> {
    let valor = linea.trim().strip_prefix("Exec=")?.trim();
    if valor.is_empty() {
        return None;
    }
    if let Some(resto) = valor.strip_prefix('"') {
        let mut salida = String::new();
        let mut escapado = false;
        for c in resto.chars() {
            if escapado {
                salida.push(c);
                escapado = false;
            } else if c == '\\' {
                escapado = true;
            } else if c == '"' {
                return Some(salida);
            } else {
                salida.push(c);
            }
        }
        return Some(salida);
    }
    Some(valor.split_whitespace().next().unwrap_or(valor).to_string())
}

// ─────────────────────────── .desktop ───────────────────────────

/// Entrada completa cuando no había ninguna.
pub fn plantilla(datos: &DatosDesktop) -> String {
    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Name={}\n\
         Comment=Sistema Operativo Social Descentralizado StarSeed\n\
         Exec={}\n\
         Icon={}\n\
         Terminal=false\n\
         Categories=Network;Utility;\n\
         StartupNotify=true\n\
         StartupWMClass={}\n",
        datos.nombre, datos.exec, datos.icono, datos.clase_wm
    )
}

fn es_cabecera(linea: &str) -> bool {
    let t = linea.trim();
    t.starts_with('[') && t.ends_with(']')
}

/// Límites de la sección `[Desktop Entry]`: (índice de la cabecera, fin exclusivo).
fn limites_seccion(lineas: &[String]) -> Option<(usize, usize)> {
    let ini = lineas.iter().position(|l| l.trim() == "[Desktop Entry]")?;
    let fin = lineas
        .iter()
        .enumerate()
        .skip(ini + 1)
        .find(|(_, l)| es_cabecera(l))
        .map(|(i, _)| i)
        .unwrap_or(lineas.len());
    Some((ini, fin))
}

fn valor_de(linea: &str, clave: &str) -> Option<String> {
    let t = linea.trim_start();
    let resto = t.strip_prefix(clave)?.strip_prefix('=')?;
    Some(resto.trim().to_string())
}

fn indice_clave(cuerpo: &[String], clave: &str) -> Option<usize> {
    cuerpo.iter().position(|l| valor_de(l, clave).is_some())
}

/// Escribe la entrada de escritorio RESPETANDO lo que la persona ya editó:
/// solo añade claves que faltan (o vacías) y corrige `Exec` si su ruta ya no
/// existe. Las secciones ajenas (`[Desktop Action …]`) se conservan tal cual.
pub fn fusionar_desktop(existente: Option<&str>, datos: &DatosDesktop, exec_vigente: bool) -> String {
    let Some(texto) = existente else { return plantilla(datos) };
    if texto.trim().is_empty() {
        return plantilla(datos);
    }

    let mut lineas: Vec<String> = texto.lines().map(str::to_string).collect();
    if limites_seccion(&lineas).is_none() {
        lineas.insert(0, "[Desktop Entry]".to_string());
    }
    let (ini, fin) = limites_seccion(&lineas).expect("la cabecera se acaba de asegurar");

    let mut cuerpo: Vec<String> = lineas[ini + 1..fin].to_vec();
    let mut faltan: Vec<String> = Vec::new();

    let obligatorias: [(&str, String); 9] = [
        ("Type", "Application".into()),
        ("Name", datos.nombre.into()),
        ("Comment", "Sistema Operativo Social Descentralizado StarSeed".into()),
        ("Exec", datos.exec.into()),
        ("Icon", datos.icono.into()),
        ("Terminal", "false".into()),
        ("Categories", "Network;Utility;".into()),
        ("StartupNotify", "true".into()),
        ("StartupWMClass", datos.clase_wm.into()),
    ];

    for (clave, valor) in obligatorias {
        match indice_clave(&cuerpo, clave) {
            Some(i) => {
                let actual = valor_de(&cuerpo[i], clave).unwrap_or_default();
                let hay_que_corregir = clave == "Exec" && !exec_vigente;
                if actual.is_empty() || hay_que_corregir {
                    cuerpo[i] = format!("{clave}={valor}");
                }
            }
            None => faltan.push(format!("{clave}={valor}")),
        }
    }

    if !faltan.is_empty() {
        // Antes de una posible cola de líneas en blanco, para que el archivo quede ordenado.
        let cola = cuerpo.iter().rev().take_while(|l| l.trim().is_empty()).count();
        let corte = cuerpo.len() - cola;
        for (n, linea) in faltan.into_iter().enumerate() {
            cuerpo.insert(corte + n, linea);
        }
    }

    let mut salida: Vec<String> = Vec::with_capacity(lineas.len() + cuerpo.len());
    salida.extend_from_slice(&lineas[..ini + 1]);
    salida.extend(cuerpo);
    salida.extend_from_slice(&lineas[fin..]);
    let mut texto = salida.join("\n");
    if !texto.ends_with('\n') {
        texto.push('\n');
    }
    texto
}

// ─────────────────────── Reapertura tras actualizar ───────────────────────

/// Decide si al volver de una actualización se enseña la ventana o se sigue en
/// segundo plano. Regla: si había ventana visible o la persona pidió reiniciar,
/// se muestra SIEMPRE. Solo se queda oculta cuando el arranque automático la
/// dejó en segundo plano y nadie la había abierto. Nunca se hereda
/// `--segundo-plano` a ciegas.
pub fn decidir_reapertura(ventana_visible: bool, lo_pidio_la_persona: bool, arranque_segundo_plano: bool) -> Reapertura {
    if ventana_visible || lo_pidio_la_persona {
        return Reapertura::Mostrar;
    }
    if arranque_segundo_plano {
        Reapertura::SegundoPlano
    } else {
        Reapertura::Mostrar
    }
}

fn limpiar_version(version: &str) -> String {
    version
        .trim()
        .trim_start_matches(['v', 'V'])
        .chars()
        .filter(|c| !c.is_control())
        .take(32)
        .collect()
}

/// Marca legible que sobrevive al reinicio (archivo pequeño, sin JSON).
pub fn serializar_marca(marca: &MarcaReinicio) -> String {
    format!(
        "mostrar={}\nversion={}\n",
        if marca.mostrar { 1 } else { 0 },
        limpiar_version(&marca.version)
    )
}

/// Lee la marca. Devuelve `None` si falta `mostrar` o el texto no se entiende.
pub fn leer_marca(texto: &str) -> Option<MarcaReinicio> {
    let mut mostrar = None;
    let mut version = String::new();
    for linea in texto.lines() {
        let Some((clave, valor)) = linea.split_once('=') else { continue };
        match clave.trim() {
            "mostrar" => {
                mostrar = Some(matches!(valor.trim(), "1" | "si" | "sí" | "true" | "mostrar"));
            }
            "version" => version = limpiar_version(valor),
            _ => {}
        }
    }
    Some(MarcaReinicio { mostrar: mostrar?, version })
}

/// Aviso de la bandeja/notificación cuando la app se actualizó en segundo plano.
pub fn texto_actualizada(version: &str) -> String {
    let v = limpiar_version(version);
    if v.is_empty() {
        "StarSeed OS se actualizó. Pulsa para abrirlo.".to_string()
    } else {
        format!("StarSeed OS se actualizó a la {v}. Pulsa para abrirlo.")
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn datos<'a>(exec: &'a str) -> DatosDesktop<'a> {
        DatosDesktop { exec, nombre: NOMBRE_APP, icono: NOMBRE_ICONO, clase_wm: CLASE_WM }
    }

    #[test]
    fn plantilla_trae_nombre_icono_clase_y_categorias() {
        let t = plantilla(&datos("\"/home/x/StarSeed OS.AppImage\" %U"));
        assert!(t.contains("[Desktop Entry]"));
        assert!(t.contains("Name=StarSeed OS"));
        assert!(t.contains("Icon=starseed-os"));
        assert!(t.contains("StartupWMClass=starseed-os"));
        assert!(t.contains("Categories=Network;Utility;"));
        assert!(t.contains("StartupNotify=true"));
        assert!(t.contains("Exec=\"/home/x/StarSeed OS.AppImage\" %U"));
    }

    #[test]
    fn sin_existente_escribe_la_plantilla() {
        let d = datos("/opt/starseed-native %U");
        assert_eq!(fusionar_desktop(None, &d, false), plantilla(&d));
        assert_eq!(fusionar_desktop(Some("   \n"), &d, false), plantilla(&d));
    }

    #[test]
    fn respeta_nombre_y_exec_que_la_persona_edito() {
        let existente = "[Desktop Entry]\nType=Application\nName=Mi StarSeed\nExec=\"/home/x/StarSeed OS.AppImage\" %U\n";
        let d = datos("/otra/ruta %U");
        let r = fusionar_desktop(Some(existente), &d, true);
        assert!(r.contains("Name=Mi StarSeed"), "no pisa el nombre: {r}");
        assert!(r.contains("Exec=\"/home/x/StarSeed OS.AppImage\" %U"), "no pisa un Exec vivo: {r}");
        assert!(r.contains("Icon=starseed-os"));
        assert!(r.contains("StartupWMClass=starseed-os"));
    }

    #[test]
    fn corrige_exec_cuando_su_ruta_ya_no_existe() {
        let existente = "[Desktop Entry]\nType=Application\nName=StarSeed OS\nExec=/tmp/viejo/StarSeed.AppImage %U\n";
        let d = datos("/home/x/StarSeed OS.AppImage %U");
        let r = fusionar_desktop(Some(existente), &d, false);
        assert!(r.contains("Exec=/home/x/StarSeed OS.AppImage %U"), "{r}");
        assert!(!r.contains("/tmp/viejo/"), "{r}");
    }

    #[test]
    fn completa_claves_vacias_y_conserva_acciones_ajenas() {
        let existente = "[Desktop Entry]\nType=Application\nName=StarSeed OS\nIcon=\n[Desktop Action nueva]\nName=Nueva ventana\nExec=/bin/true\n";
        let d = datos("/opt/starseed-native %U");
        let r = fusionar_desktop(Some(existente), &d, false);
        assert!(r.contains("Icon=starseed-os"));
        assert!(r.contains("[Desktop Action nueva]"));
        assert!(r.contains("Name=Nueva ventana"));
        assert_eq!(r.matches("[Desktop Entry]").count(), 1);
    }

    #[test]
    fn exec_entrecomilla_rutas_con_espacios_y_no_las_simples() {
        assert_eq!(exec_de_lanzamiento(Some("/home/x/StarSeed OS.AppImage"), "/x"), "\"/home/x/StarSeed OS.AppImage\" %U");
        assert_eq!(exec_de_lanzamiento(None, "/usr/bin/starseed-native"), "/usr/bin/starseed-native %U");
        assert_eq!(exec_de_lanzamiento(Some("   "), "/usr/bin/starseed-native"), "/usr/bin/starseed-native %U");
    }

    #[test]
    fn ruta_de_exec_entiende_comillas_y_argumentos() {
        assert_eq!(ruta_de_exec("Exec=\"/home/x/StarSeed OS.AppImage\" %U").as_deref(), Some("/home/x/StarSeed OS.AppImage"));
        assert_eq!(ruta_de_exec("Exec=/usr/bin/starseed-native %U").as_deref(), Some("/usr/bin/starseed-native"));
        assert_eq!(ruta_de_exec("Exec="), None);
    }

    #[test]
    fn rutas_del_usuario_sin_sudo() {
        assert_eq!(ruta_desktop("/home/magga"), "/home/magga/.local/share/applications/starseed-os.desktop");
        assert_eq!(ruta_icono("/home/magga", 256), "/home/magga/.local/share/icons/hicolor/256x256/apps/starseed-os.png");
    }

    #[test]
    fn oculta_el_duplicado_del_paquete_solo_si_no_hay_uno_del_usuario() {
        assert!(debe_ocultar_paquete(true, false));
        assert!(!debe_ocultar_paquete(true, true), "no se pisa el archivo de la persona");
        assert!(!debe_ocultar_paquete(false, false), "en AppImage no hay paquete que ocultar");
        assert!(CONTENIDO_OCULTO.contains("Hidden=true"));
    }

    #[test]
    fn reapertura_nunca_hereda_segundo_plano_a_ciegas() {
        assert_eq!(decidir_reapertura(true, false, true), Reapertura::Mostrar);
        assert_eq!(decidir_reapertura(false, true, true), Reapertura::Mostrar);
        assert_eq!(decidir_reapertura(false, false, true), Reapertura::SegundoPlano);
        assert_eq!(decidir_reapertura(false, false, false), Reapertura::Mostrar);
    }

    #[test]
    fn marca_sobrevive_al_reinicio() {
        let m = MarcaReinicio { mostrar: false, version: "0.5.1".into() };
        assert_eq!(leer_marca(&serializar_marca(&m)), Some(m));
        let m = MarcaReinicio { mostrar: true, version: "v0.5.1-prueba.7".into() };
        assert_eq!(leer_marca(&serializar_marca(&m)), Some(MarcaReinicio { mostrar: true, version: "0.5.1-prueba.7".into() }));
        assert_eq!(leer_marca("version=1.0\n"), None);
        assert_eq!(leer_marca("cualquier cosa"), None);
    }

    #[test]
    fn aviso_de_version_legible() {
        assert_eq!(texto_actualizada("v0.5.1"), "StarSeed OS se actualizó a la 0.5.1. Pulsa para abrirlo.");
        assert_eq!(texto_actualizada(""), "StarSeed OS se actualizó. Pulsa para abrirlo.");
    }
}
