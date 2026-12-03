// ═══════════════════════════════════════════════════════════════════════════
// aparato_huella_parche — la huella del aparato en el proyecto Android (NEU1125A-d1).
// Contrato: architecture/neuronas-un-aparato.md, NEU1125A-d1.
// ---------------------------------------------------------------------------
// Inyecta en el proyecto Android:
//   · El proveedor `ArranqueAparatoHuella` (ContentProvider que arranca al crear el proceso).
//   · `AparatoHuellaStarSeed.kt` que lee Settings.Secure.ANDROID_ID y devuelve la huella SHA-256+sal.
// Solo std (lo usa build.rs con `#[path]`). Idempotente. Solo StarSeed OS.
// Interruptor de emergencia: STARSEED_SIN_APARATO_HUELLA_ANDROID=1.
/// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

use std::path::{Path, PathBuf};

pub const PAQUETE_OS: &str = "app.starseed.os";

const PERMISOS_INICIO: &str = "<!-- STARSEED-APARATO-HUELLA:PERMISOS:INICIO (no editar: lo escribe native/src-tauri/build.rs · NEU1125A-d1) -->";
const PERMISOS_FIN: &str = "<!-- STARSEED-APARATO-HUELLA:PERMISOS:FIN -->";
const COMPONENTES_INICIO: &str = "<!-- STARSEED-APARATO-HUELLA:COMPONENTES:INICIO (no editar: lo escribe native/src-tauri/build.rs · NEU1125A-d1) -->";
const COMPONENTES_FIN: &str = "<!-- STARSEED-APARATO-HUELLA:COMPONENTES:FIN -->";

pub const COMPONENTES: [&str; 1] = ["app.starseed.nativa.ArranqueAparatoHuella"];

pub const KOTLIN: &str = include_str!("../android/AparatoHuellaStarSeed.kt");

/// `STARSEED_SIN_APARATO_HUELLA_ANDROID`: cualquier valor salvo vacío, «0» o «false» lo apaga.
pub fn apagado(valor: Option<&str>) -> bool {
    match valor.map(|v| v.trim().to_lowercase()) {
        Some(v) => !(v.is_empty() || v == "0" || v == "false"),
        None => false,
    }
}

fn quitar_bloque(texto: &str, inicio: &str, fin: &str) -> String {
    let (Some(a), Some(b)) = (texto.find(inicio), texto.find(fin)) else { return texto.to_string() };
    if b < a {
        return texto.to_string();
    }
    let desde = texto[..a].rfind('\n').map(|i| i + 1).unwrap_or(a);
    let mut hasta = b + fin.len();
    if texto[hasta..].starts_with('\n') {
        hasta += 1;
    }
    format!("{}{}", &texto[..desde], &texto[hasta..])
}

fn ya_declarado(manifiesto: &str, nombre: &str) -> bool {
    manifiesto.contains(&format!("\"{nombre}\""))
}

/// Bloque de permisos: no necesita permisos adicionales (ANDROID_ID no requiere permiso).
pub fn bloque_permisos(manifiesto_sin_bloques: &str) -> String {
    let mut s = format!("    {PERMISOS_INICIO}\n");
    s.push_str(&format!("    {PERMISOS_FIN}\n"));
    s
}

pub fn bloque_componentes() -> String {
    format!(
        "        {COMPONENTES_INICIO}
        <provider
            android:name=\"app.starseed.nativa.ArranqueAparatoHuella\"
            android:authorities=\"${{applicationId}}.starseed-aparato-huella\"
            android:exported=\"false\"
            android:initOrder=\"10\" />
        {COMPONENTES_FIN}
"
    )
}

/// Manifiesto con los dos bloques (sustituye los que hubiera): permisos antes de la línea de
/// `<application`, componentes antes de la de `</application>`.
pub fn parchear_manifiesto(texto: &str) -> Result<String, String> {
    let limpio = quitar_bloque(&quitar_bloque(texto, PERMISOS_INICIO, PERMISOS_FIN), COMPONENTES_INICIO, COMPONENTES_FIN);
    let app = limpio
        .find("<application")
        .ok_or("El AndroidManifest.xml no tiene <application>: ¿cambió la plantilla de Tauri?")?;
    let linea_app = limpio[..app].rfind('\n').map(|i| i + 1).unwrap_or(app);
    let cierre = limpio
        .rfind("</application>")
        .ok_or("El AndroidManifest.xml no tiene </application>")?;
    let mut resultado = String::with_capacity(limpio.len() + 512);
    resultado.push_str(&limpio[..linea_app]);
    resultado.push_str(&bloque_permisos(&limpio));
    resultado.push_str(&limpio[linea_app..cierre]);
    resultado.push_str(&bloque_componentes());
    resultado.push_str(&limpio[cierre..]);
    Ok(resultado)
}

/// Copia `AparatoHuellaStarSeed.kt` al proyecto Android.
pub fn copiar_kotlin(proyecto: &Path) -> Result<Vec<PathBuf>, String> {
    let destino = proyecto.join("app/src/main/java/app/starseed/nativa/AparatoHuellaStarSeed.kt");
    if let Some(padre) = destino.parent() {
        std::fs::create_dir_all(padre).map_err(|e| format!("Crear directorio: {e}"))?;
    }
    std::fs::write(&destino, KOTLIN).map_err(|e| format!("Escribir AparatoHuellaStarSeed.kt: {e}"))?;
    Ok(vec![destino])
}

/// Aplica el parche completo al proyecto Android.
pub fn aplicar(proyecto: &Path) -> Result<Vec<PathBuf>, String> {
    let mut cambiados = Vec::new();
    let manifiesto = proyecto.join("app/src/main/AndroidManifest.xml");
    let texto = std::fs::read_to_string(&manifiesto).map_err(|e| format!("Leer AndroidManifest.xml: {e}"))?;
    let nuevo = parchear_manifiesto(&texto)?;
    if nuevo != texto {
        std::fs::write(&manifiesto, nuevo).map_err(|e| format!("Escribir AndroidManifest.xml: {e}"))?;
        cambiados.push(manifiesto);
    }
    let kt = copiar_kotlin(proyecto)?;
    cambiados.extend(kt);
    Ok(cambiados)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn parchear_manifiesto_añade_bloques() {
        let manifiesto = r#"<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="app.starseed.os">
    <application
        android:name="app.starseed.nativa.ArranqueStarSeed"
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:theme="@style/Theme.StarSeed">
        <activity
            android:name="app.starseed.nativa.MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>"#;
        let resultado = parchear_manifiesto(manifiesto).unwrap();
        assert!(resultado.contains("STARSEED-APARATO-HUELLA:PERMISOS:INICIO"));
        assert!(resultado.contains("STARSEED-APARATO-HUELLA:COMPONENTES:INICIO"));
        assert!(resultado.contains("ArranqueAparatoHuella"));
        assert!(resultado.contains("starseed-aparato-huella"));
    }

    #[test]
    fn parchear_manifiesto_es_idempotente() {
        let manifiesto = r#"<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="app.starseed.os">
    <application
        android:name="app.starseed.nativa.ArranqueStarSeed"
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:theme="@style/Theme.StarSeed">
        <activity
            android:name="app.starseed.nativa.MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>"#;
        let primera = parchear_manifiesto(manifiesto).unwrap();
        let segunda = parchear_manifiesto(&primera).unwrap();
        assert_eq!(primera, segunda);
    }

    #[test]
    fn bloque_permisos_no_añade_permisos() {
        let manifiesto = r#"<manifest></manifest>"#;
        let bloque = bloque_permisos(manifiesto);
        assert!(bloque.contains("STARSEED-APARATO-HUELLA:PERMISOS:INICIO"));
        assert!(bloque.contains("STARSEED-APARATO-HUELLA:PERMISOS:FIN"));
        // No debe añadir uses-permission
        assert!(!bloque.contains("uses-permission"));
    }
}
