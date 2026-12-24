//! (CTL1119C) El ritmo de la pantalla de control, del lado del aparato. Lógica PURA, sin E/S ni reloj: la usan
//! macOS, Linux y Android (cada uno mide su captura y pasa el retardo que devuelve el receptor, CTL1119B).
//!
//! Objetivo: hasta 30 cuadros/s si capturar y codificar cuesta poco, y 15 en un equipo más justo (CTL1224A). Se baja de nivel cuando capturar+codificar o el retardo no caben en ese
//! presupuesto, y se sube solo tras muchas muestras buenas (histéresis: subir cuesta más que bajar, para no oscilar).
//! No se mide «fps» a secas: con la pantalla quieta no hay cuadros nuevos y eso no es un enlace lento.
//! También decide la vía de captura en Linux y detecta si un cuadro es igual al anterior por bloques.

/// Cuadros por segundo que se piden también a un equipo justo.
pub const OBJETIVO_FPS: u32 = 15;
/// Presupuesto de un cuadro completo a 15 fps.
pub const PERIODO_OBJETIVO_MS: u64 = 1000 / OBJETIVO_FPS as u64;
/// Suelo y techo del intervalo entre capturas (30 cuadros/s como mucho, 4 como poco).
pub const PERIODO_MIN_MS: u64 = 33;
pub const PERIODO_MAX_MS: u64 = 250;
/// De mejor a peor: lado mayor y calidad JPEG. Incluye 1280/960/720/540/400.
pub const NIVELES: [(u32, u8); 9] = [
    (1280, 60), (1280, 48), (960, 48), (960, 40), (720, 40),
    (720, 34), (540, 34), (540, 28), (400, 28),
];
pub const TRABAJO_ALTO_MS: u64 = 52;
pub const TRABAJO_BUENO_MS: u64 = 20;
pub const RETARDO_ALTO_MS: u64 = 90;
pub const RETARDO_BUENO_MS: u64 = 40;
/// Muestras seguidas para bajar y para volver a subir.
pub const MUESTRAS_PARA_BAJAR: u32 = 6;
pub const MUESTRAS_PARA_SUBIR: u32 = 24;
/// Un cuadro que esperó más que esto no habla de un enlace lento: la página estaba parada o nadie miraba.
pub const ESPERA_SIN_LECTOR_MS: u64 = 450;

/// Retardo del receptor (ms) para `Ritmo::muestra`: cuánto esperó, ya listo, el primer cuadro que aún no se había llevado.
/// (CTL1224A) Antes se medía el tiempo entre entregas y una pantalla quieta contaba como lentitud: escribir una letra de vez
/// en cuando bajaba la imagen hasta 400 px.
pub fn retardo_de_espera(espera_ms: u64) -> u64 {
    if espera_ms >= ESPERA_SIN_LECTOR_MS { 0 } else { espera_ms }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Nivel {
    pub lado: u32,
    pub calidad: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Cambio {
    Ninguno,
    Baja(Nivel),
    Sube(Nivel),
}

/// Estado del bucle adaptativo. `indice` recorre `NIVELES` de mejor a peor.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Ritmo {
    pub indice: usize,
    pub malas: u32,
    pub buenas: u32,
}

impl Ritmo {
    /// Arranca en el nivel de siempre (1280 px, calidad 60) o en el más cercano al que pidió la página.
    pub fn nuevo(lado: u32, calidad: u8) -> Self {
        Self { indice: nivel_mas_cercano(lado, calidad), malas: 0, buenas: 0 }
    }

    pub fn nivel(&self) -> Nivel {
        let (lado, calidad) = NIVELES[self.indice.min(NIVELES.len() - 1)];
        Nivel { lado, calidad }
    }

    /// Intervalo entre capturas: hasta 30 por segundo mientras el trabajo ocupe como mucho la mitad del tiempo; un equipo más
    /// justo se queda en el objetivo, o en lo que de verdad cuesta el cuadro si es más lento.
    pub fn periodo_ms(&self, trabajo_ms: u64) -> u64 {
        trabajo_ms.saturating_mul(2).min(PERIODO_OBJETIVO_MS).max(trabajo_ms).clamp(PERIODO_MIN_MS, PERIODO_MAX_MS)
    }

    /// Una muestra medida (captura+codificación y retardo del receptor) → nivel siguiente, si toca cambiarlo.
    pub fn muestra(&mut self, trabajo_ms: u64, retardo_ms: u64) -> Cambio {
        let alto = trabajo_ms > TRABAJO_ALTO_MS || retardo_ms > RETARDO_ALTO_MS;
        let bueno = trabajo_ms < TRABAJO_BUENO_MS && retardo_ms < RETARDO_BUENO_MS;
        if alto {
            self.malas += 1;
            self.buenas = 0;
        } else if bueno {
            self.buenas += 1;
            self.malas = 0;
        } else {
            self.malas = 0;
            self.buenas = 0;
        }
        if self.malas >= MUESTRAS_PARA_BAJAR && self.indice + 1 < NIVELES.len() {
            self.indice += 1;
            self.malas = 0;
            return Cambio::Baja(self.nivel());
        }
        if self.buenas >= MUESTRAS_PARA_SUBIR && self.indice > 0 {
            self.indice -= 1;
            self.buenas = 0;
            return Cambio::Sube(self.nivel());
        }
        Cambio::Ninguno
    }
}

/// Nivel más cercano al lado y la calidad pedidos (sin salirse de la tabla).
pub fn nivel_mas_cercano(lado: u32, calidad: u8) -> usize {
    let mut mejor = 0;
    let mut distancia = u32::MAX;
    for (i, (l, c)) in NIVELES.iter().enumerate() {
        let d = lado.abs_diff(*l) + u32::from(calidad.abs_diff(*c)) * 20;
        if d < distancia {
            distancia = d;
            mejor = i;
        }
    }
    mejor
}

/// Huella de la pantalla ENTERA (BGRA/BGRX, sin mirar el cuarto byte, que en X11 no significa nada). (CTL1224A) Antes se
/// miraban 64 puntos: lo que cambiaba entre ellos —una letra, un menú pequeño— no se enviaba.
pub fn huella_completa(bgra: &[u8]) -> u64 {
    const PRIMO: u64 = 0x9E37_79B9_7F4A_7C15;
    const SIN_ALFA: u64 = 0x00FF_FFFF_00FF_FFFF;
    let mut h = [bgra.len() as u64, 1, 2, 3];
    let mut trozos = bgra.chunks_exact(32);
    for t in &mut trozos {
        for (v, p) in h.iter_mut().zip(t.chunks_exact(8)) {
            let n = u64::from_le_bytes([p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]]) & SIN_ALFA;
            *v = (*v ^ n).wrapping_mul(PRIMO).rotate_left(29);
        }
    }
    for p in trozos.remainder().chunks_exact(4) {
        h[0] = (h[0] ^ (u64::from(u32::from_le_bytes([p[0], p[1], p[2], p[3]])) & SIN_ALFA)).wrapping_mul(PRIMO).rotate_left(29);
    }
    h.iter().fold(0, |a, v| (a ^ v).wrapping_mul(PRIMO).rotate_left(31))
}

/// Reduce una imagen BGRA haciendo la media de los píxeles que caen en cada uno (el texto pequeño sigue legible). `None` si
/// faltan bytes o si se pide ampliar.
pub fn reducir_bgra(raw: &[u8], ancho: u32, alto: u32, w: u32, h: u32) -> Option<Vec<u8>> {
    let (sw, sh, dw, dh) = (ancho as usize, alto as usize, w as usize, h as usize);
    if dw == 0 || dh == 0 || dw > sw || dh > sh || raw.len() < sw * sh * 4 {
        return None;
    }
    let cortes: Vec<usize> = (0..=dw).map(|x| x * sw / dw).collect();
    let mut salida = vec![255u8; dw * dh * 4];
    let mut sumas = vec![[0u32; 3]; dw];
    for (y, fila) in salida.chunks_exact_mut(dw * 4).enumerate() {
        let (y0, y1) = (y * sh / dh, (y + 1) * sh / dh);
        sumas.fill([0; 3]);
        for origen in raw[y0 * sw * 4..y1 * sw * 4].chunks_exact(sw * 4) {
            for (s, c) in sumas.iter_mut().zip(cortes.windows(2)) {
                for p in origen[c[0] * 4..c[1] * 4].chunks_exact(4) {
                    s[0] += u32::from(p[0]);
                    s[1] += u32::from(p[1]);
                    s[2] += u32::from(p[2]);
                }
            }
        }
        for ((o, s), c) in fila.chunks_exact_mut(4).zip(&sumas).zip(cortes.windows(2)) {
            let n = ((c[1] - c[0]) * (y1 - y0)) as u32;
            o[0] = (s[0] / n) as u8;
            o[1] = (s[1] / n) as u8;
            o[2] = (s[2] / n) as u8;
        }
    }
    Some(salida)
}

/// Lo que el aparato sabe de su sesión gráfica y de lo que trae la AppImage.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Capacidades {
    pub x11: bool,
    pub xshm: bool,
    pub gstreamer: bool,
    pub vp8_webrtc: bool,
}

/// Vía de captura de escritorio. XShm (memoria compartida) evita la copia de cada cuadro cuando existe.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Via {
    Xshm,
    Xcap,
}

/// La captura normal: memoria compartida si X11 la ofrece; si no, xcap de siempre.
pub fn via_linux(c: Capacidades) -> Via {
    if c.x11 && c.xshm { Via::Xshm } else { Via::Xcap }
}

/// Segunda vía fluida (LNX1118WB), solo si la AppImage trae GStreamer y hay VP8 por WebRTC.
pub fn via_fluida(c: Capacidades) -> Option<&'static str> {
    (c.x11 && c.gstreamer && c.vp8_webrtc).then_some("gstreamer-vp8")
}

/// Línea de registro de un cambio de nivel (sin datos privados).
pub fn linea_cambio(c: Cambio, trabajo_ms: u64, retardo_ms: u64) -> String {
    match c {
        Cambio::Ninguno => String::new(),
        Cambio::Baja(n) => format!("baja lado={} calidad={} trabajo_ms={trabajo_ms} retardo_ms={retardo_ms}", n.lado, n.calidad),
        Cambio::Sube(n) => format!("sube lado={} calidad={} trabajo_ms={trabajo_ms} retardo_ms={retardo_ms}", n.lado, n.calidad),
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn tras(r: &mut Ritmo, trabajo: u64, retardo: u64, veces: u32) -> Option<Cambio> {
        let mut ultimo = None;
        for _ in 0..veces {
            match r.muestra(trabajo, retardo) {
                Cambio::Ninguno => {}
                c => ultimo = Some(c),
            }
        }
        ultimo
    }

    #[test]
    fn ctl1119c_la_tabla_lleva_los_cinco_lados_y_arranca_en_el_de_siempre() {
        let lados: Vec<u32> = NIVELES.iter().map(|(l, _)| *l).collect();
        for lado in [1280, 960, 720, 540, 400] {
            assert!(lados.contains(&lado), "falta el lado {lado}");
        }
        let r = Ritmo::nuevo(1280, 60);
        assert_eq!(r.nivel(), Nivel { lado: 1280, calidad: 60 });
        assert_eq!(Ritmo::nuevo(720, 39).nivel().lado, 720, "un lado pedido se respeta");
        assert_eq!(PERIODO_OBJETIVO_MS, 66);
    }

    #[test]
    fn ctl1119c_equipo_lento_mac_mini_2011_baja_hasta_400_y_deja_de_oscilar() {
        // 2,7–2,9 fps medidos: captura+codificación ≈ 360 ms y el receptor tarda otros 40.
        let mut r = Ritmo::nuevo(1280, 60);
        tras(&mut r, 360, 40, 200);
        assert_eq!(r.nivel(), Nivel { lado: 400, calidad: 28 }, "no puede bajar más");
        assert_eq!(r.periodo_ms(360), 250, "el intervalo no se dispara aunque el cuadro tarde");
        // Sigue lento: se queda abajo, sin volver a «subir por una muestra buena aislada».
        assert_eq!(tras(&mut r, 360, 40, 50), None);
        assert_eq!(r.nivel().lado, 400);
    }

    #[test]
    fn ctl1119c_equipo_rapido_vuelve_a_subir_solo_tras_muchas_muestras_buenas() {
        // 10 ms de captura+codificación y 20 ms de red local: sobra presupuesto.
        let mut r = Ritmo::nuevo(400, 28);
        assert_eq!(tras(&mut r, 10, 20, MUESTRAS_PARA_SUBIR - 1), None, "subir es lento");
        let c = tras(&mut r, 10, 20, 1).expect("la muestra que completa la histéresis sube");
        assert_eq!(c, Cambio::Sube(r.nivel()));
        assert_eq!(r.periodo_ms(10), PERIODO_MIN_MS, "con el trabajo hecho en 10 ms caben 30 por segundo");
        assert_eq!(r.periodo_ms(25), 50, "a media carga, 20 por segundo");
        assert_eq!(r.periodo_ms(45), PERIODO_OBJETIVO_MS, "un equipo justo se queda en 15");
    }

    #[test]
    fn ctl1119c_el_retardo_del_receptor_tambien_manda_y_la_histeresis_aguanta_rachas() {
        let mut r = Ritmo::nuevo(1280, 60);
        assert_eq!(tras(&mut r, 10, 40, MUESTRAS_PARA_BAJAR - 1), None, "casi alto no baja");
        assert_eq!(tras(&mut r, 10, 10, 3), None, "una racha buena borra las malas");
        assert_eq!(tras(&mut r, 10, 91, MUESTRAS_PARA_BAJAR), Some(Cambio::Baja(r.nivel())), "90 ms ya es alto");
        assert!(r.nivel().calidad < 60 || r.nivel().lado < 1280);
    }

    #[test]
    fn ctl1224a_la_huella_ve_un_solo_pixel_y_no_mira_el_cuarto_byte() {
        let base = vec![100u8; 63 * 5 * 4]; // tamaño que no es múltiplo del trozo
        let h = huella_completa(&base);
        assert_eq!(huella_completa(&base.clone()), h);
        for pixel in [0usize, 7, 100, 63 * 5 - 1] {
            let mut otra = base.clone();
            otra[pixel * 4 + 1] = 101;
            assert_ne!(huella_completa(&otra), h, "el cambio del píxel {pixel} se tiene que ver");
            let mut relleno = base.clone();
            relleno[pixel * 4 + 3] = 7;
            assert_eq!(huella_completa(&relleno), h, "el cuarto byte no es imagen");
        }
    }

    #[test]
    fn ctl1224a_reducir_hace_la_media_y_no_lee_fuera() {
        let raw = [10, 20, 30, 0, 40, 50, 60, 0, 70, 80, 90, 0, 100, 110, 120, 0];
        assert_eq!(reducir_bgra(&raw, 2, 2, 1, 1), Some(vec![55, 65, 75, 255]));
        assert_eq!(reducir_bgra(&raw, 2, 2, 2, 1), Some(vec![40, 50, 60, 255, 70, 80, 90, 255]));
        // Una proporción que no es entera reparte todos los píxeles sin salirse.
        assert_eq!(reducir_bgra(&[9u8; 7 * 5 * 4], 7, 5, 3, 2).map(|v| v.len()), Some(3 * 2 * 4));
        assert_eq!(reducir_bgra(&raw, 2, 2, 4, 4), None);
        assert_eq!(reducir_bgra(&raw[..8], 2, 2, 1, 1), None);
    }

    #[test]
    fn ctl1224a_una_pantalla_quieta_o_sin_lector_no_cuenta_como_enlace_lento() {
        assert_eq!(retardo_de_espera(3), 3);
        assert_eq!(retardo_de_espera(120), 120);
        assert_eq!(retardo_de_espera(2_000), 0);
        let mut r = Ritmo::nuevo(1280, 60);
        assert_eq!(tras(&mut r, 10, retardo_de_espera(4), 200), None, "escribir a ratos no baja la imagen");
        assert_eq!(r.nivel().lado, 1280);
    }

    #[test]
    fn ctl1119c_linux_prefiere_memoria_compartida_y_el_vp8_queda_detras_de_sus_tres_condiciones() {
        let c = Capacidades { x11: true, xshm: true, gstreamer: true, vp8_webrtc: true };
        assert_eq!(via_linux(c), Via::Xshm);
        assert_eq!(via_fluida(c), Some("gstreamer-vp8"));
        assert_eq!(via_linux(Capacidades { xshm: false, ..c }), Via::Xcap, "sin MIT-SHM, xcap");
        assert_eq!(via_fluida(Capacidades { vp8_webrtc: false, ..c }), None, "sin VP8 no hay segunda vía");
        assert_eq!(via_fluida(Capacidades { gstreamer: false, ..c }), None, "sin GStreamer no hay segunda vía");
    }
}
