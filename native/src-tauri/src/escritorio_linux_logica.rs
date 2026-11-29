// ═══════════════════════════════════════════════════════════════════════════
// escritorio_linux_logica — lo que se decide sin tocar el sistema (LNX1128A).
// Contrato: este módulo. Solo std: se prueba en cualquier sistema.
// ---------------------------------------------------------------------------
//   · el texto del `.desktop` que la app escribe o COMPLETA (sin pisar lo que la
//     persona editó: solo rellena lo que falta y corrige un Exec que ya no existe);
//   · si tras una actualización toca abrir la ventana, seguir en segundo plano con
//     un aviso que la abre, o no hacer nada (nunca heredar `--segundo-plano` a ciegas).
// La E/S (escribir archivos, iconos, cachés) vive en `escritorio_linux.rs`.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use std::collections::HashMap;

pub const NOMBRE: &str = "StarSeed OS";
/// Clase WM estable: es la que va en `StartupWMClass=` y en el `app_id` de Wayland.
pub const CLASE_WM: &str = "starseed-os";
pub const ID_ICONO: &str = "starseed-os";
pub const CATEGORIAS: &str = "Network;Utility;";
pub const COMENTARIO: &str = "Sistema Operativo Social Descentralizado StarSeed";

/// Qué hacer con la ventana al arrancar (p. ej. justo después de actualizar).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Reapertura {
    /// Abrir o traer al frente la ventana.
    Mostrar,
    /// Seguir en segundo plano y dejar un aviso que la abre con un clic.
    AvisoActualizado { version: String },
    /// Como siempre (el arranque automático la deja oculta si así está puesto).
    Normal,
}

/// Decide la reapertura con los hechos del arranque.
/// - Si la persona la pidió o la ventana estaba visible, se abre.
/// - Si fue el arranque automático y nadie la abrió, se queda oculta; si hubo una
///   actualización, deja el aviso con su versión.
pub fn decidir_reapertura(
    estaba_visible: bool,
    la_pidio_persona: bool,
    arranque_automatico: bool,
    version: Option<&str>,
) -> Reapertura {
    if estaba_visible || la_pidio_persona || !arranque_automatico {
        return Reapertura::Mostrar;
    }
    match version.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => Reapertura::AvisoActualizado { version: v.to_string() },
        None => Reapertura::Normal,
    }
}

/// La misma decisión, desde la intención que dejó el proceso anterior al reiniciarse.
/// Si la hubo, manda ella (aunque el arranque sea manual): `mostrar=false` significa que
/// la ventana estaba oculta/minimizada y no hay que interrumpir. Sin intención, decide el
/// arranque: automático se queda como está; manual abre.
pub fn decidir_desde_intencion(
    hubo_intencion: bool,
    mostrar: bool,
    version: Option<&str>,
    arranque_automatico: bool,
) -> Reapertura {
    if hubo_intencion {
        decidir_reapertura(mostrar, false, true, version)
    } else {
        decidir_reapertura(false, false, arranque_automatico, None)
    }
}

/// Primer ejecutable de una línea `Exec=` (sin comillas, sin `%U` ni argumentos).
pub fn primer_ejecutable(exec: &str) -> Option<String> {
    let t = exec.trim();
    if t.is_empty() {
        return None;
    }
    if let Some(resto) = t.strip_prefix('"') {
        let fin = resto.find('"')?;
        return Some(resto[..fin].to_string());
    }
    t.split_whitespace().next().map(str::to_string)
}

fn clave_valor(linea: &str) -> Option<(&str, &str)> {
    let (k, v) = linea.split_once('=')?;
    let k = k.trim();
    if k.is_empty() {
        return None;
    }
    Some((k, v.trim()))
}

/// Compone el `.desktop`. Con `existente = None` lo crea entero; si ya hay uno,
/// solo añade las claves que faltan y sustituye `Exec` cuando apunta a una ruta
/// que `existe` dice que ya no está. `exec` se escribe tal cual en `Exec=`.
pub fn componer_desktop(
    existente: Option<&str>,
    exec: &str,
    clase_wm: &str,
    existe: impl Fn(&str) -> bool,
) -> String {
    let mut lineas: Vec<String> = existente
        .unwrap_or("")
        .lines()
        .map(|l| l.trim_end().to_string())
        .collect();
    let inicio = match lineas.iter().position(|l| l.trim() == "[Desktop Entry]") {
        Some(i) => i,
        None => {
            lineas.insert(0, "[Desktop Entry]".to_string());
            0
        }
    };
    let fin = lineas
        .iter()
        .enumerate()
        .skip(inicio + 1)
        .find(|(_, l)| l.trim_start().starts_with('['))
        .map(|(i, _)| i)
        .unwrap_or(lineas.len());

    let mut presentes: HashMap<String, usize> = HashMap::new();
    for i in inicio + 1..fin {
        if let Some((k, _)) = clave_valor(&lineas[i]) {
            presentes.entry(k.to_string()).or_insert(i);
        }
    }

    let deseadas: [(&str, String); 9] = [
        ("Type", "Application".to_string()),
        ("Name", NOMBRE.to_string()),
        ("Comment", COMENTARIO.to_string()),
        ("Exec", exec.to_string()),
        ("Icon", ID_ICONO.to_string()),
        ("Terminal", "false".to_string()),
        ("Categories", CATEGORIAS.to_string()),
        ("StartupNotify", "true".to_string()),
        ("StartupWMClass", clase_wm.to_string()),
    ];

    let mut anadir: Vec<String> = Vec::new();
    for (clave, valor) in deseadas {
        match presentes.get(clave).copied() {
            Some(i) => {
                let actual = clave_valor(&lineas[i]).map(|(_, v)| v).unwrap_or("");
                if clave == "Exec" {
                    let sano = primer_ejecutable(actual).map(|p| existe(&p)).unwrap_or(false);
                    if !sano {
                        lineas[i] = format!("Exec={valor}");
                    }
                } else if actual.trim().is_empty() {
                    lineas[i] = format!("{clave}={valor}");
                }
            }
            None => anadir.push(format!("{clave}={valor}")),
        }
    }
    for (offset, linea) in anadir.into_iter().enumerate() {
        lineas.insert(fin + offset, linea);
    }

    let mut texto = lineas.join("\n");
    if !texto.ends_with('\n') {
        texto.push('\n');
    }
    texto
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn existe(p: &str) -> bool {
        p == "/opt/StarSeed OS.AppImage" || p == "/usr/bin/starseed-native"
    }

    #[test]
    fn sin_desktop_lo_crea_entero_con_icono_y_clase() {
        let t = componer_desktop(None, "\"/opt/StarSeed OS.AppImage\" %U", CLASE_WM, existe);
        assert!(t.starts_with("[Desktop Entry]\n"));
        for clave in [
            "Name=StarSeed OS",
            "Icon=starseed-os",
            "Exec=\"/opt/StarSeed OS.AppImage\" %U",
            "Categories=Network;Utility;",
            "StartupNotify=true",
            "StartupWMClass=starseed-os",
        ] {
            assert!(t.contains(clave), "falta {clave} en:\n{t}");
        }
        assert!(t.ends_with('\n'));
    }

    #[test]
    fn respeta_lo_editado_y_solo_completa_lo_que_falta() {
        let previo = "[Desktop Entry]\nType=Application\nName=Mi StarSeed\nIcon=mi-icono\nExec=/usr/bin/starseed-native %U\n";
        let t = componer_desktop(Some(previo), "/usr/bin/starseed-native %U", CLASE_WM, existe);
        assert!(t.contains("Name=Mi StarSeed"));
        assert!(t.contains("Icon=mi-icono"));
        assert!(!t.contains("Name=StarSeed OS"));
        assert!(t.contains("StartupWMClass=starseed-os"));
        assert!(t.contains("Categories=Network;Utility;"));
    }

    #[test]
    fn corrige_exec_si_la_ruta_ya_no_existe() {
        let previo = "[Desktop Entry]\nExec=/home/alex/viejo/StarSeed-OS.AppImage %U\n";
        let t = componer_desktop(Some(previo), "\"/opt/StarSeed OS.AppImage\" %U", CLASE_WM, existe);
        assert!(t.contains("Exec=\"/opt/StarSeed OS.AppImage\" %U"));
        assert!(!t.contains("/home/alex/viejo/StarSeed-OS.AppImage"));
    }

    #[test]
    fn no_toca_exec_si_la_ruta_sigue_existiendo() {
        let previo = "[Desktop Entry]\nExec=/usr/bin/starseed-native %U\n";
        let t = componer_desktop(Some(previo), "/otra/ruta %U", CLASE_WM, existe);
        assert!(t.contains("Exec=/usr/bin/starseed-native %U"));
    }

    #[test]
    fn rellena_claves_vacias_sin_duplicarlas() {
        let previo = "[Desktop Entry]\nName=\nIcon=\n";
        let t = componer_desktop(Some(previo), "/usr/bin/starseed-native %U", CLASE_WM, existe);
        assert_eq!(t.matches("Name=").count(), 1);
        assert_eq!(t.matches("Icon=").count(), 1);
        assert!(t.contains("Name=StarSeed OS"));
        assert!(t.contains("Icon=starseed-os"));
    }

    #[test]
    fn conserva_otras_secciones_y_mete_las_claves_antes_de_ellas() {
        let previo = "[Desktop Entry]\nName=StarSeed OS\n[Desktop Action nueva]\nName=Nueva ventana\nExec=/usr/bin/starseed-native\n";
        let t = componer_desktop(Some(previo), "/usr/bin/starseed-native %U", CLASE_WM, existe);
        let pos_icono = t.find("Icon=starseed-os").unwrap();
        let pos_accion = t.find("[Desktop Action nueva]").unwrap();
        assert!(pos_icono < pos_accion, "las claves van en [Desktop Entry]");
    }

    #[test]
    fn reapertura_visible_o_pedida_siempre_abre() {
        assert_eq!(decidir_reapertura(true, false, true, None), Reapertura::Mostrar);
        assert_eq!(decidir_reapertura(false, true, true, None), Reapertura::Mostrar);
        assert_eq!(decidir_reapertura(false, false, false, None), Reapertura::Mostrar);
    }

    #[test]
    fn reapertura_en_segundo_plano_avisa_si_hubo_actualizacion() {
        assert_eq!(
            decidir_reapertura(false, false, true, Some("0.5.1")),
            Reapertura::AvisoActualizado { version: "0.5.1".to_string() }
        );
        assert_eq!(decidir_reapertura(false, false, true, Some("  ")), Reapertura::Normal);
        assert_eq!(decidir_reapertura(false, false, true, None), Reapertura::Normal);
    }

    #[test]
    fn intencion_visible_gana_y_la_oculta_avisa_sin_interrumpir() {
        assert_eq!(decidir_desde_intencion(true, true, None, true), Reapertura::Mostrar);
        assert_eq!(decidir_desde_intencion(true, true, None, false), Reapertura::Mostrar);
        assert_eq!(
            decidir_desde_intencion(true, false, Some("0.5.1"), false),
            Reapertura::AvisoActualizado { version: "0.5.1".to_string() }
        );
        assert_eq!(decidir_desde_intencion(true, false, None, true), Reapertura::Normal);
    }

    #[test]
    fn sin_intencion_decide_el_arranque() {
        assert_eq!(decidir_desde_intencion(false, false, None, false), Reapertura::Mostrar);
        assert_eq!(decidir_desde_intencion(false, false, None, true), Reapertura::Normal);
        assert_eq!(decidir_desde_intencion(false, true, None, true), Reapertura::Normal);
    }

    #[test]
    fn primer_ejecutable_entiende_comillas_y_argumentos() {
        assert_eq!(primer_ejecutable("\"/opt/StarSeed OS.AppImage\" %U").as_deref(), Some("/opt/StarSeed OS.AppImage"));
        assert_eq!(primer_ejecutable("/usr/bin/starseed-native --segundo-plano").as_deref(), Some("/usr/bin/starseed-native"));
        assert_eq!(primer_ejecutable("   "), None);
        assert_eq!(primer_ejecutable("\"sin cerrar"), None);
    }
}
