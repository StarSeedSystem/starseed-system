// ═══════════════════════════════════════════════════════════════════════════
// integracion_escritorio_linux_logica — Lógica pura de la integración de escritorio Linux (LNX1128A).
// Sin E/S, solo std + serde. Se prueba en cualquier sistema.
// ═══════════════════════════════════════════════════════════════════════════

use serde::{Deserialize, Serialize};
use std::path::Path;

pub const APP_ID: &str = "starseed-os";
pub const APP_NAME: &str = "StarSeed OS";
pub const WM_CLASS: &str = "starseed-os";
pub const DESKTOP_FILE_NAME: &str = "starseed-os.desktop";
pub const AUTOSTART_FILE_NAME: &str = "StarSeed OS.desktop";

pub const TAMANOS_ICONO: &[u32] = &[16, 32, 48, 64, 128, 256, 512];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum AccionDesktop {
    Crear,
    Completar { faltan_campos: Vec<String>, exec_invalido: bool },
    Respetar,
}

/// Decide qué hacer con el .desktop basándose en su contenido actual y la ruta real del ejecutable.
pub fn decidir_accion_desktop(contenido_actual: Option<&str>, ruta_ejecutable_real: &str) -> AccionDesktop {
    let Some(contenido) = contenido_actual else {
        return AccionDesktop::Crear;
    };

    let mut faltan_campos = Vec::new();
    let mut exec_invalido = false;

    let campos_requeridos = [
        ("Name=", APP_NAME),
        ("Icon=", APP_ID),
        ("StartupWMClass=", WM_CLASS),
        ("Categories=", "Network;Utility;"),
        ("StartupNotify=", "true"),
    ];

    for (clave, valor_esperado) in campos_requeridos {
        if !contenido.lines().any(|l| l.trim_start().starts_with(clave) && l.contains(valor_esperado)) {
            faltan_campos.push(format!("{clave}{valor_esperado}"));
        }
    }

    let exec_valido = contenido.lines().any(|l| {
        let l = l.trim_start();
        l.starts_with("Exec=") && {
            let exec_part = &l["Exec=".len()..];
            let ruta = exec_part.split_whitespace().next().unwrap_or("");
            Path::new(ruta).exists() || ruta == ruta_ejecutable_real
        }
    });
    if !exec_valido {
        exec_invalido = true;
    }

    if faltan_campos.is_empty() && !exec_invalido {
        AccionDesktop::Respetar
    } else {
        AccionDesktop::Completar { faltan_campos, exec_invalido }
    }
}

/// Genera el contenido completo del .desktop.
pub fn generar_contenido_desktop(ruta_ejecutable: &str, args: &str) -> String {
    format!(
        r#"[Desktop Entry]
Type=Application
Name={name}
GenericName=Sistema Operativo Social Descentralizado
Comment=StarSeed OS — el sistema operativo social descentralizado de la Sociedad StarSeed
Exec={exec} {args}
Icon={icon}
Terminal=false
StartupNotify=true
StartupWMClass={wm_class}
Categories={categories}
Keywords=StarSeed;OS;Social;Descentralizado;Red;
X-AppImage-Version=0.5.0
"#,
        name = APP_NAME,
        exec = ruta_ejecutable,
        args = args,
        icon = APP_ID,
        wm_class = WM_CLASS,
        categories = "Network;Utility;"
    )
}

/// Genera el contenido del autostart (.desktop en ~/.config/autostart/).
pub fn generar_contenido_autostart(ruta_ejecutable: &str, segundo_plano: bool) -> String {
    let args = if segundo_plano { "--segundo-plano" } else { "" };
    format!(
        r#"[Desktop Entry]
Type=Application
Name=StarSeed OS
Comment=StarSeed OS — antenas en segundo plano
Exec={exec} {args}
Icon={icon}
Terminal=false
NoDisplay=true
X-GNOME-Autostart-enabled=true
StartupWMClass={wm_class}
"#,
        exec = ruta_ejecutable,
        args = args,
        icon = APP_ID,
        wm_class = WM_CLASS
    )
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn decidir_crear_cuando_no_existe() {
        let accion = decidir_accion_desktop(None, "/ruta/real");
        assert_eq!(accion, AccionDesktop::Crear);
    }

    #[test]
    fn decidir_respetar_cuando_completo_y_valido() {
        let contenido = r#"[Desktop Entry]
Type=Application
Name=StarSeed OS
Icon=starseed-os
Exec=/ruta/real %U
Terminal=false
StartupNotify=true
StartupWMClass=starseed-os
Categories=Network;Utility;
"#;
        let accion = decidir_accion_desktop(Some(contenido), "/ruta/real");
        assert_eq!(accion, AccionDesktop::Respetar);
    }

    #[test]
    fn decidir_completar_cuando_falta_name() {
        let contenido = r#"[Desktop Entry]
Type=Application
Icon=starseed-os
Exec=/ruta/real %U
Terminal=false
StartupNotify=true
StartupWMClass=starseed-os
Categories=Network;Utility;
"#;
        let accion = decidir_accion_desktop(Some(contenido), "/ruta/real");
        match accion {
            AccionDesktop::Completar { faltan_campos, .. } => {
                assert!(faltan_campos.iter().any(|c| c.contains("Name=")));
            }
            _ => panic!("Se esperaba Completar"),
        }
    }

    #[test]
    fn decidir_completar_cuando_exec_invalido() {
        let contenido = r#"[Desktop Entry]
Type=Application
Name=StarSeed OS
Icon=starseed-os
Exec=/ruta/que/no/existe %U
Terminal=false
StartupNotify=true
StartupWMClass=starseed-os
Categories=Network;Utility;
"#;
        let accion = decidir_accion_desktop(Some(contenido), "/ruta/real");
        match accion {
            AccionDesktop::Completar { exec_invalido, .. } => {
                assert!(exec_invalido);
            }
            _ => panic!("Se esperaba Completar con exec_invalido"),
        }
    }

    #[test]
    fn generar_contenido_desktop_tiene_campos_requeridos() {
        let contenido = generar_contenido_desktop("/opt/StarSeed-OS.AppImage", "%U");
        assert!(contenido.contains("Name=StarSeed OS"));
        assert!(contenido.contains("Icon=starseed-os"));
        assert!(contenido.contains("Exec=/opt/StarSeed-OS.AppImage %U"));
        assert!(contenido.contains("StartupWMClass=starseed-os"));
        assert!(contenido.contains("Categories=Network;Utility;"));
        assert!(contenido.contains("StartupNotify=true"));
    }

    #[test]
    fn generar_contenido_autostart_con_segundo_plano() {
        let contenido = generar_contenido_autostart("/opt/StarSeed-OS.AppImage", true);
        assert!(contenido.contains("Exec=/opt/StarSeed-OS.AppImage --segundo-plano"));
        assert!(contenido.contains("NoDisplay=true"));
        assert!(contenido.contains("X-GNOME-Autostart-enabled=true"));
    }

    #[test]
    fn generar_contenido_autostart_sin_segundo_plano() {
        let contenido = generar_contenido_autostart("/opt/StarSeed-OS.AppImage", false);
        assert!(contenido.contains("Exec=/opt/StarSeed-OS.AppImage "));
        assert!(!contenido.contains("--segundo-plano"));
    }
}