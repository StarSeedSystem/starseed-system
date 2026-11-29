// ═══════════════════════════════════════════════════════════════════════════
// escritorio_linux_logica — lógica pura de la integración de escritorio en Linux (LNX1128 · 2026-11-28).
// Solo std: se prueba en cualquier sistema (scripts/ci/probar-logica-rust.sh la recoge).
// ---------------------------------------------------------------------------
// Qué decide (sin tocar el sistema):
//   · el texto ideal del lanzador `starseed-os.desktop` (nombre «StarSeed OS», icono, clase de ventana);
//   · cómo COMPLETARLO si la persona ya tiene uno: solo se añade lo que falta y se corrige un `Exec`
//     que ya no existe; lo que la persona editó (nombre, comentario, categorías, `Exec` válido) se respeta;
//   · cuándo se hace la integración (solo si la app corre como AppImage: el .deb y el .rpm ya traen su
//     propio lanzador con icono) y dónde van los iconos (tema hicolor del usuario).
// La capa de E/S está en escritorio_linux.rs.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

/// Nombre que se ve en menús, barras de tareas y escritorio.
pub const NOMBRE: &str = "StarSeed OS";
/// Nombre del icono en el tema (`Icon=`), sin ruta ni extensión.
pub const ICONO: &str = "starseed-os";
/// Clase de ventana (WM_CLASS, instancia) que X11 da a la app: es el nombre del binario
/// (`starseed-native`). El lanzador la declara en `StartupWMClass` para que la barra de tareas
/// una la ventana con su icono.
pub const CLASE_VENTANA: &str = "starseed-native";
/// Tamaños de icono (px) que se instalan en `hicolor/<t>x<t>/apps/`.
pub const TAMANOS_ICONO: [u32; 5] = [32, 64, 128, 256, 512];
/// Nombre del lanzador dentro de `applications/`.
pub const ARCHIVO_DESKTOP: &str = "starseed-os.desktop";

const CABECERA: &str = "[Desktop Entry]";

/// Ruta del icono relativa a `$XDG_DATA_HOME` (p. ej. `icons/hicolor/256x256/apps/starseed-os.png`).
pub fn ruta_icono_relativa(tam: u32) -> String {
    format!("icons/hicolor/{tam}x{tam}/apps/{ICONO}.png")
}

/// Escribe la ruta del programa como valor de `Exec=`: entre comillas si lleva espacios.
pub fn exec_para_desktop(ruta: &str) -> String {
    if ruta.chars().any(|c| c.is_whitespace() || c == '"') {
        let mut s = String::from("\"");
        for c in ruta.chars() {
            if c == '"' || c == '\\' {
                s.push('\\');
            }
            s.push(c);
        }
        s.push('"');
        s
    } else {
        ruta.to_string()
    }
}

/// Programa (primera palabra, con comillas si las hay) de un valor `Exec=`.
pub fn programa_de_exec(exec: &str) -> Option<String> {
    let t = exec.trim();
    if t.is_empty() {
        return None;
    }
    if let Some(resto) = t.strip_prefix('"') {
        let mut out = String::new();
        let mut escapado = false;
        for c in resto.chars() {
            if escapado {
                out.push(c);
                escapado = false;
            } else if c == '\\' {
                escapado = true;
            } else if c == '"' {
                break;
            } else {
                out.push(c);
            }
        }
        return if out.is_empty() { None } else { Some(out) };
    }
    t.split_whitespace().next().map(|s| s.to_string())
}

/// Texto completo del lanzador que se escribe cuando no existe ninguno.
pub fn desktop_ideal(exec_valor: &str) -> String {
    format!(
        "{CABECERA}\nType=Application\nVersion=1.0\nName={NOMBRE}\nGenericName=Sistema operativo social\n\
Comment=Neurona de StarSeed OS\nExec={exec_valor}\nIcon={ICONO}\nTerminal=false\nStartupNotify=true\n\
StartupWMClass={CLASE_VENTANA}\nCategories=Network;Utility;\n"
    )
}

/// Texto mínimo para completar el lanzador de arranque automático: solo el icono (su `Exec`,
/// con `--segundo-plano`, no se toca nunca).
pub fn desktop_solo_icono() -> String {
    format!("{CABECERA}\nIcon={ICONO}\n")
}

fn clave_de(linea: &str) -> Option<&str> {
    let t = linea.trim();
    if t.is_empty() || t.starts_with('#') || t.starts_with('[') {
        return None;
    }
    let (clave, _) = t.split_once('=')?;
    Some(clave.trim())
}

fn valor_de(linea: &str) -> &str {
    linea.split_once('=').map(|(_, v)| v.trim()).unwrap_or("")
}

/// Pares clave/línea de la sección `[Desktop Entry]` del texto `ideal`.
fn lineas_de_seccion(texto: &str) -> Vec<(String, String)> {
    let mut dentro = false;
    let mut out = Vec::new();
    for l in texto.lines() {
        let t = l.trim();
        if t.starts_with('[') {
            dentro = t == CABECERA;
            continue;
        }
        if dentro {
            if let Some(k) = clave_de(l) {
                out.push((k.to_string(), t.to_string()));
            }
        }
    }
    out
}

/// Completa el lanzador `existente` con las claves de `ideal`.
///   · Una clave que falta (o está vacía) se añade al final de la sección.
///   · `Exec` solo se sustituye si `exec_vigente` es false (el programa ya no existe).
///   · Todo lo demás que la persona haya escrito se respeta tal cual.
/// Devuelve `None` si no hay nada que cambiar (no se reescribe el archivo).
pub fn mezclar_desktop(existente: &str, ideal: &str, exec_vigente: bool) -> Option<String> {
    let mut lineas: Vec<String> = existente.lines().map(|l| l.to_string()).collect();
    let inicio = lineas.iter().position(|l| l.trim() == CABECERA);
    let Some(inicio) = inicio else {
        // Sin sección válida: no hay nada que respetar.
        return Some(ideal.to_string());
    };
    let mut fin = lineas.len();
    for (i, l) in lineas.iter().enumerate().skip(inicio + 1) {
        if l.trim().starts_with('[') {
            fin = i;
            break;
        }
    }
    let mut cambiado = false;
    let mut faltan: Vec<String> = Vec::new();
    for (clave, linea_ideal) in lineas_de_seccion(ideal) {
        let pos = (inicio + 1..fin).find(|&i| clave_de(&lineas[i]) == Some(clave.as_str()));
        match pos {
            Some(i) => {
                let vacia = valor_de(&lineas[i]).is_empty();
                let exec_roto = clave == "Exec" && !exec_vigente;
                if vacia || exec_roto {
                    if lineas[i].trim() != linea_ideal {
                        lineas[i] = linea_ideal;
                        cambiado = true;
                    }
                }
            }
            None => {
                faltan.push(linea_ideal);
                cambiado = true;
            }
        }
    }
    if !cambiado {
        return None;
    }
    // Las claves nuevas van tras la última línea con contenido de la sección.
    let mut punto = fin;
    while punto > inicio + 1 && lineas[punto - 1].trim().is_empty() {
        punto -= 1;
    }
    for (n, l) in faltan.into_iter().enumerate() {
        lineas.insert(punto + n, l);
    }
    let mut texto = lineas.join("\n");
    texto.push('\n');
    Some(texto)
}

/// Qué hay que hacer con los lanzadores en este arranque.
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct PlanEscritorio {
    /// Texto nuevo de `applications/starseed-os.desktop` (None = dejarlo como está).
    pub desktop: Option<String>,
    /// Texto nuevo del lanzador de arranque automático (None = dejarlo como está o no existe).
    pub autostart: Option<String>,
}

/// Decide la integración.
///   · `appimage`: valor de `$APPIMAGE` (solo hay integración propia cuando la app corre como AppImage).
///   · `desktop_actual`: texto del lanzador del usuario si existe.
///   · `exec_actual_existe`: si el programa de su `Exec` existe todavía.
///   · `autostart_actual`: texto del lanzador de arranque automático si existe.
pub fn planificar(
    appimage: Option<&str>,
    desktop_actual: Option<&str>,
    exec_actual_existe: bool,
    autostart_actual: Option<&str>,
) -> PlanEscritorio {
    let Some(ruta) = appimage.map(|s| s.trim()).filter(|s| !s.is_empty()) else {
        return PlanEscritorio { desktop: None, autostart: None };
    };
    let ideal = desktop_ideal(&exec_para_desktop(ruta));
    let desktop = match desktop_actual {
        None => Some(ideal),
        Some(t) => mezclar_desktop(t, &ideal, exec_actual_existe),
    };
    let autostart = autostart_actual.and_then(|t| mezclar_desktop(t, &desktop_solo_icono(), true));
    PlanEscritorio { desktop, autostart }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const APP: &str = "/home/p/StarSeed/StarSeed-OS.AppImage";

    #[test]
    fn exec_con_espacios_va_entre_comillas() {
        assert_eq!(exec_para_desktop("/a/b c/app"), "\"/a/b c/app\"");
        assert_eq!(exec_para_desktop(APP), APP);
        assert_eq!(programa_de_exec("\"/a/b c/app\" --x"), Some("/a/b c/app".to_string()));
        assert_eq!(programa_de_exec("/a/app --segundo-plano"), Some("/a/app".to_string()));
        assert_eq!(programa_de_exec("  "), None);
    }

    #[test]
    fn ideal_lleva_nombre_icono_y_clase() {
        let t = desktop_ideal(APP);
        assert!(t.starts_with("[Desktop Entry]\n"));
        assert!(t.contains("\nName=StarSeed OS\n"));
        assert!(t.contains("\nIcon=starseed-os\n"));
        assert!(t.contains("\nStartupWMClass=starseed-native\n"));
        assert!(t.contains("\nStartupNotify=true\n"));
        assert!(t.contains("\nCategories=Network;Utility;\n"));
        assert!(t.contains(&format!("\nExec={APP}\n")));
    }

    #[test]
    fn completa_el_lanzador_antiguo_de_la_maggabox() {
        let viejo = format!(
            "[Desktop Entry]\nType=Application\nName=StarSeed OS\nComment=Neurona nodo de StarSeed\nExec={APP}\nTerminal=false\nCategories=Network;\n"
        );
        let nuevo = mezclar_desktop(&viejo, &desktop_ideal(APP), true).expect("faltan claves");
        // Lo que había se conserva igual.
        assert!(nuevo.contains("Comment=Neurona nodo de StarSeed\n"));
        assert!(nuevo.contains("Categories=Network;\n"));
        assert!(!nuevo.contains("Categories=Network;Utility;"));
        assert!(nuevo.contains(&format!("Exec={APP}\n")));
        // Lo que faltaba se añade.
        assert!(nuevo.contains("Icon=starseed-os\n"));
        assert!(nuevo.contains("StartupWMClass=starseed-native\n"));
        assert!(nuevo.contains("StartupNotify=true\n"));
        assert!(nuevo.contains("Version=1.0\n"));
        // Es idempotente.
        assert_eq!(mezclar_desktop(&nuevo, &desktop_ideal(APP), true), None);
    }

    #[test]
    fn respeta_lo_que_la_persona_edito() {
        let t = "[Desktop Entry]\nType=Application\nName=Mi StarSeed\nExec=/opt/mio/ss\nIcon=/home/p/mi.png\nStartupWMClass=otra\nTerminal=false\nStartupNotify=false\nCategories=Office;\nComment=hola\nVersion=1.0\nGenericName=x\n";
        assert_eq!(mezclar_desktop(t, &desktop_ideal(APP), true), None);
    }

    #[test]
    fn corrige_un_exec_que_ya_no_existe_y_solo_ese() {
        let t = "[Desktop Entry]\nName=Mi StarSeed\nExec=/viejo/ruta\nIcon=starseed-os\n";
        let n = mezclar_desktop(t, &desktop_ideal(APP), false).unwrap();
        assert!(n.contains(&format!("\nExec={APP}\n")));
        assert!(!n.contains("/viejo/ruta"));
        assert!(n.contains("Name=Mi StarSeed\n"));
        // Con Exec vigente no se toca.
        let n2 = mezclar_desktop(t, &desktop_ideal(APP), true).unwrap();
        assert!(n2.contains("Exec=/viejo/ruta\n"));
    }

    #[test]
    fn claves_vacias_se_rellenan_y_otras_secciones_no_se_tocan() {
        let t = "[Desktop Entry]\nName=StarSeed OS\nIcon=\nExec=/x\n\n[Desktop Action Nueva]\nName=Nueva\nExec=/x --nueva\n";
        let n = mezclar_desktop(t, &desktop_ideal(APP), true).unwrap();
        assert!(n.contains("Icon=starseed-os\n"));
        assert!(n.contains("[Desktop Action Nueva]\nName=Nueva\nExec=/x --nueva\n"));
        // Las claves nuevas quedan dentro de la sección principal, antes de la siguiente.
        let pos_accion = n.find("[Desktop Action Nueva]").unwrap();
        assert!(n.find("StartupWMClass=").unwrap() < pos_accion);
    }

    #[test]
    fn sin_seccion_valida_se_escribe_el_ideal() {
        assert_eq!(mezclar_desktop("", &desktop_ideal(APP), true), Some(desktop_ideal(APP)));
        assert_eq!(mezclar_desktop("basura\n", &desktop_ideal(APP), true), Some(desktop_ideal(APP)));
    }

    #[test]
    fn el_autostart_solo_gana_icono_y_conserva_su_exec() {
        let a = "[Desktop Entry]\nType=Application\nVersion=1.0\nName=StarSeed OS\nExec=/x/App.AppImage --segundo-plano\nStartupNotify=false\nTerminal=false";
        let n = mezclar_desktop(a, &desktop_solo_icono(), true).unwrap();
        assert!(n.contains("Exec=/x/App.AppImage --segundo-plano\n"));
        assert!(n.contains("StartupNotify=false\n"));
        assert!(n.contains("Icon=starseed-os\n"));
        assert!(!n.contains("StartupWMClass"));
        assert_eq!(mezclar_desktop(&n, &desktop_solo_icono(), true), None);
    }

    #[test]
    fn planificar_solo_actua_como_appimage() {
        assert_eq!(planificar(None, None, true, None), PlanEscritorio { desktop: None, autostart: None });
        assert_eq!(planificar(Some("  "), None, true, None).desktop, None);
        let p = planificar(Some(APP), None, false, Some("[Desktop Entry]\nName=StarSeed OS\nExec=/x --segundo-plano\n"));
        assert_eq!(p.desktop, Some(desktop_ideal(APP)));
        assert!(p.autostart.unwrap().contains("Icon=starseed-os\n"));
        // Todo en orden: no se reescribe nada.
        let ok = desktop_ideal(APP);
        let p2 = planificar(Some(APP), Some(&ok), true, None);
        assert_eq!(p2, PlanEscritorio { desktop: None, autostart: None });
    }

    #[test]
    fn rutas_de_icono() {
        assert_eq!(ruta_icono_relativa(256), "icons/hicolor/256x256/apps/starseed-os.png");
        assert_eq!(TAMANOS_ICONO.len(), 5);
    }
}
