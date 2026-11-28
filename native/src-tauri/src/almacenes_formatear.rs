// ═══════════════════════════════════════════════════════════════════════════
// almacenes_formatear — comandos Tauri para formatear y gestionar medios (2026-11-27).
// ---------------------------------------------------------------------------
// Contrato: architecture/almacenes-cerebros.md §6 (formatear y modificar).
// Pegamento fino entre Tauri y la lógica pura (almacenes_formatear_logica).
// ═══════════════════════════════════════════════════════════════════════════

use crate::almacenes_formatear_logica::{
    desmontar, formatear, informacion_almacen, montar, renombrar, Formato, InformacionAlmacen,
    ResultadoDesmontaje, ResultadoFormato, ResultadoMontaje, ResultadoRenombrado,
};
use serde::Serialize;
use tauri::command;

#[derive(Serialize, Clone, Debug)]
pub struct FormatoRespuesta {
    pub nombre: String,
    pub compatible_linux: bool,
    pub compatible_macos: bool,
    pub compatible_windows: bool,
}

impl From<Formato> for FormatoRespuesta {
    fn from(f: Formato) -> Self {
        FormatoRespuesta {
            nombre: f.nombre().to_string(),
            compatible_linux: f.es_compatibles_con("linux"),
            compatible_macos: f.es_compatibles_con("macos"),
            compatible_windows: f.es_compatibles_con("windows"),
        }
    }
}

#[command]
pub async fn almacenes_formatos_disponibles() -> Result<Vec<FormatoRespuesta>, String> {
    let plataforma = std::env::consts::OS;
    let formatos = Formato::por_defecto(plataforma);
    Ok(formatos.into_iter().map(FormatoRespuesta::from).collect())
}

#[command]
pub async fn almacenes_informacion(
    punto_montaje: String,
) -> Result<InformacionAlmacen, String> {
    if punto_montaje.is_empty() {
        return Err("Se requiere un punto de montaje válido.".into());
    }
    Ok(informacion_almacen(&punto_montaje))
}

#[command]
pub async fn almacenes_formatear(
    punto_montaje: String,
    formato: String,
    confirmacion: String,
) -> Result<ResultadoFormato, String> {
    let formato_enum = match formato.to_lowercase().as_str() {
        "ext4" => Formato::Ext4,
        "btrfs" => Formato::Btrfs,
        "xfs" => Formato::Xfs,
        "exfat" => Formato::Exfat,
        "fat32" => Formato::Fat32,
        "ntfs" => Formato::Ntfs,
        "apfs" => Formato::Apfs,
        "hfs+" => Formato::HfsPlus,
        _ => return Err(format!("Formato desconocido: {}. Usa uno de: ext4, btrfs, xfs, exfat, fat32, ntfs, apfs, hfs+", formato)),
    };

    if !formato_enum.es_compatibles_con(std::env::consts::OS) {
        return Err(format!(
            "El formato {} no es compatible con {} en este sistema.",
            formato_enum.nombre(),
            std::env::consts::OS
        ));
    }

    if confirmacion.trim().is_empty() {
        return Err("Se requiere confirmación escrita con el nombre del medio.".into());
    }

    Ok(formatear(&punto_montaje, &formato_enum, &confirmacion))
}

#[command]
pub async fn almacenes_montar(
    identificador: String,
    punto_montaje: String,
) -> Result<ResultadoMontaje, String> {
    if identificador.is_empty() {
        return Err("Se requiere un identificador válido del medio.".into());
    }
    if punto_montaje.is_empty() {
        return Err("Se requiere un punto de montaje válido.".into());
    }

    Ok(montar(&identificador, &punto_montaje))
}

#[command]
pub async fn almacenes_desmontar(
    punto_montaje: String,
) -> Result<ResultadoDesmontaje, String> {
    if punto_montaje.is_empty() {
        return Err("Se requiere un punto de montaje válido.".into());
    }
    Ok(desmontar(&punto_montaje))
}

#[command]
pub async fn almacenes_renombrar(
    punto_montaje: String,
    nuevo_nombre: String,
    confirmacion: String,
) -> Result<ResultadoRenombrado, String> {
    if punto_montaje.is_empty() {
        return Err("Se requiere un punto de montaje válido.".into());
    }
    if nuevo_nombre.trim().is_empty() {
        return Err("El nuevo nombre no puede estar vacío.".into());
    }
    if confirmacion.trim().is_empty() {
        return Err("Se requiere confirmación escrita con el nombre del medio.".into());
    }
    Ok(renombrar(&punto_montaje, &nuevo_nombre, &confirmacion))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn formato_respuesta_serializable() {
        let f = Formato::Ext4;
        let r: FormatoRespuesta = f.into();
        let json = serde_json::to_string(&r).unwrap();
        assert!(json.contains("nombre"));
        assert!(json.contains("compatible_linux"));
    }

    #[test]
    fn almacenes_formatos_logicos() {
        let plataforma = std::env::consts::OS;
        let formatos = Formato::por_defecto(plataforma);
        if !formatos.is_empty() {
            for f in &formatos {
                assert!(!f.nombre().is_empty());
                assert!(f.es_compatibles_con(plataforma));
            }
        }
    }

    #[test]
    fn desmontar_rechaza_punto_vacio() {
        let resultado = desmontar("");
        assert!(!resultado.ok);
        assert!(resultado.mensaje.contains("punto de montaje"));
    }

    #[test]
    fn montar_rechaza_identificador_vacio() {
        let resultado = montar("", "/mnt/new");
        assert!(!resultado.ok);
        assert!(resultado.mensaje.contains("identificador"));
    }

    #[test]
    fn renombrar_rechaza_punto_vacio() {
        let resultado = renombrar("", "Nuevo", "Confirmación");
        assert!(!resultado.ok);
        assert!(resultado.mensaje.contains("punto de montaje"));
    }

    #[test]
    fn renombrar_rechaza_nombre_vacio() {
        let resultado = renombrar("/mnt/usb", "", "Confirmación");
        assert!(!resultado.ok);
        assert!(resultado.mensaje.contains("nombre no puede"));
    }

    #[test]
    fn renombrar_rechaza_sin_confirmacion() {
        let resultado = renombrar("/mnt/usb", "Nuevo", "");
        assert!(!resultado.ok);
        assert!(resultado.mensaje.contains("confirmación"));
    }

    #[test]
    fn renombrar_ok_con_confirmacion() {
        let resultado = renombrar("/mnt/usb", "NuevoNombre", "Samsung USB 123");
        assert!(resultado.ok);
        assert!(resultado.mensaje.contains("Renombrar"));
        assert_eq!(resultado.nuevo_nombre, Some("NuevoNombre".to_string()));
    }
}
