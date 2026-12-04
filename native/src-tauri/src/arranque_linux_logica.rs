// ═══════════════════════════════════════════════════════════════════════════
// arranque_linux_logica — lógica pura del arranque en Linux (LNX1118WC · 2026-11-18).
// Contrato: esta tarea. Solo std: se prueba en cualquier sistema.
// ---------------------------------------------------------------------------
// Qué decide esta lógica (sin tocar el sistema):
//   · si la GPU es «vieja» a partir del texto de /sys/class/drm o lspci;
//   · si hay que poner WEBKIT_DISABLE_DMABUF_RENDERER=1 (cuando no está definido y la GPU es vieja o desconocida);
//   · política de reintentos de carga del webview: cuántos, cuánto esperar y cuándo cargar la interfaz incluida;
//   · la línea que se escribe en enlaces.log al caer al respaldo;
//   · si no queda ninguna pantalla conectada, a partir de la lista de conectores (CAP1125D).
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

/// Extrae todos los pares (vendedor, dispositivo) PCI del texto.
/// Acepta dos formatos:
///   - `PCI_ID=vvvv:dddd` (uevent de /sys/class/drm), prefijo case-insensitive
///   - `[vvvv:dddd]` (salida de lspci -nn)
/// Los valores son hexadecimales, mayúsculas o minúsculas.
pub fn ids_pci(texto: &str) -> Vec<(u16, u16)> {
    let mut ids = Vec::new();
    const PCI_ID_PREFIX: &str = "PCI_ID=";
    for line in texto.lines() {
        // Buscar PCI_ID=vvvv:dddd (case-insensitive prefix)
        let line_lower = line.to_ascii_lowercase();
        if let Some(_rest_lower) = line_lower.strip_prefix("pci_id=") {
            // Usar la longitud del prefijo original (7) para cortar la línea original
            let rest = &line[PCI_ID_PREFIX.len()..];
            if let Some((v_str, d_str)) = rest.split_once(':') {
                if let (Ok(v), Ok(d)) = (u16::from_str_radix(v_str, 16), u16::from_str_radix(d_str, 16)) {
                    ids.push((v, d));
                }
            }
        }
        // Buscar [vvvv:dddd] en cualquier parte de la línea (lspci -nn)
        let mut start = 0;
        while let Some(open) = line[start..].find('[') {
            let abs_open = start + open;
            if let Some(close) = line[abs_open..].find(']') {
                let abs_close = abs_open + close;
                let inside = &line[abs_open + 1..abs_close];
                if let Some((v_str, d_str)) = inside.split_once(':') {
                    if let (Ok(v), Ok(d)) = (u16::from_str_radix(v_str, 16), u16::from_str_radix(d_str, 16)) {
                        ids.push((v, d));
                    }
                }
                start = abs_close + 1;
            } else {
                break;
            }
        }
    }
    ids
}

/// Tabla de IDs de dispositivo Intel (vendedor 0x8086) clasificados por generación.
/// ANTIGUA = hasta Ivy Bridge incluida.
/// MODERNA = Haswell en adelante.
/// Un ID de Intel que no está en la tabla → Desconocida (nunca Moderna por descarte).
const INTEL_ANTIGUA_IDS: &[(u16, u16)] = &[
    // Ironlake (1ª gen Core, 2010)
    (0x0042, 0x0042),
    (0x0046, 0x0046),
    // Sandy Bridge (2ª gen, 2011) — 0x0102..=0x0126
    (0x0102, 0x0126),
    // Ivy Bridge (3ª gen, 2012) — 0x0152..=0x016A
    (0x0152, 0x016A),
    // GMA viejas (pre-Core)
    (0x2562, 0x2E92),
    (0x3577, 0x3577),
    (0x3582, 0x3582),
    (0xA001, 0xA012),
    // Bay Trail / Valley View (2013, arquitectónicamente pre-Haswell)
    (0x0F30, 0x0F33),
];

const INTEL_MODERNA_IDS: &[(u16, u16)] = &[
    // Haswell (4ª gen, 2013) — 0x04xx, 0x0Axx, 0x0Cxx, 0x0Dxx
    (0x0400, 0x04FF),
    (0x0A00, 0x0AFF),
    (0x0C00, 0x0CFF),
    (0x0D00, 0x0DFF),
    // Broadwell (5ª gen, 2014) — 0x16xx
    (0x1600, 0x16FF),
    // Skylake (6ª gen, 2015) — 0x19xx
    (0x1900, 0x19FF),
    // Kaby Lake (7ª gen, 2016) — 0x59xx
    (0x5900, 0x59FF),
    // Coffee Lake (8ª/9ª gen, 2017) — 0x3Exx, 0x9Bxx, 0x8Axx, 0x9Axx
    (0x3E00, 0x3EFF),
    (0x9B00, 0x9BFF),
    (0x8A00, 0x8AFF),
    (0x9A00, 0x9AFF),
    // Comet Lake / Rocket Lake / Tiger Lake / Alder Lake / Raptor Lake — 0x46xx, 0xA7xx, 0x56xx, 0x7Dxx, 0x64xx
    (0x4600, 0x46FF),
    (0xA700, 0xA7FF),
    (0x5600, 0x56FF),
    (0x7D00, 0x7DFF),
    (0x6400, 0x64FF),
];

/// Clasifica un ID de dispositivo Intel (vendedor 0x8086) según la tabla de rangos.
fn clasificar_intel_por_id(dispositivo: u16) -> TipoGpu {
    for &(ini, fin) in INTEL_ANTIGUA_IDS {
        if dispositivo >= ini && dispositivo <= fin {
            return TipoGpu::Antigua;
        }
    }
    for &(ini, fin) in INTEL_MODERNA_IDS {
        if dispositivo >= ini && dispositivo <= fin {
            return TipoGpu::Moderna;
        }
    }
    TipoGpu::Desconocida
}

/// GPU conocidas que NO necesitan DMABUF desactivado (modernas, a partir de ~2015).
/// Si la GPU NO está en esta lista y se puede identificar, se considera «vieja».
const GPU_MODERNAS: &[&str] = &[
    // Intel: Gen 9 (Skylake, 2015) en adelante
    "HD Graphics 5",     // 500 series (Apollo Lake, 2016)
    "HD Graphics 6",     // 600 series (Kaby Lake, 2017)
    "UHD Graphics 6",    // 600 series
    "UHD Graphics 7",    // 700 series (Ice Lake, 2019)
    "Iris Plus",         // 2017+
    "Iris Xe",           // 2020+
    "Arc",               // 2022+
    // AMD: GCN 3 (2015) en adelante / RDNA
    "Radeon RX 4",       // Polaris (2016)
    "Radeon RX 5",       // Polaris refresh (2017)
    "Radeon RX 5",       // Vega (2017)
    "Radeon RX 6",       // RDNA2 (2020)
    "Radeon RX 7",       // RDNA3 (2022)
    "Radeon Pro",        // Workstation modernas
    "RDNA",              // Arquitectura RDNA
    "Vega",              // Vega (2017)
    // NVIDIA: Maxwell (2014) en adelante — conservador: Pascal (2016)+
    "GeForce GTX 10",    // Pascal (2016)
    "GeForce GTX 16",    // Turing (2019)
    "GeForce RTX 20",    // Turing (2018)
    "GeForce RTX 30",    // Ampere (2020)
    "GeForce RTX 40",    // Ada (2022)
    "Quadro P",          // Pascal workstation
    "Quadro RTX",        // Turing workstation
    "Quadro A",          // Ampere workstation
    "Tesla P",           // Pascal datacenter
    "Tesla T",           // Turing datacenter
    "Tesla A",           // Ampere datacenter
    "Tesla H",           // Hopper datacenter
];

/// Palabras que indican GPU integradas antiguas de Intel (pre-Gen 9, antes de 2015).
const GPU_INTEL_ANTIGUAS: &[&str] = &[
    "HD Graphics 2",     // Sandy Bridge (2011)
    "HD Graphics 3",     // Ivy Bridge (2012)
    "HD Graphics 4",     // Haswell (2013)
    "HD Graphics 4400",  // Haswell
    "HD Graphics 4600",  // Haswell
    "HD Graphics 5000",  // Haswell (iris)
    "HD Graphics 5100",  // Haswell (iris)
    "HD Graphics 5200",  // Haswell (iris pro)
    "Iris Graphics 5100",// Haswell
    "Iris Pro Graphics 5200", // Haswell
    "HD Graphics (",     // Genéricas sin número (suelen ser antiguas)
    "HD Graphics [0-9]$", // HD Graphics 1, 2, 3, 4 sin sufijo de serie moderna
];

/// Palabras que indican GPU antiguas de AMD (pre-GCN 3, antes de 2015).
const GPU_AMD_ANTIGUAS: &[&str] = &[
    "Radeon HD 5",       // Evergreen (2009)
    "Radeon HD 6",       // Northern Islands (2010)
    "Radeon HD 7",       // Southern Islands (2011)
    "Radeon HD 8",       // Sea Islands (2013)
    "Radeon R5 ",        // Sea Islands rebrand (2013)
    "Radeon R7 ",        // Sea Islands rebrand (2013)
    "Radeon R9 2",       // Hawaii (2013) — límite
    "Radeon R9 3",       // Hawaii rebrand (2015) — límite
];

/// Palabras que indican GPU antiguas de NVIDIA (pre-Pascal, antes de 2016).
const GPU_NVIDIA_ANTIGUAS: &[&str] = &[
    "GeForce GTX 4",     // Fermi (2010)
    "GeForce GTX 5",     // Fermi (2011)
    "GeForce GTX 6",     // Kepler (2012)
    "GeForce GTX 7",     // Kepler (2013)
    "GeForce GTX 8",     // Kepler/Mobile (2014)
    "GeForce GTX 9",     // Maxwell (2014) — límite
    "Quadro K",          // Kepler workstation
    "Quadro M",          // Maxwell workstation
    "Tesla K",           // Kepler datacenter
    "Tesla M",           // Maxwell datacenter
];

/// Resultado de la detección de GPU.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TipoGpu {
    /// GPU moderna conocida: no hace falta desactivar DMABUF.
    Moderna,
    /// GPU antigua conocida: hay que desactivar DMABUF.
    Antigua,
    /// No se pudo determinar (sin acceso a /sys/class/drm ni lspci, o salida vacía/irreconocible).
    Desconocida,
}

/// Decide si la GPU es moderna, antigua o desconocida a partir del texto bruto de /sys/class/drm o lspci.
/// `texto` puede venir de `std::fs::read_to_string("/sys/class/drm/.../device/uevent")` o de `lspci -nn`.
pub fn detectar_tipo_gpu(texto: &str) -> TipoGpu {
    // 1) Primero: IDs PCI (más fiables que nombres comerciales).
    for (vendedor, dispositivo) in ids_pci(texto) {
        if vendedor == 0x8086 {
            // Intel: clasificar por ID de dispositivo según tabla de rangos.
            return clasificar_intel_por_id(dispositivo);
        }
        // AMD (0x1002) y NVIDIA (0x10DE) se siguen clasificando por nombre más abajo.
    }

    // 2) Segundo: nombres comerciales (comportamiento original).
    let t = texto.to_lowercase();

    // Primero: buscar coincidencias claras de GPU modernas.
    for g in GPU_MODERNAS {
        if t.contains(&g.to_lowercase()) {
            return TipoGpu::Moderna;
        }
    }

    // Segundo: buscar coincidencias claras de GPU antiguas.
    for g in GPU_INTEL_ANTIGUAS {
        if t.contains(&g.to_lowercase()) {
            return TipoGpu::Antigua;
        }
    }
    for g in GPU_AMD_ANTIGUAS {
        if t.contains(&g.to_lowercase()) {
            return TipoGpu::Antigua;
        }
    }
    for g in GPU_NVIDIA_ANTIGUAS {
        if t.contains(&g.to_lowercase()) {
            return TipoGpu::Antigua;
        }
    }

    // Tercero: si hay texto que pinta a GPU pero no coincide con ninguna lista → desconocida.
    // Palabras clave que sugieren que SÍ hay info de GPU pero no la reconocemos.
    let palabras_gpu = [
        "vga", "3d", "display", "graphics", "gpu", "radeon", "geforce", "quadro", "tesla",
        "intel", "amd", "nvidia", "iris", "hd graphics", "uhd graphics",
    ];
    for p in palabras_gpu {
        if t.contains(p) {
            return TipoGpu::Desconocida;
        }
    }

    // Sin texto relevante → desconocida (no se pudo leer nada).
    TipoGpu::Desconocida
}

/// Decide si hay que poner `WEBKIT_DISABLE_DMABUF_RENDERER=1`.
/// Regla: si la variable YA está definida (cualquier valor no vacío), no se toca.
/// Si NO está definida: se pone a "1" cuando la GPU es `Antigua` o `Desconocida`.
/// `valor_existente` es `Some(valor)` si la variable de entorno ya existe, `None` si no.
pub fn decidir_dmabuf(valor_existente: Option<&str>, tipo_gpu: TipoGpu) -> Option<String> {
    // Si ya está definida (incluso "0"), respetar la decisión del usuario/entorno.
    if let Some(v) = valor_existente {
        if !v.trim().is_empty() {
            return None;
        }
    }
    // Si no está definida o está vacía: activar para GPU antigua o desconocida.
    match tipo_gpu {
        TipoGpu::Antigua | TipoGpu::Desconocida => Some("1".to_string()),
        TipoGpu::Moderna => None,
    }
}

/// Parámetros de la política de reintentos.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PoliticaReintentos {
    /// Número máximo de intentos (incluye el primero).
    pub max_intentos: u32,
    /// Espera base en milisegundos (se multiplica por 2^intento).
    pub espera_base_ms: u64,
    /// Tope de espera en milisegundos.
    pub espera_tope_ms: u64,
}

impl Default for PoliticaReintentos {
    fn default() -> Self {
        Self {
            max_intentos: 3,
            espera_base_ms: 1_000, // 1 s, 2 s, 4 s…
            espera_tope_ms: 30_000,
        }
    }
}

/// Qué hacer tras un fallo de carga.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AccionTrasFallo {
    /// Reintentar después de `espera_ms` milisegundos.
    Reintentar { intento: u32, espera_ms: u64 },
    /// Cargar la interfaz incluida (fallback) y registrar en enlaces.log.
    CargarRespaldo { causa: String },
    /// No hacer nada (p. ej. error irrecuperable sin red).
    Nada,
}

/// Decide qué hacer tras un fallo de carga del webview.
/// `intento` es 1-based (1 = primer intento fallido).
/// `hay_red` indica si hay conectividad de red (ping/DNS/TCP a algún host conocido).
/// `es_error_interno_webkit` es true si el fallo es la página «WebKit encountered an internal error».
/// `causa` es una descripción corta del fallo (para el log).
pub fn decidir_reintento(
    intento: u32,
    hay_red: bool,
    es_error_interno_webkit: bool,
    causa: &str,
    politica: PoliticaReintentos,
) -> AccionTrasFallo {
    // Si ya se agotaron los intentos → respaldo.
    if intento >= politica.max_intentos {
        return AccionTrasFallo::CargarRespaldo {
            causa: format!("{causa} (intentos={})", politica.max_intentos),
        };
    }

    // Si no hay red y no es error interno de WebKit (p. ej. DNS, timeout de red), no reintentar.
    if !hay_red && !es_error_interno_webkit {
        return AccionTrasFallo::Nada;
    }

    // Calcular espera con backoff exponencial: base * 2^(intento-1), con tope.
    let factor = 2u64.saturating_pow((intento - 1).min(63));
    let espera = politica.espera_base_ms.saturating_mul(factor).min(politica.espera_tope_ms);

    AccionTrasFallo::Reintentar { intento: intento + 1, espera_ms: espera }
}

/// Genera la línea que se escribe en `enlaces.log` al cargar el respaldo.
/// Formato: `arranque webview-fallo intento=N causa=…`
pub fn linea_log_fallo(intento: u32, causa: &str) -> String {
    format!("arranque webview-fallo intento={intento} causa={causa}")
}

/// Decide si el nodo NO tiene ninguna pantalla conectada a partir de los estados
/// leídos de `/sys/class/drm/card*-*/status` (uno por conector).
///
/// - `Some(false)` si al menos un conector está `connected` (hay pantalla);
/// - `Some(true)` si hay conectores y TODOS están `disconnected` (monitor apagado/desconectado);
/// - `None` si no hay estados o alguno no se entiende: se desconoce, como hasta hoy.
///
/// No toca el sistema: solo interpreta la lista que le pasan (puro y probado).
pub fn decidir_sin_pantalla<S: AsRef<str>>(estados: &[S]) -> Option<bool> {
    let limpios: Vec<&str> = estados
        .iter()
        .map(|e| e.as_ref().trim())
        .filter(|e| !e.is_empty())
        .collect();

    if limpios.is_empty() {
        return None;
    }
    if limpios.iter().any(|e| e.eq_ignore_ascii_case("connected")) {
        return Some(false);
    }
    if limpios.iter().all(|e| e.eq_ignore_ascii_case("disconnected")) {
        return Some(true);
    }
    None
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn gpu_moderna_intel_skylake() {
        let txt = "DRIVER=i915\nPCI_CLASS=030000\nPCI_ID=8086:1912\nPCI_SUBSYS_ID=1028:0706\nPCI_SLOT_NAME=0000:00:02.0\nMODALIAS=pci:v00008086d00001912sv00001028sd00000706bc03sc00i00\n";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Moderna);
    }

    #[test]
    fn gpu_moderna_amd_polaris() {
        let txt = "03:00.0 VGA compatible controller [0300]: Advanced Micro Devices, Inc. [AMD/ATI] Ellesmere [Radeon RX 470/480/570/580] [1002:67df]";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Moderna);
    }

    #[test]
    fn gpu_moderna_nvidia_pascal() {
        let txt = "01:00.0 VGA compatible controller: NVIDIA Corporation GP104 [GeForce GTX 1070] [10de:1b81]";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Moderna);
    }

    #[test]
    fn gpu_antigua_intel_hd3000() {
        let txt = "00:02.0 VGA compatible controller: Intel Corporation 2nd Generation Core Processor Family Integrated Graphics Controller [8086:0126]";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Antigua);
    }

    #[test]
    fn gpu_antigua_intel_hd4000() {
        let txt = "PCI_ID=8086:0166\nDRIVER=i915\n"; // HD Graphics 4000 (Ivy Bridge)
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Antigua);
    }

    #[test]
    fn gpu_antigua_amd_hd6000() {
        let txt = "Radeon HD 6630M";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Antigua);
    }

    #[test]
    fn gpu_antigua_nvidia_fermi() {
        let txt = "GeForce GTX 480";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Antigua);
    }

    #[test]
    fn gpu_desconocida_texto_vacio() {
        assert_eq!(detectar_tipo_gpu(""), TipoGpu::Desconocida);
    }

    #[test]
    fn gpu_desconocida_sin_palabras_clave() {
        assert_eq!(detectar_tipo_gpu("algo sin sentido"), TipoGpu::Desconocida);
    }

    #[test]
    fn gpu_desconocida_reconocible_pero_no_en_listas() {
        // Una GPU que contiene "graphics" pero no está en ninguna lista.
        let txt = "Unknown Graphics Controller XYZ";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Desconocida);
    }

    #[test]
    fn dmabuf_ya_definida_no_se_toca() {
        assert_eq!(decidir_dmabuf(Some("0"), TipoGpu::Antigua), None);
        assert_eq!(decidir_dmabuf(Some("1"), TipoGpu::Moderna), None);
        assert_eq!(decidir_dmabuf(Some("cualquier_cosa"), TipoGpu::Desconocida), None);
    }

    #[test]
    fn dmabuf_vacia_se_trata_como_no_definida() {
        assert_eq!(decidir_dmabuf(Some(""), TipoGpu::Antigua), Some("1".to_string()));
        assert_eq!(decidir_dmabuf(Some("   "), TipoGpu::Moderna), None);
    }

    #[test]
    fn dmabuf_no_definida_gpu_antigua_activa() {
        assert_eq!(decidir_dmabuf(None, TipoGpu::Antigua), Some("1".to_string()));
    }

    #[test]
    fn dmabuf_no_definida_gpu_desconocida_activa() {
        assert_eq!(decidir_dmabuf(None, TipoGpu::Desconocida), Some("1".to_string()));
    }

    #[test]
    fn dmabuf_no_definida_gpu_moderna_no_activa() {
        assert_eq!(decidir_dmabuf(None, TipoGpu::Moderna), None);
    }

    #[test]
    fn reintento_primer_fallo_con_red() {
        let p = PoliticaReintentos::default();
        let r = decidir_reintento(1, true, false, "timeout", p);
        assert!(matches!(r, AccionTrasFallo::Reintentar { intento: 2, espera_ms: 1_000 }));
    }

    #[test]
    fn reintento_segundo_fallo_con_red_backoff() {
        let p = PoliticaReintentos::default();
        let r = decidir_reintento(2, true, false, "timeout", p);
        assert!(matches!(r, AccionTrasFallo::Reintentar { intento: 3, espera_ms: 2_000 }));
    }

    #[test]
    fn reintento_tercer_fallo_agota_intentos_carga_respaldo() {
        let p = PoliticaReintentos::default();
        let r = decidir_reintento(3, true, false, "timeout", p);
        assert!(matches!(r, AccionTrasFallo::CargarRespaldo { causa } if causa.contains("intentos=3")));
    }

    #[test]
    fn reintento_sin_red_y_no_error_interno_no_reintenta() {
        let p = PoliticaReintentos::default();
        let r = decidir_reintento(1, false, false, "dns_failed", p);
        assert_eq!(r, AccionTrasFallo::Nada);
    }

    #[test]
    fn reintento_sin_red_pero_error_interno_webkit_sí_reintenta() {
        let p = PoliticaReintentos::default();
        let r = decidir_reintento(1, false, true, "WebKit internal error", p);
        assert!(matches!(r, AccionTrasFallo::Reintentar { intento: 2, espera_ms: 1_000 }));
    }

    #[test]
    fn espera_tope_no_se_pasa() {
        let p = PoliticaReintentos { espera_base_ms: 10_000, espera_tope_ms: 15_000, ..Default::default() };
        // intento 2: 10_000 * 2 = 20_000 > tope 15_000
        let r = decidir_reintento(2, true, false, "x", p);
        assert!(matches!(r, AccionTrasFallo::Reintentar { espera_ms: 15_000, .. }));
    }

    #[test]
    fn linea_log_formato_correcto() {
        let linea = linea_log_fallo(3, "WebKit internal error");
        assert_eq!(linea, "arranque webview-fallo intento=3 causa=WebKit internal error");
    }

    #[test]
    fn politica_por_defecto_valores_esperados() {
        let p = PoliticaReintentos::default();
        assert_eq!(p.max_intentos, 3);
        assert_eq!(p.espera_base_ms, 1_000);
        assert_eq!(p.espera_tope_ms, 30_000);
    }

    #[test]
    fn sin_pantalla_cuando_todos_los_conectores_estan_desconectados() {
        // Maggabox con el monitor apagado: /sys/class/drm/card0-*/status.
        assert_eq!(
            decidir_sin_pantalla(&["disconnected\n", "disconnected", "  disconnected  "]),
            Some(true)
        );
    }

    #[test]
    fn hay_pantalla_si_al_menos_un_conector_esta_conectado() {
        assert_eq!(
            decidir_sin_pantalla(&["disconnected", "connected\n"]),
            Some(false)
        );
    }

    #[test]
    fn sin_conectores_o_vacio_se_desconoce() {
        assert_eq!(decidir_sin_pantalla::<&str>(&[]), None);
        assert_eq!(decidir_sin_pantalla(&["", "   \n"]), None);
    }

    #[test]
    fn estados_que_no_se_entienden_no_se_inventan() {
        assert_eq!(decidir_sin_pantalla(&["unknown"]), None);
        assert_eq!(decidir_sin_pantalla(&["disabled"]), None);
        assert_eq!(decidir_sin_pantalla(&["disconnected", "unknown"]), None);
    }

    #[test]
    fn mayusculas_y_espacios_no_importan() {
        assert_eq!(decidir_sin_pantalla(&["DISCONNECTED\n"]), Some(true));
        assert_eq!(decidir_sin_pantalla(&[" Connected \n"]), Some(false));
    }
<<<<<<< HEAD

    #[test]
    fn ids_pci_extrae_formato_uevent() {
        let txt = "DRIVER=i915\nPCI_ID=8086:0166\nPCI_SUBSYS_ID=1028:0706\n";
        let ids = ids_pci(txt);
        assert_eq!(ids, vec![(0x8086, 0x0166)]);
    }

    #[test]
    fn ids_pci_extrae_formato_lspci() {
        let txt = "00:02.0 VGA compatible controller [0300]: Intel Corporation HD Graphics 4000 [8086:0166]";
        let ids = ids_pci(txt);
        assert_eq!(ids, vec![(0x8086, 0x0166)]);
    }

    #[test]
    fn ids_pci_extrae_varios() {
        let txt = "PCI_ID=8086:0126\n01:00.0 3D controller [0302]: NVIDIA Corporation GP107M [GeForce GTX 1050 Mobile] [10de:1c8d]";
        let ids = ids_pci(txt);
        assert_eq!(ids, vec![(0x8086, 0x0126), (0x10de, 0x1c8d)]);
    }

    #[test]
    fn ids_pci_case_insensitive() {
        let txt = "PCI_ID=8086:1912\npci_id=1002:67df\n[8086:0126]";
        let ids = ids_pci(txt);
        assert_eq!(ids, vec![(0x8086, 0x1912), (0x1002, 0x67df), (0x8086, 0x0126)]);
    }

    #[test]
    fn gpu_intel_limite_sandy_bridge_0126_antigua() {
        // 0x0126 = Sandy Bridge (HD 3000) → Antigua
        let txt = "PCI_ID=8086:0126";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Antigua);
    }

    #[test]
    fn gpu_intel_limite_ivy_bridge_016a_antigua() {
        // 0x016A = Ivy Bridge (HD 4000 upper) → Antigua
        let txt = "PCI_ID=8086:016A";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Antigua);
    }

    #[test]
    fn gpu_intel_limite_haswell_0402_moderna() {
        // 0x0402 = Haswell (HD 4600) → Moderna
        let txt = "PCI_ID=8086:0402";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Moderna);
    }

    #[test]
    fn gpu_intel_fuera_de_tabla_desconocida() {
        // 0xFFFF = ID inventado fuera de cualquier rango → Desconocida
        let txt = "PCI_ID=8086:FFFF";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Desconocida);
    }

    #[test]
    fn gpu_dos_gpus_intel_antigua_mas_nvidia_moderna() {
        // Intel HD 3000 (antigua) + NVIDIA GTX 1050 (moderna)
        // El orden de prioridad: IDs primero (Intel antigua), luego nombres (NVIDIA moderna).
        // Como el código actual con nombres daría Moderna (GTX 10xx está en GPU_MODERNAS),
        // y los IDs dan Antigua (Intel 0x0126), el primer ID Intel gana → Antigua.
        // Si se invierte el orden en el texto, sigue ganando el primer ID Intel.
        let txt = "PCI_ID=8086:0126\n01:00.0 VGA compatible controller: NVIDIA Corporation GP107 [GeForce GTX 1050] [10de:1c81]";
        assert_eq!(detectar_tipo_gpu(txt), TipoGpu::Antigua);
    }
=======
>>>>>>> 7ed602b6b (salvavidas · CAP1125D: trabajo del agente antes de las puertas (tsc / vitest))
}