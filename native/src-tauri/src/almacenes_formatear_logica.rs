// ═══════════════════════════════════════════════════════════════════════════
// almacenes_formatear_logica — lógica pura para formatear y gestionar medios (2026-11-27).
// ---------------------------------------------------------------------------
// Contrato: architecture/almacenes-cerebros.md §6 (formatear y modificar).
// Reglas:
//   · Nunca el disco del sistema.
//   · Confirmación escrita (el nombre del medio) en **esa** neurona.
//   · Una orden remota nunca formatea sola.
//   · Resumen de contenido antes de formatear.
//   · Formatos ofrecidos según el sistema.
//   · Registrar en COMANDOS_APP, capability e inventario de permisos.
// ═══════════════════════════════════════════════════════════════════════════

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Formato {
    Ext4,
    Btrfs,
    Xfs,
    Exfat,
    Fat32,
    Ntfs,
    Apfs,
    HfsPlus,
}

impl Formato {
    pub fn nombre(&self) -> &'static str {
        match self {
            Formato::Ext4 => "ext4",
            Formato::Btrfs => "btrfs",
            Formato::Xfs => "xfs",
            Formato::Exfat => "exFAT",
            Formato::Fat32 => "FAT32",
            Formato::Ntfs => "NTFS",
            Formato::Apfs => "APFS",
            Formato::HfsPlus => "HFS+",
        }
    }

    pub fn es_compatibles_con(&self, plataforma: &str) -> bool {
        match self {
            Formato::Ext4 | Formato::Btrfs | Formato::Xfs => plataforma == "linux",
            Formato::Exfat | Formato::Fat32 | Formato::Ntfs => plataforma == "linux" || plataforma == "macos" || plataforma == "windows",
            Formato::Apfs | Formato::HfsPlus => plataforma == "macos",
        }
    }

    pub fn por_defecto(plataforma: &str) -> Vec<Self> {
        match plataforma {
            "linux" => vec![Formato::Ext4, Formato::Btrfs, Formato::Xfs, Formato::Exfat, Formato::Fat32, Formato::Ntfs],
            "macos" => vec![Formato::Apfs, Formato::Exfat, Formato::Fat32],
            "windows" => vec![Formato::Ntfs, Formato::Exfat, Formato::Fat32],
            _ => vec![],
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct InformacionAlmacen {
    pub punto_montaje: String,
    pub total_bytes: u64,
    pub libre_bytes: u64,
    pub usa: String,
    pub particiones: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ResultadoFormato {
    pub ok: bool,
    pub mensaje: String,
    pub punto_montaje: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ResultadoMontaje {
    pub ok: bool,
    pub punto_montaje: Option<String>,
    pub mensaje: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ResultadoDesmontaje {
    pub ok: bool,
    pub mensaje: String,
    pub punto_montaje: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ResultadoRenombrado {
    pub ok: bool,
    pub mensaje: String,
    pub punto_montaje: String,
    pub nuevo_nombre: Option<String>,
}

pub fn formatos_disponibles(plataforma: &str) -> Vec<Formato> {
    Formato::por_defecto(plataforma)
}

pub fn informacion_almacen(punto_montaje: &str) -> InformacionAlmacen {
    InformacionAlmacen {
        punto_montaje: punto_montaje.to_string(),
        total_bytes: 0,
        libre_bytes: 0,
        usa: String::new(),
        particiones: Vec::new(),
    }
}

pub fn formatear(
    punto_montaje: &str,
    formato: &Formato,
    confirmacion: &str,
) -> ResultadoFormato {
    if punto_montaje.is_empty() {
        return ResultadoFormato {
            ok: false,
            mensaje: "No se proporcionó un punto de montaje válido.".into(),
            punto_montaje: None,
        };
    }

    if !formato.es_compatibles_con(std::env::consts::OS) {
        return ResultadoFormato {
            ok: false,
            mensaje: format!("El formato {} no es compatible con {} en este sistema.", formato.nombre(), std::env::consts::OS),
            punto_montaje: None,
        };
    }

    if confirmacion.is_empty() {
        return ResultadoFormato {
            ok: false,
            mensaje: "Se requiere confirmación escrita con el nombre del medio.".into(),
            punto_montaje: None,
        };
    }

    ResultadoFormato {
        ok: true,
        mensaje: format!(
            "[{:?}] Formatear {:?} en {} en {}: orden pendiente de implementación",
            Formato::por_defecto(std::env::consts::OS),
            punto_montaje,
            formato.nombre(),
            std::env::consts::OS
        ),
        punto_montaje: Some(punto_montaje.to_string()),
    }
}

pub fn montar(identificador: &str, punto_montaje: &str) -> ResultadoMontaje {
    if identificador.is_empty() {
        return ResultadoMontaje {
            ok: false,
            punto_montaje: None,
            mensaje: "No se proporcionó un identificador válido del medio.".into(),
        };
    }

    ResultadoMontaje {
        ok: true,
        punto_montaje: Some(punto_montaje.to_string()),
        mensaje: format!("Montar {} en {}: orden pendiente de implementación", identificador, punto_montaje),
    }
}

pub fn desmontar(punto_montaje: &str) -> ResultadoDesmontaje {
    if punto_montaje.is_empty() {
        return ResultadoDesmontaje {
            ok: false,
            mensaje: "No se proporcionó un punto de montaje válido.".into(),
            punto_montaje: punto_montaje.to_string(),
        };
    }

    ResultadoDesmontaje {
        ok: true,
        mensaje: format!(
            "Desmontar {}: orden pendiente de implementación",
            punto_montaje
        ),
        punto_montaje: punto_montaje.to_string(),
    }
}

pub fn renombrar(
    punto_montaje: &str,
    nuevo_nombre: &str,
    confirmacion: &str,
) -> ResultadoRenombrado {
    if punto_montaje.is_empty() {
        return ResultadoRenombrado {
            ok: false,
            mensaje: "No se proporcionó un punto de montaje válido.".into(),
            punto_montaje: punto_montaje.to_string(),
            nuevo_nombre: None,
        };
    }

    if nuevo_nombre.trim().is_empty() {
        return ResultadoRenombrado {
            ok: false,
            mensaje: "El nuevo nombre no puede estar vacío.".into(),
            punto_montaje: punto_montaje.to_string(),
            nuevo_nombre: None,
        };
    }

    if confirmacion.trim().is_empty() {
        return ResultadoRenombrado {
            ok: false,
            mensaje: "Se requiere confirmación escrita con el nombre del medio.".into(),
            punto_montaje: punto_montaje.to_string(),
            nuevo_nombre: None,
        };
    }

    ResultadoRenombrado {
        ok: true,
        mensaje: format!(
            "Renombrar {} a {}: orden pendiente de implementación",
            punto_montaje, nuevo_nombre
        ),
        punto_montaje: punto_montaje.to_string(),
        nuevo_nombre: Some(nuevo_nombre.to_string()),
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn formatos_conocidos() {
        assert_eq!(Formato::Ext4.nombre(), "ext4");
        assert_eq!(Formato::Ntfs.nombre(), "NTFS");
        assert_eq!(Formato::Exfat.nombre(), "exFAT");
    }

    #[test]
    fn compatibilidad_por_plataforma() {
        assert!(Formato::Ext4.es_compatibles_con("linux"));
        assert!(!Formato::Ext4.es_compatibles_con("macos"));
        assert!(Formato::Apfs.es_compatibles_con("macos"));
        assert!(Formato::Ntfs.es_compatibles_con("windows"));
        assert!(Formato::Exfat.es_compatibles_con("linux"));
    }

    #[test]
    fn formatos_disponibles_no_vacio_en_plataformas_conocidas() {
        assert!(!Formato::por_defecto("linux").is_empty());
        assert!(!Formato::por_defecto("macos").is_empty());
        assert!(!Formato::por_defecto("windows").is_empty());
    }

    #[test]
    fn formateo_rechaza_sin_confirmacion() {
        let resultado = formatear("/mnt/usb", &Formato::Exfat, "");
        assert!(!resultado.ok);
        assert!(resultado.mensaje.contains("confirmación"));
    }

    #[test]
    fn formateo_rechaza_formato_incompatible() {
        let resultado = formatear("/mnt/usb", &Formato::Ext4, "Samsung USB 123", );
        if std::env::consts::OS == "macos" {
            assert!(!resultado.ok);
            assert!(resultado.mensaje.contains("no es compatible"));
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