// ═══════════════════════════════════════════════════════════════════════════
// encendido — «Encenderse solo tras un corte de luz» (ENC1222A).
// Contrato: architecture/encendido-tras-corte.md.
// ---------------------------------------------------------------------------
// Mide y cambia lo que cada sistema deja cambiar. Lo que solo puede hacer la persona (BIOS, quitar
// el cifrado, una clavija) se dice; nunca se da por hecho. Los cambios pasan por el diálogo de
// administrador del sistema (pkexec en Linux, osascript en macOS).
// ═══════════════════════════════════════════════════════════════════════════
#![allow(dead_code)]

use serde::Serialize;

/// El guion de Linux viaja DENTRO de la app.
pub const GUION_ENCENDIDO_LINUX: &str = include_str!("../recursos/encendido-linux.sh");

/// De fábrica, todo aparato con StarSeed OS es un nodo y se abre a la vista al encender.
pub fn abrir_de_fabrica() -> bool {
    true
}

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
pub struct EstadoEncendido {
    /// «mac-escritorio» | «mac-portatil» | «linux» | «windows» | «android».
    pub clase: String,
    /// La app tiene un interruptor que cambia algo aquí.
    pub automatico: bool,
    pub activo: bool,
    /// Linux: «encendera» | «firmware» | «sin-comprobar» | «fallo». Vacío en el resto o sin medir.
    pub placa: String,
    /// La sesión entra sola al encender (None = no se sabe).
    pub sesion_sola: Option<bool>,
    /// macOS: el disco pide contraseña antes de arrancar (None = no se sabe o no aplica).
    pub disco_cifrado: Option<bool>,
    /// StarSeed OS se abre a la vista al encender (None = todavía no se sabe).
    pub abre: Option<bool>,
    /// Android: falta «Mostrar sobre otras apps», sin el que no puede abrirse sola.
    pub falta_superposicion: bool,
}

/// Lee `clave=valor` del estado que deja el guion de Linux. Pura.
pub fn linux_de(texto: &str) -> EstadoEncendido {
    let v = |clave: &str| {
        texto
            .lines()
            .find_map(|l| l.split_once('=').filter(|(k, _)| k.trim() == clave).map(|(_, v)| v.trim().to_string()))
            .unwrap_or_default()
    };
    let activo = v("activo") == "si";
    EstadoEncendido {
        clase: "linux".into(),
        automatico: true,
        activo,
        placa: if activo { v("placa") } else { String::new() },
        sesion_sola: match v("sesion").as_str() {
            "si" => Some(true),
            "no" => Some(false),
            _ => None,
        },
        ..Default::default()
    }
}

/// Estado de un Mac desde `pmset -g cap`, `pmset -g custom`, `fdesetup status` y `autoLoginUser`. Pura.
/// Un portátil no ofrece `autorestart`: tiene batería y arranca al conectarlo a la corriente.
pub fn mac_de(cap: &str, custom: &str, fdesetup: &str, autologin: &str) -> EstadoEncendido {
    let escritorio = cap.lines().any(|l| l.trim() == "autorestart");
    let puesto = custom.lines().any(|l| {
        let mut c = l.split_whitespace();
        c.next() == Some("autorestart") && c.next() == Some("1")
    });
    let disco_cifrado = if fdesetup.contains("FileVault is On") {
        Some(true)
    } else if fdesetup.contains("FileVault is Off") {
        Some(false)
    } else {
        None
    };
    EstadoEncendido {
        clase: if escritorio { "mac-escritorio" } else { "mac-portatil" }.into(),
        automatico: escritorio,
        activo: escritorio && puesto,
        // Con FileVault macOS desactiva la entrada automática, diga lo que diga la preferencia.
        sesion_sola: Some(!autologin.trim().is_empty() && disco_cifrado != Some(true)),
        disco_cifrado,
        ..Default::default()
    }
}

/// Orden que corre como administrador en un Mac de sobremesa. `autorestartatconnect` solo existe en modelos nuevos.
pub fn orden_mac(activo: bool) -> String {
    let n = u8::from(activo);
    format!("/usr/bin/pmset -a autorestart {n}; r=$?; /usr/bin/pmset autorestartatconnect {n} >/dev/null 2>&1; exit $r")
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn salida(programa: &str, args: &[&str]) -> String {
    std::process::Command::new(programa)
        .args(args)
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default()
}

fn estado() -> Option<EstadoEncendido> {
    #[cfg(target_os = "linux")]
    {
        let texto = std::fs::read_to_string("/var/lib/starseed-encendido/estado").unwrap_or_default();
        return Some(linux_de(&texto));
    }
    #[cfg(target_os = "macos")]
    {
        return Some(mac_de(
            &salida("/usr/bin/pmset", &["-g", "cap"]),
            &salida("/usr/bin/pmset", &["-g", "custom"]),
            &salida("/usr/bin/fdesetup", &["status"]),
            &salida("/usr/bin/defaults", &["read", "/Library/Preferences/com.apple.loginwindow", "autoLoginUser"]),
        ));
    }
    #[cfg(target_os = "windows")]
    {
        return Some(EstadoEncendido { clase: "windows".into(), ..Default::default() });
    }
    #[cfg(target_os = "android")]
    {
        let dir = crate::android::dir_datos()?;
        let superposicion = crate::android::leer_servicio(&dir).and_then(|s| s.superposicion);
        return Some(EstadoEncendido {
            clase: "android".into(),
            abre: Some(crate::android::leer_preferencia(&dir).abrir),
            falta_superposicion: superposicion == Some(false),
            ..Default::default()
        });
    }
    #[allow(unreachable_code)]
    None
}

/// Enciende o apaga «encenderse solo». `Ok(false)` = la persona cerró el diálogo del sistema.
fn fijar(activo: bool) -> Result<bool, String> {
    #[cfg(target_os = "linux")]
    {
        let arg = if activo { "--activar" } else { "--desactivar" };
        return crate::permisos_sistema::lanzar_guion("encendido-linux", GUION_ENCENDIDO_LINUX, &[arg]);
    }
    #[cfg(target_os = "macos")]
    {
        if !estado().map(|e| e.automatico).unwrap_or(false) {
            return Err("Este Mac es portátil: tiene batería y arranca solo al conectarlo a la corriente.".into());
        }
        let guion = format!("do shell script \"{}\" with administrator privileges", orden_mac(activo));
        let r = std::process::Command::new("/usr/bin/osascript")
            .args(["-e", &guion])
            .output()
            .map_err(|e| format!("No se pudo abrir el diálogo del sistema: {e}"))?;
        if r.status.success() {
            return Ok(true);
        }
        let error = String::from_utf8_lossy(&r.stderr).to_string();
        // -128 = la persona pulsó Cancelar.
        return if error.contains("-128") { Ok(false) } else { Err(format!("macOS no dejó cambiarlo: {}", error.trim())) };
    }
    #[allow(unreachable_code)]
    {
        let _ = activo;
        Err("En este sistema la app no puede cambiarlo.".into())
    }
}

/// Qué deja hacer este sistema y cómo está. Aparte del resto de permisos: en macOS lanza programas y aquellos se sondean.
#[tauri::command]
pub async fn encendido_estado(app: tauri::AppHandle) -> Option<EstadoEncendido> {
    tauri::async_runtime::spawn_blocking(move || {
        #[allow(unused_mut)]
        let mut e = estado()?;
        #[cfg(desktop)]
        {
            e.abre = Some(crate::segundo_plano::abre_al_encender(&app));
        }
        let _ = &app;
        Some(e)
    })
    .await
    .ok()
    .flatten()
}

/// Abrir StarSeed OS a la vista al encender el equipo, o dejarlo en segundo plano.
#[tauri::command]
pub fn encendido_abrir(app: tauri::AppHandle, abrir: bool) -> Result<(), String> {
    #[cfg(desktop)]
    {
        crate::segundo_plano::fijar_abrir(&app, abrir)?;
        // El guion de Linux quita `--segundo-plano` del arranque (para apps anteriores): reescribirlo lo devuelve.
        use tauri_plugin_autostart::ManagerExt;
        let arranque = app.autolaunch();
        if arranque.is_enabled().unwrap_or(false) {
            arranque.enable().map_err(|e| format!("El sistema no dejó cambiar el arranque: {e}"))?;
        }
    }
    #[cfg(target_os = "android")]
    {
        let _ = &app;
        let dir = crate::android::dir_datos().ok_or("Este APK no trae el servicio de antenas.")?;
        let p = crate::android::PreferenciaAndroid { abrir, ..crate::android::leer_preferencia(&dir) };
        crate::android::guardar_preferencia(&dir, p)?;
    }
    #[cfg(not(any(desktop, target_os = "android")))]
    let _ = (app, abrir);
    Ok(())
}

/// Fuera del hilo de la ventana: el diálogo de administrador y el guion pueden tardar minutos.
#[tauri::command]
pub async fn encendido_fijar(activo: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || fijar(activo)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn linux_lee_el_estado_del_guion() {
        let e = linux_de("activo=si\nplaca=encendera\nsesion=si\napp=si\n");
        assert!(e.activo && e.automatico);
        assert_eq!(e.placa, "encendera");
        assert_eq!(e.sesion_sola, Some(true));
        let n = linux_de("");
        assert!(!n.activo);
        assert_eq!((n.placa.as_str(), n.sesion_sola), ("", None));
    }

    #[test]
    fn un_mac_portatil_no_ofrece_interruptor() {
        // Salida real de un MacBook Air M1 (macOS 26.3.1).
        let cap = "Capabilities for AC Power:\n displaysleep\n disksleep\n sleep\n womp\n standby\n";
        let e = mac_de(cap, "AC Power:\n sleep                1\n", "FileVault is On.\n", "");
        assert_eq!(e.clase, "mac-portatil");
        assert!(!e.automatico && !e.activo);
        assert_eq!(e.disco_cifrado, Some(true));
        assert_eq!(e.sesion_sola, Some(false));
    }

    #[test]
    fn un_mac_de_sobremesa_dice_si_esta_puesto() {
        let cap = "Capabilities for AC Power:\n sleep\n autorestart\n";
        let e = mac_de(cap, "AC Power:\n autorestart          1\n", "FileVault is Off.\n", "persona\n");
        assert_eq!(e.clase, "mac-escritorio");
        assert!(e.automatico && e.activo);
        assert_eq!(e.sesion_sola, Some(true));
        assert!(!mac_de(cap, " autorestart 0\n", "", "").activo);
        // `autorestartatconnect 1` no es `autorestart 1`.
        assert!(!mac_de(cap, " autorestartatconnect 1\n", "", "").activo);
    }

    #[test]
    fn la_orden_del_mac_no_lleva_comillas_que_rompan_applescript() {
        for a in [true, false] {
            assert!(!orden_mac(a).contains('"') && !orden_mac(a).contains('\\'));
        }
        assert!(orden_mac(true).contains("autorestart 1;"));
    }

    #[test]
    fn el_guion_solo_toca_el_bit_0_y_chipsets_comprobados() {
        assert!(GUION_ENCENDIDO_LINUX.contains("a4.b=$valor:01"));
        assert!(GUION_ENCENDIDO_LINUX.contains("0x8086:0x1c49"));
    }
}
