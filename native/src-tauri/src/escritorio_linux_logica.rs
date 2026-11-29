// ═══════════════════════════════════════════════════════════════════════════
// escritorio_linux_logica — lógica pura de la integración de escritorio en Linux
// (LNX1128A · 2026-11-29). Contrato: esta tarea.
// ---------------------------------------------------------------------------
// Qué decide esta lógica (solo std, se prueba con `rustc --test`):
//   · el contenido del .desktop de StarSeed OS (nombre, icono, clase WM, categorías);
//   · cuándo se crea, cuándo se completa lo que falta y cuándo se respeta lo que
//     la persona editó (solo se corrige un `Exec` que apunta a una ruta inexistente);
//   · los argumentos de la reapertura: nunca se hereda `--segundo-plano` a ciegas;
//   · si tras actualizar se abre la ventana, se queda en segundo plano con aviso,
//     o se queda en segundo plano sin aviso (cuando no hay bandeja para volver);
//   · el texto del aviso y el comando de verificación para la Maggabox.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

/// Nombre visible en el menú, el panel y el conmutador de ventanas.
pub const NOMBRE_APP: &str = "StarSeed OS";
/// Identificador del icono (nombre del PNG en `hicolor/<tamaño>/apps/`).
pub const ID_ICONO: &str = "starseed-os";
/// Clase WM estable; debe coincidir con `StartupWMClass` y con el `app_id` en Wayland.
pub const CLASE_WM: &str = "starseed-os";
/// Argumento con el que el arranque automático pide empezar oculto.
pub const ARG_SEGUNDO_PLANO: &str = "--segundo-plano";
/// Tamaños de `hicolor` en los que se deja el icono del paquete.
pub const TAMANOS_ICONO: [u32; 8] = [16, 24, 32, 48, 64, 128, 256, 512];
/// Ruta relativa del .desktop dentro del HOME de la persona.
pub const RUTA_DESKTOP: &str = ".local/share/applications/starseed-os.desktop";

/// Cómo vuelve la app tras aplicar una actualización.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reapertura {
    /// Se abre la ventana principal (la persona la estaba usando o la pidió).
    AbrirVentana,
    /// Sigue en segundo plano, pero con icono de bandeja y aviso que la abre.
    SegundoPlanoConAviso,
    /// Sigue en segundo plano sin aviso: no hay bandeja con la que volver.
    SegundoPlano,
}

/// Claves que el .desktop de StarSeed OS debe tener siempre.
pub const CLAVES_OBLIGATORIAS: [&str; 8] = [
    "Name",
    "Type",
    "Exec",
    "Icon",
    "Terminal",
    "Categories",
    "StartupNotify",
    "StartupWMClass",
];

/// Envuelve entre comillas una ruta con espacios para el campo `Exec`.
pub fn exec_para_desktop(ruta: &str) -> String {
    let r = ruta.trim();
    if r.is_empty() {
        return String::new();
    }
    if r.contains(char::is_whitespace) && !(r.starts_with('"') && r.ends_with('"')) {
        format!("\"{r}\"")
    } else {
        r.to_string()
    }
}

/// Contenido completo de un .desktop nuevo.
pub fn contenido_desktop(exec: &str, clase_wm: &str) -> String {
    let clase = if clase_wm.trim().is_empty() { CLASE_WM } else { clase_wm.trim() };
    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Version=1.0\n\
         Name={NOMBRE_APP}\n\
         Comment=Sistema Operativo Social Descentralizado StarSeed\n\
         Exec={} %U\n\
         Icon={ID_ICONO}\n\
         Terminal=false\n\
         Categories=Network;Utility;\n\
         StartupNotify=true\n\
         StartupWMClass={clase}\n",
        exec_para_desktop(exec)
    )
}

/// Valor de una clave exacta (no confunde `Name` con `Name[es]`). Sin sección.
pub fn valor_clave(texto: &str, clave: &str) -> Option<String> {
    for linea in texto.lines() {
        let l = linea.trim();
        if l.is_empty() || l.starts_with('#') || l.starts_with('[') {
            continue;
        }
        if let Some((k, v)) = l.split_once('=') {
            if k.trim() == clave {
                return Some(v.trim().to_string());
            }
        }
    }
    None
}

/// Ruta real del campo `Exec`: quita comillas y los marcadores `%U`/`%F`.
pub fn ruta_de_exec(valor: &str) -> String {
    let v = valor.trim();
    if v.is_empty() {
        return String::new();
    }
    let ruta = if let Some(resto) = v.strip_prefix('"') {
        resto.split('"').next().unwrap_or(resto).to_string()
    } else if let Some(resto) = v.strip_prefix('\'') {
        resto.split('\'').next().unwrap_or(resto).to_string()
    } else {
        v.split_whitespace().next().unwrap_or(v).to_string()
    };
    ruta.trim().to_string()
}

/// Decide el contenido final del .desktop.
///
/// `None` si no hay que escribir nada (ya está completo y correcto). `Some(texto)`
/// si hay que crear el archivo o completar/corregir algo. Se respeta lo que la
/// persona haya editado: solo se rellena lo que falta o está vacío y solo se
/// cambia `Exec` cuando su ruta ya no existe.
pub fn completar_desktop(
    existente: Option<&str>,
    exec: &str,
    clase_wm: &str,
    existe_ruta: impl Fn(&str) -> bool,
) -> Option<String> {
    let Some(original) = existente else {
        return Some(contenido_desktop(exec, clase_wm));
    };
    let clase = if clase_wm.trim().is_empty() { CLASE_WM } else { clase_wm.trim() };
    let mut lineas: Vec<String> = original.lines().map(str::to_string).collect();
    let mut cambio = false;

    if !lineas.iter().any(|l| l.trim() == "[Desktop Entry]") {
        lineas.insert(0, "[Desktop Entry]".to_string());
        cambio = true;
    }

    // Solo se corrige un `Exec` cuya ruta ya no existe; uno válido se respeta.
    if let Some(actual) = valor_clave(original, "Exec") {
        let ruta = ruta_de_exec(&actual);
        if !ruta.is_empty() && !existe_ruta(&ruta) {
            for l in lineas.iter_mut() {
                if let Some((k, _)) = l.trim().split_once('=') {
                    if k.trim() == "Exec" {
                        *l = format!("Exec={} %U", exec_para_desktop(exec));
                        cambio = true;
                        break;
                    }
                }
            }
        }
    }

    // Completar cada clave obligatoria que falte o esté vacía, sin duplicarla.
    let deseado = |k: &str| -> String {
        match k {
            "Name" => NOMBRE_APP.to_string(),
            "Type" => "Application".to_string(),
            "Exec" => format!("{} %U", exec_para_desktop(exec)),
            "Icon" => ID_ICONO.to_string(),
            "Terminal" => "false".to_string(),
            "Categories" => "Network;Utility;".to_string(),
            "StartupNotify" => "true".to_string(),
            "StartupWMClass" => clase.to_string(),
            _ => String::new(),
        }
    };
    for clave in CLAVES_OBLIGATORIAS {
        let mut ya_bien = false;
        let mut indice_vacia: Option<usize> = None;
        for (i, l) in lineas.iter().enumerate() {
            let t = l.trim();
            if t.is_empty() || t.starts_with('#') || t.starts_with('[') {
                continue;
            }
            if let Some((k, v)) = t.split_once('=') {
                if k.trim() == clave {
                    if v.trim().is_empty() {
                        indice_vacia = Some(i);
                    } else {
                        ya_bien = true;
                    }
                }
            }
        }
        if ya_bien {
            continue;
        }
        let linea = format!("{clave}={}", deseado(clave));
        if let Some(i) = indice_vacia {
            lineas[i] = linea;
        } else {
            lineas.push(linea);
        }
        cambio = true;
    }

    if !cambio {
        return None;
    }
    let mut nuevo = lineas.join("\n");
    if !nuevo.ends_with('\n') {
        nuevo.push('\n');
    }
    (nuevo != original).then_some(nuevo)
}

/// Argumentos de una reapertura CON ventana: se descarta `--segundo-plano`.
pub fn argumentos_con_ventana(args: &[String]) -> Vec<String> {
    args.iter().filter(|a| a.as_str() != ARG_SEGUNDO_PLANO).cloned().collect()
}

/// Argumentos de una reapertura EN SEGUNDO PLANO: se asegura el argumento una sola vez.
pub fn argumentos_en_segundo_plano(args: &[String]) -> Vec<String> {
    let mut salida: Vec<String> = args.iter().filter(|a| a.as_str() != ARG_SEGUNDO_PLANO).cloned().collect();
    salida.push(ARG_SEGUNDO_PLANO.to_string());
    salida
}

/// Decide cómo vuelve la app tras actualizar.
///
/// Nunca se hereda `--segundo-plano` a ciegas: solo se mantiene si el arranque
/// fue automático, la ventana no estaba visible, nadie pidió la actualización y
/// hay bandeja para volver. En cualquier otro caso se abre la ventana.
pub fn decidir_reapertura(
    ventana_visible: bool,
    la_pidio_persona: bool,
    arranque_automatico: bool,
    bandeja_disponible: bool,
) -> Reapertura {
    if ventana_visible || la_pidio_persona || !arranque_automatico {
        return Reapertura::AbrirVentana;
    }
    if bandeja_disponible {
        Reapertura::SegundoPlanoConAviso
    } else {
        // Sin bandeja no hay forma de volver: mejor abrir la ventana que dejar
        // una app viva e invisible.
        Reapertura::AbrirVentana
    }
}

/// Texto del aviso que deja la actualización cuando la app sigue en segundo plano.
pub fn aviso_actualizado(version: &str) -> String {
    let v = version.trim();
    if v.is_empty() {
        "StarSeed OS se actualizó. Pulsa para abrirlo.".to_string()
    } else {
        format!("StarSeed OS se actualizó a la {v}. Pulsa para abrirlo.")
    }
}

/// Versión guardada en el aviso pendiente (texto plano; se ignora si está vacío).
pub fn version_de_aviso(texto: &str) -> Option<String> {
    let v = texto.trim();
    (!v.is_empty()).then(|| v.to_string())
}

/// Del valor crudo de `WM_CLASS` (dos cadenas separadas por NUL) → la clase.
pub fn clase_de_wm_class(crudo: &[u8]) -> Option<String> {
    let partes: Vec<&[u8]> = crudo.split(|b| *b == 0).filter(|p| !p.is_empty()).collect();
    let ultima = partes.last()?;
    let s = String::from_utf8_lossy(ultima).trim().to_string();
    (!s.is_empty()).then_some(s)
}

/// Comando que la dirección ejecuta por SSH en la Maggabox para comprobar el resultado.
pub fn comando_verificacion() -> &'static str {
    "xprop WM_CLASS; wmctrl -lx | grep -i starseed; \
     cat ~/.local/share/applications/starseed-os.desktop; \
     ls -l ~/.local/share/icons/hicolor/*/apps/starseed-os.png"
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn completo() -> String {
        contenido_desktop("/usr/bin/starseed-native", CLASE_WM)
    }

    #[test]
    fn el_desktop_nuevo_lleva_todas_las_claves() {
        let d = completo();
        assert!(d.contains("Name=StarSeed OS"));
        assert!(d.contains("Icon=starseed-os"));
        assert!(d.contains("Exec=/usr/bin/starseed-native %U"));
        assert!(d.contains("StartupWMClass=starseed-os"));
        assert!(d.contains("Categories=Network;Utility;"));
        assert!(d.contains("StartupNotify=true"));
        assert!(d.contains("Type=Application"));
        assert!(d.contains("Terminal=false"));
    }

    #[test]
    fn sin_existente_se_crea() {
        let d = completar_desktop(None, "/opt/StarSeed OS.AppImage", CLASE_WM, |_| false).unwrap();
        assert!(d.contains("Exec=\"/opt/StarSeed OS.AppImage\" %U"));
    }

    #[test]
    fn un_desktop_completo_no_se_reescribe() {
        assert_eq!(completar_desktop(Some(&completo()), "/usr/bin/starseed-native", CLASE_WM, |_| true), None);
    }

    #[test]
    fn completa_lo_que_falta_y_respeta_el_nombre_editado() {
        let existente = "[Desktop Entry]\nType=Application\nName=Mi StarSeed\nExec=/opt/StarSeed.AppImage %U\nTerminal=false\n";
        let d = completar_desktop(Some(existente), "/opt/StarSeed.AppImage", CLASE_WM, |_| true).unwrap();
        assert!(d.contains("Name=Mi StarSeed"));
        assert_eq!(d.matches("Name=").count(), 1);
        assert!(d.contains("Icon=starseed-os"));
        assert!(d.contains("StartupWMClass=starseed-os"));
        assert!(d.contains("Categories=Network;Utility;"));
        assert!(d.contains("StartupNotify=true"));
    }

    #[test]
    fn corrige_un_exec_cuya_ruta_ya_no_existe() {
        let existente = &completo().replace("/usr/bin/starseed-native", "/tmp/viejo/starseed-native");
        let d = completar_desktop(Some(existente), "/home/mg/StarSeed/StarSeed-OS.AppImage", CLASE_WM, |p| {
            p == "/home/mg/StarSeed/StarSeed-OS.AppImage"
        })
        .unwrap();
        assert!(d.contains("Exec=/home/mg/StarSeed/StarSeed-OS.AppImage %U"));
        assert!(!d.contains("/tmp/viejo"));
    }

    #[test]
    fn respeta_un_exec_valido() {
        let existente = &completo().replace("/usr/bin/starseed-native", "/home/mg/StarSeed/StarSeed-OS.AppImage");
        assert_eq!(
            completar_desktop(Some(existente), "/otra/ruta", CLASE_WM, |p| p == "/home/mg/StarSeed/StarSeed-OS.AppImage"),
            None
        );
    }

    #[test]
    fn rellena_una_clave_vacia_sin_duplicarla() {
        let existente = &completo().replace("Icon=starseed-os", "Icon=");
        let d = completar_desktop(Some(existente), "/usr/bin/starseed-native", CLASE_WM, |_| true).unwrap();
        assert!(d.contains("Icon=starseed-os"));
        assert_eq!(d.matches("Icon=").count(), 1);
    }

    #[test]
    fn ruta_de_exec_quita_comillas_y_marcadores() {
        assert_eq!(ruta_de_exec("\"/home/mg/StarSeed/StarSeed-OS.AppImage\" %U"), "/home/mg/StarSeed/StarSeed-OS.AppImage");
        assert_eq!(ruta_de_exec("/usr/bin/starseed-native %U"), "/usr/bin/starseed-native");
        assert_eq!(ruta_de_exec(""), "");
    }

    #[test]
    fn exec_con_espacios_se_entrecomilla() {
        assert_eq!(exec_para_desktop("/opt/StarSeed OS.AppImage"), "\"/opt/StarSeed OS.AppImage\"");
        assert_eq!(exec_para_desktop("/usr/bin/starseed-native"), "/usr/bin/starseed-native");
    }

    #[test]
    fn la_reapertura_con_ventana_quita_el_segundo_plano() {
        let args = vec!["--segundo-plano".to_string(), "--otra".to_string()];
        assert_eq!(argumentos_con_ventana(&args), vec!["--otra".to_string()]);
        assert_eq!(argumentos_en_segundo_plano(&args), vec!["--otra".to_string(), ARG_SEGUNDO_PLANO.to_string()]);
        assert_eq!(argumentos_en_segundo_plano(&[]), vec![ARG_SEGUNDO_PLANO.to_string()]);
    }

    #[test]
    fn la_ventana_se_abre_cuando_la_persona_la_usa_o_la_pide() {
        assert_eq!(decidir_reapertura(true, false, true, true), Reapertura::AbrirVentana);
        assert_eq!(decidir_reapertura(false, true, true, true), Reapertura::AbrirVentana);
        assert_eq!(decidir_reapertura(false, false, false, false), Reapertura::AbrirVentana);
    }

    #[test]
    fn en_segundo_plano_automatico_sigue_oculta_pero_con_aviso() {
        assert_eq!(decidir_reapertura(false, false, true, true), Reapertura::SegundoPlanoConAviso);
    }

    #[test]
    fn sin_bandeja_no_se_deja_una_app_invisible() {
        assert_eq!(decidir_reapertura(false, false, true, false), Reapertura::AbrirVentana);
    }

    #[test]
    fn el_aviso_dice_la_version() {
        assert_eq!(aviso_actualizado("0.5.1"), "StarSeed OS se actualizó a la 0.5.1. Pulsa para abrirlo.");
        assert!(aviso_actualizado("").contains("se actualizó"));
    }

    #[test]
    fn la_version_del_aviso_se_lee_y_se_ignora_si_esta_vacia() {
        assert_eq!(version_de_aviso(" 0.5.2\n"), Some("0.5.2".to_string()));
        assert_eq!(version_de_aviso("   "), None);
    }

    #[test]
    fn clase_de_wm_class_toma_la_segunda_cadena() {
        let crudo = b"starseed-native\0StarSeed OS\0";
        assert_eq!(clase_de_wm_class(crudo), Some("StarSeed OS".to_string()));
        assert_eq!(clase_de_wm_class(b""), None);
    }

    #[test]
    fn el_comando_de_verificacion_nombra_la_clase_y_el_desktop() {
        let c = comando_verificacion();
        assert!(c.contains("WM_CLASS"));
        assert!(c.contains("starseed-os.desktop"));
    }
}

