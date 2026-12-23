// ═══════════════════════════════════════════════════════════════════════════
// abrir_con_parche — «Abrir con StarSeed OS» en el proyecto Android que genera Tauri (ABR1223, 2026-12-23).
// Contrato: architecture/abrir-con-starseed-os-1223.md. Como nfc_parche.rs: build.rs lo aplica tras `cargo tauri
// android init`. Escribe la actividad `AbrirConStarSeed` (Compartir, compartir varios y «Abrir con», para cualquier
// tipo de archivo) y su Kotlin. No pide permisos: la app que comparte da acceso solo a ese archivo.
// Solo std (lo usa build.rs con `#[path]`). Idempotente. Solo StarSeed OS. Apagado: STARSEED_SIN_ABRIR_CON_ANDROID=1.
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use std::path::{Path, PathBuf};

pub const PAQUETE_OS: &str = "app.starseed.os";
const INICIO: &str = "<!-- STARSEED-ABRIR-CON:INICIO (no editar: lo escribe native/src-tauri/build.rs · ABR1223) -->";
const FIN: &str = "<!-- STARSEED-ABRIR-CON:FIN -->";

pub const KOTLIN: &str = include_str!("../android/AbrirConStarSeed.kt");

/// `STARSEED_SIN_ABRIR_CON_ANDROID`: cualquier valor salvo vacío, «0» o «false» lo apaga.
pub fn apagado(valor: Option<&str>) -> bool {
    valor.map(|v| v.trim().to_lowercase()).is_some_and(|v| !(v.is_empty() || v == "0" || v == "false"))
}

/// Solo StarSeed OS (sin las comillas invertidas que Tauri añade a palabras reservadas de Kotlin).
pub fn aplica(paquete: &str) -> bool {
    paquete.replace('`', "") == PAQUETE_OS
}

fn quitar_bloque(texto: &str) -> String {
    let (Some(a), Some(b)) = (texto.find(INICIO), texto.find(FIN)) else { return texto.to_string() };
    if b < a {
        return texto.to_string();
    }
    let desde = texto[..a].rfind('\n').map(|i| i + 1).unwrap_or(a);
    let mut hasta = b + FIN.len();
    if texto[hasta..].starts_with('\n') {
        hasta += 1;
    }
    format!("{}{}", &texto[..desde], &texto[hasta..])
}

/// Sin `BROWSABLE`: una página web no puede abrirla con un enlace.
pub fn bloque() -> String {
    let filtro = |accion: &str, esquemas: &[&str]| {
        let mut s = format!("            <intent-filter>\n                <action android:name=\"android.intent.action.{accion}\" />\n                <category android:name=\"android.intent.category.DEFAULT\" />\n");
        for e in esquemas {
            s.push_str(&format!("                <data android:scheme=\"{e}\" />\n"));
        }
        s.push_str("                <data android:mimeType=\"*/*\" />\n            </intent-filter>\n");
        s
    };
    format!(
        "        {INICIO}
        <activity
            android:name=\"app.starseed.nativa.AbrirConStarSeed\"
            android:label=\"Abrir con StarSeed OS\"
            android:exported=\"true\"
            android:excludeFromRecents=\"true\"
            android:taskAffinity=\"\"
            android:theme=\"@android:style/Theme.Translucent.NoTitleBar\">
{}{}{}        </activity>
        {FIN}
",
        filtro("SEND", &[]),
        filtro("SEND_MULTIPLE", &[]),
        filtro("VIEW", &["content", "file"])
    )
}

/// Manifiesto con el bloque antes de `</application>` (sustituye el que hubiera).
pub fn parchear_manifiesto(texto: &str) -> Result<String, String> {
    let limpio = quitar_bloque(texto);
    let cierre = limpio.rfind("</application>").ok_or("El AndroidManifest.xml no tiene </application>: ¿cambió la plantilla de Tauri?")?;
    let linea = limpio[..cierre].rfind('\n').map(|i| i + 1).unwrap_or(cierre);
    Ok(format!("{}{}{}", &limpio[..linea], bloque(), &limpio[linea..]))
}

fn escribir_si_cambia(ruta: &Path, contenido: &str) -> Result<bool, String> {
    if std::fs::read_to_string(ruta).map(|t| t == contenido).unwrap_or(false) {
        return Ok(false);
    }
    if let Some(dir) = ruta.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("No se pudo crear {}: {e}", dir.display()))?;
    }
    let tmp = ruta.with_extension("starseed-tmp");
    std::fs::write(&tmp, contenido).map_err(|e| format!("No se pudo escribir {}: {e}", tmp.display()))?;
    std::fs::rename(&tmp, ruta).map_err(|e| format!("No se pudo colocar {}: {e}", ruta.display()))?;
    Ok(true)
}

/// Aplica todo al proyecto Android. Devuelve los archivos que cambiaron.
pub fn aplicar(proyecto: &Path) -> Result<Vec<PathBuf>, String> {
    let principal = proyecto.join("app/src/main");
    let manifiesto = principal.join("AndroidManifest.xml");
    let texto = std::fs::read_to_string(&manifiesto)
        .map_err(|e| format!("No se pudo leer {}: {e} (¿falta `cargo tauri android init`?)", manifiesto.display()))?;
    let mut cambiados = Vec::new();
    for (ruta, contenido) in [
        (manifiesto, parchear_manifiesto(&texto)?),
        (principal.join("java/app/starseed/nativa/AbrirConStarSeed.kt"), KOTLIN.to_string()),
    ] {
        if escribir_si_cambia(&ruta, &contenido)? {
            cambiados.push(ruta);
        }
    }
    Ok(cambiados)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const PLANTILLA: &str = "<?xml version=\"1.0\"?>\n<manifest>\n    <application\n        android:label=\"@string/app_name\">\n        <activity android:name=\".MainActivity\" />\n    </application>\n</manifest>\n";

    #[test]
    fn declara_abrir_y_compartir_para_cualquier_tipo_y_es_idempotente() {
        let m = parchear_manifiesto(PLANTILLA).unwrap();
        assert!(m.find("MainActivity").unwrap() < m.find(INICIO).unwrap() && m.find(FIN).unwrap() < m.rfind("</application>").unwrap());
        for a in ["SEND\"", "SEND_MULTIPLE\"", "VIEW\""] {
            assert!(m.contains(&format!("android.intent.action.{a}")), "{a}");
        }
        assert_eq!(m.matches("android:mimeType=\"*/*\"").count(), 3);
        assert!(m.contains("android:label=\"Abrir con StarSeed OS\"") && !m.contains("BROWSABLE"));
        assert_eq!(parchear_manifiesto(&m).unwrap(), m);
        assert!(parchear_manifiesto("<manifest/>").is_err());
    }

    #[test]
    fn kotlin_y_rust_hablan_del_mismo_buzon() {
        assert!(KOTLIN.contains(&format!("ENLACE = \"{}\"", crate::enlaces_app::ENLACE_ARCHIVOS)));
        assert!(KOTLIN.contains("CARPETA = \"abrir-con\"") && KOTLIN.contains("BUZON = \"buzon\""));
        assert!(KOTLIN.contains(&format!("MAX_ARCHIVOS = {}", crate::archivos_abiertos_logica::MAX_ARCHIVOS)));
        assert!(!KOTLIN.contains("HttpURLConnection") && !KOTLIN.contains("OkHttp"));
    }

    #[test]
    fn interruptor_y_paquete() {
        assert!(!apagado(None) && !apagado(Some("0")) && apagado(Some("1")));
        assert!(aplica("app.starseed.os") && !aplica("app.starseed.cafe"));
    }
}
