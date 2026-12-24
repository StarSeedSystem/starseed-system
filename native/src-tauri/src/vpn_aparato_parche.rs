// ═══════════════════════════════════════════════════════════════════════════
// vpn_aparato_parche — la VPN de todo el aparato en el proyecto Android que genera Tauri (VPN1224B, 2026-12-24).
// Contrato: architecture/vpn-y-malla-1223.md.
// ---------------------------------------------------------------------------
// Lo aplica build.rs tras `cargo tauri android init`, como ubicacion_parche.rs. Escribe:
//   · la biblioteca oficial de WireGuard para Android (Apache-2.0) en las dependencias de Gradle. Su propio manifiesto ya
//     declara el servicio de VPN, protegido con BIND_VPN_SERVICE;
//   · el proveedor `ArranqueVpnAparato` (queda a la escucha; no enciende nada) y el botón de los ajustes rápidos;
//   · `VpnAparatoStarSeed.kt` y las reglas de R8 que necesita la biblioteca.
// Solo std. Idempotente. Solo StarSeed OS. Interruptor de emergencia: STARSEED_SIN_VPN_ANDROID=1.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

pub use crate::ubicacion_parche::{apagado, aplica};
use crate::ubicacion_parche::{escribir_si_cambia, quitar_bloque};
use std::path::{Path, PathBuf};

const COMPONENTES_INICIO: &str = "<!-- STARSEED-VPN:COMPONENTES:INICIO (no editar: lo escribe native/src-tauri/build.rs · VPN1224B) -->";
const COMPONENTES_FIN: &str = "<!-- STARSEED-VPN:COMPONENTES:FIN -->";
const GRADLE_INICIO: &str = "// STARSEED-VPN:INICIO (no editar: lo escribe native/src-tauri/build.rs · VPN1224B)";
const GRADLE_FIN: &str = "// STARSEED-VPN:FIN";

pub const DEPENDENCIA: &str = "com.wireguard.android:tunnel:1.0.20260102";
/// Dos herramientas de esa biblioteca que solo sirven con acceso de superusuario. Son GPL y no se usan: no viajan.
const SIN_USAR: &str = "android { packaging { jniLibs { excludes += setOf(\"**/libwg.so\", \"**/libwg-quick.so\") } } }";
pub const KOTLIN: &str = include_str!("../android/VpnAparatoStarSeed.kt");
pub const REGLAS_R8: &str = include_str!("../android/vpn-aparato.pro");

fn bloque_componentes() -> String {
    format!(
        "        {COMPONENTES_INICIO}
        <provider
            android:name=\"app.starseed.nativa.ArranqueVpnAparato\"
            android:authorities=\"${{applicationId}}.starseed-vpn\"
            android:exported=\"false\"
            android:initOrder=\"60\" />
        <service
            android:name=\"app.starseed.nativa.MosaicoVpnAparato\"
            android:exported=\"true\"
            android:icon=\"@android:drawable/ic_lock_lock\"
            android:label=\"VPN de StarSeed\"
            android:permission=\"android.permission.BIND_QUICK_SETTINGS_TILE\">
            <intent-filter>
                <action android:name=\"android.service.quicksettings.action.QS_TILE\" />
            </intent-filter>
        </service>
        {COMPONENTES_FIN}
"
    )
}

pub fn parchear_manifiesto(texto: &str) -> Result<String, String> {
    let limpio = quitar_bloque(texto, COMPONENTES_INICIO, COMPONENTES_FIN);
    let cierre = limpio.rfind("</application>").ok_or("El AndroidManifest.xml no tiene </application>: ¿cambió la plantilla de Tauri?")?;
    let linea = limpio[..cierre].rfind('\n').map_or(cierre, |i| i + 1);
    Ok(format!("{}{}{}", &limpio[..linea], bloque_componentes(), &limpio[linea..]))
}

/// La biblioteca, al final del archivo. No abre otro `dependencies {`: el parche de la puerta escribe en el último.
pub fn parchear_gradle(texto: &str) -> Result<String, String> {
    let limpio = quitar_bloque(texto, GRADLE_INICIO, GRADLE_FIN);
    if !limpio.lines().any(|l| l.starts_with("dependencies {")) {
        return Err("El build.gradle.kts de la app no tiene `dependencies {`: ¿cambió la plantilla de Tauri?".into());
    }
    let salto = if limpio.ends_with('\n') { "" } else { "\n" };
    Ok(format!("{limpio}{salto}{GRADLE_INICIO}\ndependencies.add(\"implementation\", \"{DEPENDENCIA}\")\n{SIN_USAR}\n{GRADLE_FIN}\n"))
}

/// Aplica todo al proyecto Android. Devuelve los archivos que cambiaron.
pub fn aplicar(proyecto: &Path) -> Result<Vec<PathBuf>, String> {
    let app = proyecto.join("app");
    let leer = |r: &Path| std::fs::read_to_string(r).map_err(|e| format!("No se pudo leer {}: {e} (¿falta `cargo tauri android init`?)", r.display()));
    let (manifiesto, gradle) = (app.join("src/main/AndroidManifest.xml"), app.join("build.gradle.kts"));
    let escritos = [
        (manifiesto.clone(), parchear_manifiesto(&leer(&manifiesto)?)?),
        (gradle.clone(), parchear_gradle(&leer(&gradle)?)?),
        (app.join("src/main/java/app/starseed/nativa/VpnAparatoStarSeed.kt"), KOTLIN.to_string()),
        // El `proguardFiles` de la plantilla de Tauri recoge todos los .pro del módulo.
        (app.join("starseed-vpn.pro"), REGLAS_R8.to_string()),
    ];
    let mut cambiados = Vec::new();
    for (ruta, texto) in escritos {
        if escribir_si_cambia(&ruta, &texto)? {
            cambiados.push(ruta);
        }
    }
    Ok(cambiados)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use crate::vpn_aparato_logica as logica;

    const MANIFIESTO: &str = "<manifest>\n    <application\n        android:label=\"x\">\n        <activity android:name=\".MainActivity\" />\n    </application>\n</manifest>\n";
    const GRADLE: &str = "plugins {\n    id(\"rust\")\n}\n\ndependencies {\n    implementation(\"androidx.webkit:webkit:1.14.0\")\n}\n\napply(from = file(\"tauri.build.gradle.kts\"))";

    #[test]
    fn escribe_los_cuatro_archivos_una_sola_vez() {
        let d = std::env::temp_dir().join(format!("starseed-vpn-parche-{}", std::process::id()));
        std::fs::create_dir_all(d.join("app/src/main")).unwrap();
        std::fs::write(d.join("app/src/main/AndroidManifest.xml"), MANIFIESTO).unwrap();
        std::fs::write(d.join("app/build.gradle.kts"), GRADLE).unwrap();
        assert_eq!(aplicar(&d).unwrap().len(), 4);
        assert!(aplicar(&d).unwrap().is_empty(), "la segunda vez no cambia nada");
        let g = std::fs::read_to_string(d.join("app/build.gradle.kts")).unwrap();
        assert_eq!(g.matches(DEPENDENCIA).count(), 1);
        assert!(g.starts_with(GRADLE), "no toca lo de la plantilla");
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn el_boton_solo_lo_usa_android_y_nada_queda_abierto() {
        let m = parchear_manifiesto(MANIFIESTO).unwrap();
        assert!(m.find(COMPONENTES_INICIO).unwrap() < m.find("</application>").unwrap());
        assert_eq!(m.matches("android:exported=\"true\"").count(), 1);
        assert!(m.contains("android:permission=\"android.permission.BIND_QUICK_SETTINGS_TILE\""));
        // El servicio de VPN lo declara la biblioteca: dos declaraciones chocarían al unir los manifiestos.
        assert!(!m.contains("BIND_VPN_SERVICE"));
    }

    #[test]
    fn convive_con_el_parche_de_la_puerta() {
        let pasada = |t: &str| parchear_gradle(&crate::puerta_proxy_parche::parchear_gradle(t).unwrap()).unwrap();
        for plantilla in [GRADLE.to_string(), GRADLE.replace("androidx.webkit:webkit", "androidx.core:core")] {
            let una = pasada(&plantilla);
            assert_eq!(pasada(&una), una, "punto fijo");
        }
    }

    #[test]
    fn falla_en_alto_si_cambia_la_plantilla() {
        assert!(parchear_manifiesto("<manifest></manifest>").is_err());
        assert!(parchear_gradle("android {\n}\n").is_err());
    }

    #[test]
    fn kotlin_y_rust_dicen_lo_mismo() {
        for (nombre, valor) in [("CARPETA", logica::CARPETA_ANDROID), ("ESTADO", logica::ESTADO), ("PREFIJO_PETICION", logica::PREFIJO_PETICION), ("TUNEL", logica::TUNEL)] {
            assert!(KOTLIN.contains(&format!("const val {nombre} = \"{valor}\"")), "{nombre}");
        }
        for orden in logica::ORDENES_ANDROID.iter().filter(|o| **o != "estado") {
            assert!(KOTLIN.contains(&format!("\"{orden}\" ->")), "Kotlin no atiende «{orden}»");
        }
        for fase in [logica::Fase::SinPoner, logica::Fase::Apagada, logica::Fase::Conectando, logica::Fase::Encendida, logica::Fase::Error] {
            assert!(KOTLIN.contains(&serde_json::to_string(&fase).unwrap()), "Kotlin no escribe {fase:?}");
        }
        for campo in ["respuesta_a", "disponible", "permiso", "fase", "automatica", "recibidos", "enviados", "saludo_ms", "error"] {
            assert!(KOTLIN.contains(&format!("\"{campo}\"")), "Kotlin no escribe «{campo}»");
        }
    }
}
