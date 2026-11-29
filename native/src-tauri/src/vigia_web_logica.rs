//! (AUT1129) Vigía del contenido web — la parte PURA (sin Tauri, sin hilos, sin reloj).
//!
//! Principio del dueño: «no puede ser que falle de tal manera que no pueda usar nada de la app, si es una app autónoma».
//! El 29-11 a las 13:01 murió el `WebKitWebProcess` de la Maggabox (Linux, 3,9 GB) justo tras un relevo de capa y la
//! ventana se quedó EN BLANCO 3,5 horas con `starseed-native` y el Node vivos: nadie la recargó.
//!
//! Dos vías la recargan ahora (`vigia_web.rs`):
//! · Linux: la señal `web-process-terminated` de WebKitGTK (macOS ya recarga solo: tauri-runtime-wry 2.12 engancha
//!   `webViewWebContentProcessDidTerminate` y llama a `reload()`; Windows/WebView2 no hace nada → el latido).
//! · Todas las de escritorio: la web llama a `web_latido` cada 15 s; si el último latido es demasiado viejo, la ventana
//!   vuelve a la entrada del servidor local.
//! Las dos comparten el tope: 3 recargas en 10 min; a la cuarta, una línea de «me rindo» y ya no hay bucle (se rearma
//! solo cuando vuelve a llegar un latido: la página se recuperó por otra vía).

/// Cada cuánto late la web (lo usa `src/lib/nativa/latido-web.ts`; aquí solo para las pruebas y el registro).
#[allow(dead_code)]
pub const LATIDO_MS: u64 = 15_000;
/// Sin latido durante esto con la ventana VISIBLE → la página está muerta o colgada (5 latidos perdidos).
pub const SIN_LATIDO_VISIBLE_MS: u64 = 75_000;
/// Con la ventana oculta o minimizada el motor frena los temporizadores de la página: se espera más.
pub const SIN_LATIDO_OCULTA_MS: u64 = 4 * 60_000;
/// Ventana del tope de recargas.
pub const VENTANA_RECARGAS_MS: u64 = 10 * 60_000;
/// Recargas permitidas dentro de la ventana; la siguiente es «me rindo».
pub const MAX_RECARGAS: usize = 3;
/// Cada cuánto mira el hilo vigía.
pub const PASO_VIGIA_MS: u64 = 5_000;
/// Antes de recargar se SONDEA la página (`window.__starseedLatidoYa()` por `eval`, que no frena el motor aunque la
/// ventana esté oculta): una página viva late enseguida. Solo si tras esto sigue callada, se recarga. Así una página
/// oculta con los temporizadores frenados (macOS, App Nap) no se recarga por error.
pub const ESPERA_SONDEO_MS: u64 = 15_000;
/// Lo que se evalúa en la página para sondearla (lo define `src/lib/nativa/latido-web.ts`).
pub const GUION_SONDEO: &str = "try{window.__starseedLatidoYa&&window.__starseedLatidoYa()}catch(e){}";

/// Qué hacer ahora.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    Nada,
    /// Mandar el sondeo y esperar `ESPERA_SONDEO_MS` a ver si late.
    Sondear,
    Recargar,
    /// Se superó el tope: anotar «me rindo» una vez y dejar de recargar.
    Rendirse,
}

/// Lo que el vigía sabe en este instante.
#[derive(Debug, Clone, Copy)]
pub struct Vista {
    pub ahora_ms: u64,
    /// El más reciente de: último latido, última recarga hecha por el vigía, arranque del vigía, último relevo.
    pub referencia_ms: u64,
    /// Ventana visible y no minimizada.
    pub visible: bool,
    /// La ventana principal existe y está en el servidor local sirviendo (fase «local»). Fuera de eso (arrancando,
    /// relevo en curso, web publicada, página de arranque) no se espera latido y no se toca nada.
    pub vigilable: bool,
}

/// Cuánto se tolera sin latido.
pub fn tope_sin_latido(visible: bool) -> u64 {
    if visible {
        SIN_LATIDO_VISIBLE_MS
    } else {
        SIN_LATIDO_OCULTA_MS
    }
}

/// ¿La página lleva demasiado tiempo sin latir?
pub fn sin_latido(v: &Vista) -> bool {
    v.vigilable && v.ahora_ms.saturating_sub(v.referencia_ms) > tope_sin_latido(v.visible)
}

/// Recargas dentro de la ventana del tope.
pub fn recientes(recargas_ms: &[u64], ahora_ms: u64) -> usize {
    recargas_ms.iter().filter(|&&t| ahora_ms.saturating_sub(t) <= VENTANA_RECARGAS_MS).count()
}

/// Quita del registro las recargas que ya no cuentan (para que el vector no crezca sin fin).
pub fn podar(recargas_ms: &mut Vec<u64>, ahora_ms: u64) {
    recargas_ms.retain(|&t| ahora_ms.saturating_sub(t) <= VENTANA_RECARGAS_MS);
}

/// Hace falta recargar (por la señal de WebKitGTK o por falta de latido): ¿se puede o toca rendirse?
pub fn decidir_recarga(recargas_ms: &[u64], ahora_ms: u64, rendido: bool) -> Decision {
    if rendido {
        return Decision::Nada;
    }
    if recientes(recargas_ms, ahora_ms) >= MAX_RECARGAS {
        Decision::Rendirse
    } else {
        Decision::Recargar
    }
}

/// La decisión del hilo vigía en cada vuelta. `sondeo_ms`: cuándo se mandó el último sondeo (si se mandó).
pub fn decidir(v: &Vista, recargas_ms: &[u64], rendido: bool, sondeo_ms: Option<u64>) -> Decision {
    if !sin_latido(v) || rendido {
        return Decision::Nada;
    }
    match sondeo_ms {
        // Sin sondeo desde el último signo de vida: primero se pregunta.
        None => Decision::Sondear,
        Some(s) if s < v.referencia_ms => Decision::Sondear,
        Some(s) if v.ahora_ms.saturating_sub(s) < ESPERA_SONDEO_MS => Decision::Nada,
        Some(_) => decidir_recarga(recargas_ms, v.ahora_ms, rendido),
    }
}

/// Por qué murió el proceso de la web (WebKitGTK `WebProcessTerminationReason`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Terminacion {
    Fallo,
    Memoria,
    /// Lo cerró la propia app (`webkit_web_view_terminate_web_process`): no se recarga.
    PorLaApp,
    Otra(i32),
}

impl Terminacion {
    pub fn texto(self) -> String {
        match self {
            Terminacion::Fallo => "fallo".into(),
            Terminacion::Memoria => "memoria".into(),
            Terminacion::PorLaApp => "por-la-app".into(),
            Terminacion::Otra(n) => format!("otra-{n}"),
        }
    }
    pub fn recargar(self) -> bool {
        !matches!(self, Terminacion::PorLaApp)
    }
}

/// Línea de registro (formato de `enlaces.log`: palabra clave y pares clave=valor).
pub fn linea_terminado(t: Terminacion, decision: Decision) -> String {
    format!("web-proceso-terminado motivo={} accion={}", t.texto(), texto_decision(decision))
}

pub fn linea_vigia(decision: Decision, sin_latido_ms: u64, visible: bool, recientes: usize) -> String {
    match decision {
        Decision::Rendirse => format!(
            "web-vigia me-rindo motivo=sin-latido recargas={recientes} en {} min: no se recarga más hasta que la página vuelva a latir",
            VENTANA_RECARGAS_MS / 60_000
        ),
        _ => format!(
            "web-vigia recarga motivo=sin-latido s={} visible={} recargas_previas={recientes}",
            sin_latido_ms / 1000,
            if visible { "si" } else { "no" }
        ),
    }
}

fn texto_decision(d: Decision) -> &'static str {
    match d {
        Decision::Nada => "ninguna",
        Decision::Sondear => "sondeo",
        Decision::Recargar => "recarga",
        Decision::Rendirse => "me-rindo",
    }
}

// ───────────────────── Memoria del servidor local (relevo) ─────────────────────

/// Tope del montón de V8 (`--max-old-space-size`, MB) para el Node del servidor local según la RAM total.
///
/// Medido el 29-11 en la Maggabox (3,9 GB): el `next-server` ocupa ~630 MB de memoria anónima (317 MB residentes +
/// 313 MB en swap) unos minutos después de arrancar; el resto del Node (código, búferes, espacio nuevo) va fuera del
/// montón viejo. Por defecto V8 deja crecer el montón viejo hasta ~¼ de la RAM (≈1 GB en 3,9 GB; hasta 4 GB en 16 GB).
/// · < 6 GB: 768 MB (por encima de lo medido, para que no se caiga en uso normal; corta una fuga antes de que el
///   núcleo tenga que matar algo).
/// · ≥ 6 GB: 1536 MB.
/// · RAM desconocida: 1024 MB.
pub fn limite_monton_mb(ram_total_mb: Option<u64>) -> u32 {
    match ram_total_mb {
        Some(mb) if mb > 0 && mb < RAM_POCA_MB => 768,
        Some(mb) if mb > 0 => 1536,
        _ => 1024,
    }
}

/// Por debajo de esto el equipo es «de poca RAM».
pub const RAM_POCA_MB: u64 = 6 * 1024;

/// El argumento para el Node.
pub fn arg_monton(ram_total_mb: Option<u64>) -> String {
    format!("--max-old-space-size={}", limite_monton_mb(ram_total_mb))
}

/// `MemTotal` de `/proc/meminfo`, en MB.
pub fn ram_de_meminfo(texto: &str) -> Option<u64> {
    let kib: u64 = texto
        .lines()
        .find_map(|l| l.strip_prefix("MemTotal:")?.split_whitespace().next()?.parse().ok())?;
    (kib > 0).then_some(kib / 1024)
}

/// Bytes (sysctl `hw.memsize`, PowerShell `TotalPhysicalMemory`) → MB.
#[cfg_attr(target_os = "linux", allow(dead_code))]
pub fn ram_de_bytes(texto: &str) -> Option<u64> {
    let b: u64 = texto.trim().parse().ok()?;
    (b > 0).then_some(b / (1024 * 1024))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn vista(ahora: u64, referencia: u64, visible: bool) -> Vista {
        Vista { ahora_ms: ahora, referencia_ms: referencia, visible, vigilable: true }
    }

    #[test]
    fn con_latido_reciente_no_hace_nada() {
        assert_eq!(decidir(&vista(100_000, 100_000 - LATIDO_MS, true), &[], false, None), Decision::Nada);
        assert_eq!(decidir(&vista(100_000, 100_000 - SIN_LATIDO_VISIBLE_MS, true), &[], false, None), Decision::Nada);
    }

    #[test]
    fn visible_sin_latido_mas_de_75_s_sondea_y_luego_recarga() {
        let ahora = 1_000_000;
        let referencia = ahora - SIN_LATIDO_VISIBLE_MS - 1;
        assert_eq!(decidir(&vista(ahora, referencia, true), &[], false, None), Decision::Sondear);
        // Sondeo recién mandado: se espera.
        assert_eq!(decidir(&vista(ahora, referencia, true), &[], false, Some(ahora - 1_000)), Decision::Nada);
        // Pasó la espera sin latido: recarga.
        assert_eq!(decidir(&vista(ahora, referencia, true), &[], false, Some(ahora - ESPERA_SONDEO_MS)), Decision::Recargar);
        // Un sondeo viejo (anterior al último signo de vida) no vale: se sondea otra vez.
        assert_eq!(decidir(&vista(ahora, referencia, true), &[], false, Some(referencia - 1)), Decision::Sondear);
    }

    #[test]
    fn oculta_espera_cuatro_minutos() {
        let ahora = 1_000_000;
        assert_eq!(decidir(&vista(ahora, ahora - 200_000, false), &[], false, None), Decision::Nada);
        assert_eq!(decidir(&vista(ahora, ahora - SIN_LATIDO_OCULTA_MS - 1, false), &[], false, None), Decision::Sondear);
        assert_eq!(decidir(&vista(ahora, ahora - SIN_LATIDO_OCULTA_MS - 1, false), &[], false, Some(ahora - ESPERA_SONDEO_MS - 1)), Decision::Recargar);
    }

    #[test]
    fn fuera_del_servidor_local_no_se_vigila() {
        let v = Vista { ahora_ms: 10_000_000, referencia_ms: 0, visible: true, vigilable: false };
        assert_eq!(decidir(&v, &[], false, Some(0)), Decision::Nada);
    }

    #[test]
    fn tope_de_tres_recargas_en_diez_minutos_y_luego_me_rindo() {
        let ahora = 10_000_000;
        let v = vista(ahora, 0, true);
        let s = Some(ahora - ESPERA_SONDEO_MS);
        assert_eq!(decidir(&v, &[ahora - 60_000, ahora - 30_000], false, s), Decision::Recargar);
        assert_eq!(decidir(&v, &[ahora - 90_000, ahora - 60_000, ahora - 30_000], false, s), Decision::Rendirse);
        // Rendido: nada más, por muy muerta que esté (no hay bucle).
        assert_eq!(decidir(&v, &[ahora - 90_000, ahora - 60_000, ahora - 30_000], true, s), Decision::Nada);
        assert_eq!(decidir(&v, &[], true, None), Decision::Nada);
        assert_eq!(decidir_recarga(&[], ahora, true), Decision::Nada);
    }

    #[test]
    fn las_recargas_viejas_no_cuentan_y_se_podan() {
        let ahora = 10_000_000;
        let mut r = vec![ahora - VENTANA_RECARGAS_MS - 1, ahora - VENTANA_RECARGAS_MS - 5, ahora - 1_000];
        assert_eq!(recientes(&r, ahora), 1);
        assert_eq!(decidir_recarga(&r, ahora, false), Decision::Recargar);
        podar(&mut r, ahora);
        assert_eq!(r, vec![ahora - 1_000]);
    }

    #[test]
    fn reloj_hacia_atras_no_dispara() {
        // referencia en el futuro (reloj corregido): saturating_sub → 0 → nada.
        assert_eq!(decidir(&vista(1_000, 900_000, true), &[], false, None), Decision::Nada);
    }

    #[test]
    fn terminacion_de_webkit() {
        assert!(Terminacion::Fallo.recargar());
        assert!(Terminacion::Memoria.recargar());
        assert!(Terminacion::Otra(7).recargar());
        assert!(!Terminacion::PorLaApp.recargar());
        assert_eq!(linea_terminado(Terminacion::Memoria, Decision::Recargar), "web-proceso-terminado motivo=memoria accion=recarga");
        assert_eq!(linea_terminado(Terminacion::Otra(9), Decision::Rendirse), "web-proceso-terminado motivo=otra-9 accion=me-rindo");
    }

    #[test]
    fn lineas_del_vigia() {
        assert_eq!(linea_vigia(Decision::Recargar, 80_500, true, 0), "web-vigia recarga motivo=sin-latido s=80 visible=si recargas_previas=0");
        assert!(linea_vigia(Decision::Rendirse, 80_000, false, 3).starts_with("web-vigia me-rindo motivo=sin-latido recargas=3 en 10 min"));
    }

    #[test]
    fn monton_del_node_segun_la_ram() {
        assert_eq!(limite_monton_mb(Some(3_899)), 768); // Maggabox
        assert_eq!(limite_monton_mb(Some(6 * 1024 - 1)), 768);
        assert_eq!(limite_monton_mb(Some(6 * 1024)), 1536);
        assert_eq!(limite_monton_mb(Some(16 * 1024)), 1536); // Mac
        assert_eq!(limite_monton_mb(None), 1024);
        assert_eq!(limite_monton_mb(Some(0)), 1024);
        assert_eq!(arg_monton(Some(3_899)), "--max-old-space-size=768");
    }

    #[test]
    fn lectura_de_la_ram() {
        let mi = "MemTotal:        3992744 kB\nMemFree:          105000 kB\n";
        assert_eq!(ram_de_meminfo(mi), Some(3_899));
        assert_eq!(ram_de_meminfo("MemFree: 1 kB\n"), None);
        assert_eq!(ram_de_bytes("17179869184\n"), Some(16_384));
        assert_eq!(ram_de_bytes(""), None);
        assert_eq!(ram_de_bytes("0"), None);
    }
}
