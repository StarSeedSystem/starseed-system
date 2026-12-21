//! FF1221 · FFS1221-08 — Parte PURA de la captura propia del control directo (la neurona se mira a sí misma).
//!
//! Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `capture/gate.py` (`ChangeGate`:
//! miniatura gris 96×60, diferencia media, latido), `capture/ring.py` (`FrameRing` de 8 cuadros con número y hora),
//! `capture/capturer.py` (`verified_t`: un cuadro igual al último guardado lo da por visto AHORA; aviso de pérdida),
//! `privacy.py` (`FrameGuard`: en modo «solo esta app» nada iluminado fuera de sus ventanas, y si no se sabe, nada pasa)
//! y `server/session.py` (`frames_held`, `stale_target`: no se actúa sobre un cuadro viejo ni con los cuadros retenidos).
//!
//! Aquí no hay sistema: opciones, puerta de cambio, anillo, vigencia de un cuadro, plan de privacidad y el tapado en
//! negro. Lo usa `control_captura_propia.rs` (hilo, xcap y localizadores de contraseñas por sistema).
//!
//! Reglas (contrato 1221 §8): la captura propia solo corre con la puerta propia o el permiso de captura encendidos EN
//! esta neurona; las apps excluidas y el modo «solo esta app» fallan cerrados (sin lista de ventanas, cuadro negro); los
//! campos de contraseña que el sistema sepa localizar se tapan ANTES de codificar, y si no se sabe se dice
//! (`contrasenas_tapadas: false`).

#![allow(dead_code)] // Android/iOS no usan el hilo; las pruebas sí lo usan todo.

use serde::Serialize;
use serde_json::Value;
use std::collections::VecDeque;

// ─────────────────────────── Opciones (FF-CFG-04..10) ───────────────────────────

pub const LADO_DEFECTO: u32 = 1280;
pub const LADO_MIN: u32 = 160;
pub const LADO_MAX: u32 = 2048;
pub const FPS_DEFECTO: f32 = 4.0;
pub const FPS_MIN: f32 = 0.5;
pub const FPS_MAX: f32 = 15.0;
pub const CALIDAD_DEFECTO: u8 = 70;
pub const UMBRAL_DEFECTO: f32 = 1.5;
pub const LATIDO_DEFECTO_MS: u64 = 2_000;
pub const ANILLO_DEFECTO: usize = 8;
pub const ANILLO_MAX: usize = 32;
/// Un cuadro que la pantalla no confirmó en este tiempo ya no vale para actuar (FF-CAP-22).
pub const VIGENCIA_DEFECTO_MS: u64 = 3_000;
/// Sin ningún cuadro confirmado en este tiempo, la captura está «retenida» y nada actúa (FF-CAP-23; FrameGuard `max_held_s`).
pub const RETENIDO_DEFECTO_MS: u64 = 2_000;
/// Fallos seguidos de captura que cuentan como «cuadro perdido» (aviso a la sesión).
pub const FALLOS_PERDIDA: u32 = 3;
/// Tope de apps excluidas y de largo de cada nombre.
pub const MAX_EXCLUIDAS: usize = 64;
pub const MAX_NOMBRE_APP: usize = 200;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Opciones {
    /// Lado mayor del cuadro en píxeles (nunca se amplía).
    pub lado: u32,
    pub fps: f32,
    pub calidad: u8,
    /// Diferencia media (0..255) de la miniatura gris a partir de la que el cuadro «cambió».
    pub umbral_cambio: f32,
    /// Se guarda un cuadro al menos cada `latido_ms` aunque no cambie.
    pub latido_ms: u64,
    /// Cuadros que guarda el anillo.
    pub anillo: usize,
    /// Id de la pantalla del sistema (`_pantallas`); `None` = la principal.
    pub pantalla: Option<u32>,
    pub vigencia_ms: u64,
    pub retenido_ms: u64,
    /// Apps cuyas ventanas salen en negro (nombre, ejecutable o bundle id).
    pub apps_excluidas: Vec<String>,
    /// Modo privado: solo se ven las ventanas de esta app; el resto, negro.
    pub solo_app: Option<String>,
}

impl Default for Opciones {
    fn default() -> Self {
        Opciones {
            lado: LADO_DEFECTO,
            fps: FPS_DEFECTO,
            calidad: CALIDAD_DEFECTO,
            umbral_cambio: UMBRAL_DEFECTO,
            latido_ms: LATIDO_DEFECTO_MS,
            anillo: ANILLO_DEFECTO,
            pantalla: None,
            vigencia_ms: VIGENCIA_DEFECTO_MS,
            retenido_ms: RETENIDO_DEFECTO_MS,
            apps_excluidas: Vec::new(),
            solo_app: None,
        }
    }
}

impl Opciones {
    /// Periodo entre capturas.
    pub fn periodo_ms(&self) -> u64 {
        (1000.0 / self.fps.max(FPS_MIN)).round() as u64
    }
}

fn numero(v: &Value, k: &str) -> Result<f64, String> {
    v.as_f64().filter(|x| x.is_finite()).ok_or_else(|| k.to_string())
}

fn nombre_app(v: &Value, k: &str) -> Result<String, String> {
    let s = v.as_str().ok_or_else(|| k.to_string())?.trim();
    if s.is_empty() || s.chars().count() > MAX_NOMBRE_APP || s.chars().any(char::is_control) {
        return Err(k.to_string());
    }
    Ok(s.to_string())
}

/// Opciones de la página (`camelCase` o `snake_case`). `null`/ausente → por defecto. Los números se acotan; un campo
/// desconocido o de otro tipo se rechaza entero (nada a medias), como `control_ajustes::aplicar`.
pub fn opciones(v: Option<&Value>) -> Result<Opciones, String> {
    let mut o = Opciones::default();
    let Some(v) = v.filter(|v| !v.is_null()) else { return Ok(o) };
    let mapa = v.as_object().ok_or("forma")?;
    for (k, x) in mapa {
        match k.as_str() {
            "lado" => o.lado = (numero(x, k)?.round() as i64).clamp(i64::from(LADO_MIN), i64::from(LADO_MAX)) as u32,
            "fps" => o.fps = (numero(x, k)? as f32).clamp(FPS_MIN, FPS_MAX),
            "calidad" => o.calidad = (numero(x, k)?.round() as i64).clamp(20, 95) as u8,
            "umbral_cambio" | "umbralCambio" => o.umbral_cambio = (numero(x, k)? as f32).clamp(0.0, 64.0),
            "latido_ms" | "latidoMs" => o.latido_ms = (numero(x, k)?.round() as i64).clamp(250, 30_000) as u64,
            "anillo" => o.anillo = (numero(x, k)?.round() as i64).clamp(1, ANILLO_MAX as i64) as usize,
            "pantalla" => {
                o.pantalla = if x.is_null() {
                    None
                } else {
                    let n = numero(x, k)?;
                    if n < 0.0 || n.fract() != 0.0 || n > f64::from(u32::MAX) {
                        return Err(k.to_string());
                    }
                    Some(n as u32)
                }
            }
            "vigencia_ms" | "vigenciaMs" => o.vigencia_ms = (numero(x, k)?.round() as i64).clamp(500, 60_000) as u64,
            "retenido_ms" | "retenidoMs" => o.retenido_ms = (numero(x, k)?.round() as i64).clamp(500, 60_000) as u64,
            "apps_excluidas" | "appsExcluidas" => {
                let lista = x.as_array().ok_or_else(|| k.to_string())?;
                if lista.len() > MAX_EXCLUIDAS {
                    return Err(k.to_string());
                }
                o.apps_excluidas = lista.iter().map(|a| nombre_app(a, k)).collect::<Result<_, _>>()?;
            }
            "solo_app" | "soloApp" => o.solo_app = if x.is_null() { None } else { Some(nombre_app(x, k)?) },
            _ => return Err(format!("campo:{k}")),
        }
    }
    // Un cuadro tiene que poder confirmarse al menos una vez dentro de su vigencia y de la ventana de retenido.
    let periodo = o.periodo_ms();
    o.vigencia_ms = o.vigencia_ms.max(periodo * 2);
    o.retenido_ms = o.retenido_ms.max(periodo * 2);
    Ok(o)
}

// ─────────────────────────── Permiso local ───────────────────────────

/// Clave del ajuste LOCAL de la puerta propia (la añade el frente «núcleo» en `control_ajustes.rs`).
pub const CLAVE_PUERTA_PROPIA: &str = "control_puerta_propia";
/// Permiso explícito de captura para el control directo (solo mirar, sin entrada), también local.
pub const CLAVE_CAPTURA_PROPIA: &str = "control_captura_propia";

/// ¿Puede correr la captura propia según `control-ajustes.json`? Solo un `true` literal en una de las dos claves; todo
/// lo demás (falta, texto, número, JSON roto) es «no». Apagada de fábrica.
pub fn captura_permitida_en(texto: &str) -> bool {
    let Ok(v) = serde_json::from_str::<Value>(texto) else { return false };
    [CLAVE_PUERTA_PROPIA, CLAVE_CAPTURA_PROPIA].iter().any(|k| v.get(*k).and_then(Value::as_bool) == Some(true))
}

// ─────────────────────────── Pantallas (FF-CLI-10, FF-CAP-07..09) ───────────────────────────

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Pantalla {
    pub id: u32,
    pub nombre: String,
    /// Origen y tamaño en las unidades del sistema (puntos en macOS, píxeles en Windows y Linux), las mismas que las
    /// ventanas: así el recorte de las ventanas cae donde toca.
    pub x: i32,
    pub y: i32,
    pub ancho: u32,
    pub alto: u32,
    pub escala: f32,
    pub principal: bool,
}

/// La pantalla pedida o, sin pedir, la principal (o la primera). Un id que no existe se rechaza: no se mira otra.
pub fn elegir_pantalla(pantallas: &[Pantalla], pedida: Option<u32>) -> Result<&Pantalla, &'static str> {
    if pantallas.is_empty() {
        return Err("sin_pantallas");
    }
    match pedida {
        Some(id) => pantallas.iter().find(|p| p.id == id).ok_or("pantalla_desconocida"),
        None => Ok(pantallas.iter().find(|p| p.principal).unwrap_or(&pantallas[0])),
    }
}

/// Tamaño del cuadro: lado mayor `lado` como mucho, nunca se amplía (Freefall `fit_size`).
pub fn tamano_cuadro(ancho: u32, alto: u32, lado: u32) -> (u32, u32) {
    if ancho == 0 || alto == 0 {
        return (0, 0);
    }
    let mayor = ancho.max(alto);
    if mayor <= lado {
        return (ancho, alto);
    }
    let k = f64::from(lado) / f64::from(mayor);
    (((f64::from(ancho) * k).round() as u32).max(1), ((f64::from(alto) * k).round() as u32).max(1))
}

// ─────────────────────────── Puerta de cambio (FF-CAP-05..06) ───────────────────────────

pub const MINI_ANCHO: u32 = 96;
pub const MINI_ALTO: u32 = 60;

/// Miniatura gris 96×60 de una imagen RGBA (media de una rejilla de muestras por celda; no recorre cada píxel).
pub fn miniatura(rgba: &[u8], ancho: u32, alto: u32) -> Option<Vec<u8>> {
    let (w, h) = (ancho as usize, alto as usize);
    if w == 0 || h == 0 || rgba.len() < w * h * 4 {
        return None;
    }
    let mut mini = Vec::with_capacity((MINI_ANCHO * MINI_ALTO) as usize);
    for my in 0..MINI_ALTO as usize {
        let y0 = my * h / MINI_ALTO as usize;
        let y1 = (((my + 1) * h) / MINI_ALTO as usize).max(y0 + 1).min(h);
        for mx in 0..MINI_ANCHO as usize {
            let x0 = mx * w / MINI_ANCHO as usize;
            let x1 = (((mx + 1) * w) / MINI_ANCHO as usize).max(x0 + 1).min(w);
            // Hasta 4×4 muestras por celda.
            let (py, px) = (((y1 - y0) / 4).max(1), ((x1 - x0) / 4).max(1));
            let (mut suma, mut n) = (0u32, 0u32);
            let mut y = y0;
            while y < y1 {
                let mut x = x0;
                while x < x1 {
                    let i = (y * w + x) * 4;
                    // Luma entera (BT.601) sobre RGB; xcap da RGBA.
                    suma += (u32::from(rgba[i]) * 299 + u32::from(rgba[i + 1]) * 587 + u32::from(rgba[i + 2]) * 114) / 1000;
                    n += 1;
                    x += px;
                }
                y += py;
            }
            mini.push((suma / n.max(1)) as u8);
        }
    }
    Some(mini)
}

/// Diferencia media absoluta (0..255) de dos miniaturas; sin la anterior, 255 (Freefall `diff_score`).
pub fn diferencia(anterior: Option<&[u8]>, nueva: &[u8]) -> f32 {
    match anterior {
        Some(a) if a.len() == nueva.len() && !a.is_empty() => {
            let s: u64 = a.iter().zip(nueva).map(|(x, y)| u64::from(x.abs_diff(*y))).sum();
            s as f32 / a.len() as f32
        }
        _ => 255.0,
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Veredicto {
    pub guardar: bool,
    pub cambiado: bool,
    pub latido: bool,
    pub puntuacion: f32,
}

/// `ChangeGate`: guarda un cuadro si difiere lo bastante del último guardado o si pasó el latido.
#[derive(Debug, Clone)]
pub struct PuertaCambio {
    pub umbral: f32,
    pub latido_ms: u64,
    mini: Option<Vec<u8>>,
    ultimo_ms: Option<u64>,
}

impl PuertaCambio {
    pub fn new(umbral: f32, latido_ms: u64) -> Self {
        PuertaCambio { umbral, latido_ms, mini: None, ultimo_ms: None }
    }

    pub fn comprobar(&mut self, mini: Vec<u8>, t_ms: u64) -> Veredicto {
        let puntuacion = diferencia(self.mini.as_deref(), &mini);
        let cambiado = self.mini.is_none() || puntuacion >= self.umbral.max(f32::EPSILON);
        let latido = !cambiado && self.ultimo_ms.is_none_or(|u| t_ms.saturating_sub(u) >= self.latido_ms);
        let guardar = cambiado || latido;
        if guardar {
            self.mini = Some(mini);
            self.ultimo_ms = Some(t_ms);
        }
        Veredicto { guardar, cambiado, latido, puntuacion }
    }

    /// Tras un cambio de pantalla o de privacidad, el próximo cuadro se guarda como cambiado.
    pub fn reiniciar(&mut self) {
        self.mini = None;
        self.ultimo_ms = None;
    }
}

// ─────────────────────────── Anillo y vigencia (FF-CAP-07, 22..23) ───────────────────────────

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Meta {
    /// Número del cuadro; crece siempre (nunca se repite en una captura).
    pub id: u64,
    /// Cuándo se capturó (ms desde que empezó la captura).
    pub t_ms: u64,
    /// La última vez que la pantalla seguía igual a este cuadro (ms desde el inicio).
    pub verificado_ms: u64,
    pub ancho: u32,
    pub alto: u32,
    pub pantalla: u32,
    /// Geometría de la pantalla capturada (unidades del sistema) y su escala: con ellas TS arma su `Mapeo`.
    pub origen_x: i32,
    pub origen_y: i32,
    pub ancho_pt: u32,
    pub alto_pt: u32,
    pub escala: f32,
    pub cambiado: bool,
    pub latido: bool,
    pub diferencia: f32,
    /// `completa` | `excluidas` | `solo_app` | `negro`.
    pub privacidad: &'static str,
    /// Por qué el cuadro salió entero en negro (FrameGuard).
    pub motivo_negro: Option<&'static str>,
    /// El sistema localizó los campos de contraseña (aunque no hubiera ninguno). `false` = no se pudo saber.
    pub contrasenas_tapadas: bool,
    pub campos_tapados: u32,
    /// Por qué no se pudieron localizar las contraseñas.
    pub motivo_contrasenas: Option<&'static str>,
}

#[derive(Debug, Clone)]
pub struct CuadroGuardado {
    pub meta: Meta,
    /// JPEG sin cabecera.
    pub jpeg: Vec<u8>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Obsoleto {
    /// No hay ningún cuadro.
    SinCuadros,
    /// El id ya salió del anillo (o nunca existió).
    FueraDelAnillo,
    /// Después de ese cuadro la pantalla cambió.
    Cambio { nuevo: u64 },
    /// La pantalla no se confirmó igual a ese cuadro desde hace `edad_ms`.
    Viejo { edad_ms: u64 },
    /// No llegan cuadros (captura parada, perdida o retenida).
    Retenido,
}

impl Obsoleto {
    /// Código para TS y el registro (se parece a los de Freefall: `stale_target`, `frames_held`).
    pub fn codigo(&self) -> &'static str {
        match self {
            Obsoleto::SinCuadros => "no_frames",
            Obsoleto::FueraDelAnillo => "frame_not_in_ring",
            Obsoleto::Cambio { .. } => "stale_target",
            Obsoleto::Viejo { .. } => "frame_stale",
            Obsoleto::Retenido => "frames_held",
        }
    }
}

#[derive(Debug, Clone)]
pub struct Anillo {
    capacidad: usize,
    cuadros: VecDeque<CuadroGuardado>,
    siguiente: u64,
}

impl Anillo {
    pub fn new(capacidad: usize) -> Self {
        let capacidad = capacidad.clamp(1, ANILLO_MAX);
        Anillo { capacidad, cuadros: VecDeque::with_capacity(capacidad), siguiente: 1 }
    }

    /// Mete un cuadro (su `id` lo pone el anillo) y devuelve el id. El más viejo sale si no cabe.
    pub fn meter(&mut self, mut meta: Meta, jpeg: Vec<u8>) -> u64 {
        meta.id = self.siguiente;
        self.siguiente += 1;
        if self.cuadros.len() == self.capacidad {
            self.cuadros.pop_front();
        }
        self.cuadros.push_back(CuadroGuardado { meta, jpeg });
        self.siguiente - 1
    }

    pub fn ultimo(&self) -> Option<&CuadroGuardado> {
        self.cuadros.back()
    }

    pub fn por_id(&self, id: u64) -> Option<&CuadroGuardado> {
        self.cuadros.iter().find(|c| c.meta.id == id)
    }

    pub fn ids(&self) -> Vec<u64> {
        self.cuadros.iter().map(|c| c.meta.id).collect()
    }

    pub fn len(&self) -> usize {
        self.cuadros.len()
    }

    pub fn is_empty(&self) -> bool {
        self.cuadros.is_empty()
    }

    /// La pantalla sigue igual al último cuadro guardado (Freefall `verified_t`).
    pub fn verificar_ultimo(&mut self, t_ms: u64) {
        if let Some(c) = self.cuadros.back_mut() {
            c.meta.verificado_ms = c.meta.verificado_ms.max(t_ms);
        }
    }

    /// El último cuadro si es más nuevo que `desde` (sin `desde`, el último).
    pub fn desde(&self, desde: Option<u64>) -> Option<&CuadroGuardado> {
        self.ultimo().filter(|c| desde.is_none_or(|d| c.meta.id > d))
    }

    /// Borra todo (al parar o al apagarse la puerta: no queda ninguna imagen en memoria).
    pub fn vaciar(&mut self) {
        self.cuadros.clear();
    }

    /// ¿Se puede actuar sobre el cuadro `id`? Tiene que seguir en el anillo, la pantalla no puede haber cambiado
    /// después, y lo último que se vio igual tiene que ser de hace menos de `vigencia_ms`.
    pub fn vigente(&self, id: u64, ahora_ms: u64, vigencia_ms: u64, retenido: bool) -> Result<(), Obsoleto> {
        if retenido {
            return Err(Obsoleto::Retenido);
        }
        if self.cuadros.is_empty() {
            return Err(Obsoleto::SinCuadros);
        }
        let pos = self.cuadros.iter().position(|c| c.meta.id == id).ok_or(Obsoleto::FueraDelAnillo)?;
        // Un cuadro posterior guardado por latido muestra lo mismo; uno guardado por cambio, no.
        if let Some(c) = self.cuadros.iter().skip(pos + 1).find(|c| c.meta.cambiado) {
            return Err(Obsoleto::Cambio { nuevo: c.meta.id });
        }
        let visto = self.cuadros.iter().skip(pos).map(|c| c.meta.verificado_ms).max().unwrap_or(0);
        let edad_ms = ahora_ms.saturating_sub(visto);
        if edad_ms > vigencia_ms {
            return Err(Obsoleto::Viejo { edad_ms });
        }
        Ok(())
    }
}

/// Retenido: no hay cuadro confirmado en `retenido_ms` (o la captura se perdió).
pub fn retenido(ultimo_ok_ms: Option<u64>, ahora_ms: u64, retenido_ms: u64, perdida: bool) -> bool {
    perdida || ultimo_ok_ms.is_none_or(|u| ahora_ms.saturating_sub(u) > retenido_ms)
}

/// Cuenta fallos seguidos; a partir de `FALLOS_PERDIDA` la captura se da por perdida hasta el próximo cuadro bueno.
#[derive(Debug, Clone, Copy, Default)]
pub struct Fallos {
    pub seguidos: u32,
}

impl Fallos {
    pub fn fallo(&mut self) -> bool {
        self.seguidos = self.seguidos.saturating_add(1);
        self.seguidos >= FALLOS_PERDIDA
    }
    pub fn bien(&mut self) {
        self.seguidos = 0;
    }
}

// ─────────────────────────── Privacidad (FF-CAP-27..30) ───────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

impl Rect {
    pub fn new(x: i32, y: i32, w: u32, h: u32) -> Self {
        Rect { x, y, w, h }
    }
    fn x1(&self) -> i64 {
        i64::from(self.x) + i64::from(self.w)
    }
    fn y1(&self) -> i64 {
        i64::from(self.y) + i64::from(self.h)
    }
    pub fn contiene(&self, x: i64, y: i64) -> bool {
        x >= i64::from(self.x) && x < self.x1() && y >= i64::from(self.y) && y < self.y1()
    }
    pub fn corta(&self, o: &Rect) -> bool {
        i64::from(self.x) < o.x1() && i64::from(o.x) < self.x1() && i64::from(self.y) < o.y1() && i64::from(o.y) < self.y1()
    }
    /// El mismo rectángulo con `m` de margen por cada lado.
    pub fn con_margen(&self, m: u32) -> Rect {
        Rect::new(self.x.saturating_sub(m as i32), self.y.saturating_sub(m as i32), self.w.saturating_add(2 * m), self.h.saturating_add(2 * m))
    }
}

/// Una ventana visible en orden de arriba (índice 0) a abajo, en las unidades del sistema.
#[derive(Debug, Clone, PartialEq)]
pub struct Ventana {
    /// Nombre de la app, ejecutable o bundle id.
    pub app: String,
    pub rect: Rect,
    pub minimizada: bool,
}

/// Rectángulo global (unidades del sistema) → píxeles de la imagen capturada de la pantalla `p` (recortado). `None`
/// si cae fuera.
pub fn a_imagen(r: &Rect, p: &Pantalla, img_ancho: u32, img_alto: u32) -> Option<Rect> {
    if p.ancho == 0 || p.alto == 0 || img_ancho == 0 || img_alto == 0 || r.w == 0 || r.h == 0 {
        return None;
    }
    let kx = f64::from(img_ancho) / f64::from(p.ancho);
    let ky = f64::from(img_alto) / f64::from(p.alto);
    let x0 = ((f64::from(r.x) - f64::from(p.x)) * kx).floor().max(0.0);
    let y0 = ((f64::from(r.y) - f64::from(p.y)) * ky).floor().max(0.0);
    let x1 = ((r.x1() as f64 - f64::from(p.x)) * kx).ceil().min(f64::from(img_ancho));
    let y1 = ((r.y1() as f64 - f64::from(p.y)) * ky).ceil().min(f64::from(img_alto));
    if x1 <= x0 || y1 <= y0 {
        return None;
    }
    Some(Rect::new(x0 as i32, y0 as i32, (x1 - x0) as u32, (y1 - y0) as u32))
}

fn normal(s: &str) -> String {
    let s = s.trim().to_lowercase();
    s.strip_suffix(".exe").or_else(|| s.strip_suffix(".app")).map(str::to_string).unwrap_or(s)
}

/// ¿Es `app` la app `patron`? Sin distinguir mayúsculas, sin «.exe»/«.app», y por el último trozo de un bundle id
/// («com.apple.Safari» ~ «Safari»). Un patrón vacío no coincide con nada.
pub fn coincide_app(app: &str, patron: &str) -> bool {
    let (a, p) = (normal(app), normal(patron));
    if a.is_empty() || p.is_empty() {
        return false;
    }
    a == p || a.ends_with(&format!(".{p}")) || p.ends_with(&format!(".{a}")) || a.ends_with(&format!("/{p}"))
}

#[derive(Debug, Clone, PartialEq)]
pub enum PlanPrivacidad {
    /// Pantalla entera menos estos rectángulos (apps excluidas).
    Completa { tapar: Vec<Rect> },
    /// Solo se ve dentro de `mostrar`, y aun ahí se tapa `tapar` (ventanas de otras apps por encima).
    SoloApp { mostrar: Vec<Rect>, tapar: Vec<Rect> },
    /// Todo negro (fallo cerrado).
    Negro { motivo: &'static str },
}

impl PlanPrivacidad {
    pub fn nombre(&self) -> &'static str {
        match self {
            PlanPrivacidad::Completa { tapar } if tapar.is_empty() => "completa",
            PlanPrivacidad::Completa { .. } => "excluidas",
            PlanPrivacidad::SoloApp { .. } => "solo_app",
            PlanPrivacidad::Negro { .. } => "negro",
        }
    }
}

/// Qué se ve del cuadro. `ventanas = None` es «el sistema no dio la lista»: con exclusiones o modo privado, todo negro.
pub fn planificar_privacidad(ventanas: Option<&[Ventana]>, p: &Pantalla, img_ancho: u32, img_alto: u32, o: &Opciones) -> PlanPrivacidad {
    let hay_privacidad = !o.apps_excluidas.is_empty() || o.solo_app.is_some();
    let Some(ventanas) = ventanas else {
        return if hay_privacidad { PlanPrivacidad::Negro { motivo: "ventanas_desconocidas" } } else { PlanPrivacidad::Completa { tapar: Vec::new() } };
    };
    let visibles: Vec<(&Ventana, Rect)> =
        ventanas.iter().filter(|v| !v.minimizada).filter_map(|v| a_imagen(&v.rect, p, img_ancho, img_alto).map(|r| (v, r))).collect();
    let excluida = |v: &Ventana| o.apps_excluidas.iter().any(|e| coincide_app(&v.app, e));
    let mut tapar: Vec<Rect> = visibles.iter().filter(|(v, _)| excluida(v)).map(|(_, r)| *r).collect();
    let Some(solo) = o.solo_app.as_deref() else {
        return PlanPrivacidad::Completa { tapar };
    };
    let Some(ultima) = visibles.iter().rposition(|(v, _)| coincide_app(&v.app, solo) && !excluida(v)) else {
        return PlanPrivacidad::Negro { motivo: "app_no_visible" };
    };
    let mostrar: Vec<Rect> = visibles.iter().filter(|(v, _)| coincide_app(&v.app, solo) && !excluida(v)).map(|(_, r)| *r).collect();
    // Toda ventana de otra app que esté por encima de alguna de la app y la corte se tapa.
    for (v, r) in visibles.iter().take(ultima) {
        if !coincide_app(&v.app, solo) && mostrar.iter().any(|m| m.corta(r)) && !tapar.contains(r) {
            tapar.push(*r);
        }
    }
    PlanPrivacidad::SoloApp { mostrar, tapar }
}

/// Pinta en negro (RGBA, alfa intacto) los rectángulos dados.
pub fn tapar(rgba: &mut [u8], ancho: u32, alto: u32, rects: &[Rect]) {
    let (w, h) = (i64::from(ancho), i64::from(alto));
    if rgba.len() < (w * h * 4) as usize {
        return;
    }
    for r in rects {
        let (x0, y0) = (i64::from(r.x).clamp(0, w), i64::from(r.y).clamp(0, h));
        let (x1, y1) = (r.x1().clamp(0, w), r.y1().clamp(0, h));
        for y in y0..y1 {
            for x in x0..x1 {
                let i = ((y * w + x) * 4) as usize;
                rgba[i..i + 3].fill(0);
            }
        }
    }
}

/// Deja visible solo lo de dentro de `mostrar`; el resto, negro.
pub fn solo_dentro(rgba: &mut [u8], ancho: u32, alto: u32, mostrar: &[Rect]) {
    let (w, h) = (i64::from(ancho), i64::from(alto));
    if rgba.len() < (w * h * 4) as usize {
        return;
    }
    for y in 0..h {
        for x in 0..w {
            if !mostrar.iter().any(|r| r.contiene(x, y)) {
                let i = ((y * w + x) * 4) as usize;
                rgba[i..i + 3].fill(0);
            }
        }
    }
}

/// Gris por encima del cual un píxel «tiene contenido» (Freefall `LIT`).
pub const ILUMINADO: u32 = 24;
/// Máximo de píxeles iluminados fuera de las ventanas permitidas (Freefall `FrameGuard.limit`).
pub const LIMITE_GUARDIA: f32 = 0.005;

/// Fracción de píxeles iluminados fuera de `mostrar` (muestreo cada 2 píxeles).
pub fn iluminado_fuera(rgba: &[u8], ancho: u32, alto: u32, mostrar: &[Rect]) -> f32 {
    let (w, h) = (i64::from(ancho), i64::from(alto));
    if rgba.len() < (w * h * 4) as usize {
        return 1.0;
    }
    let (mut fuera, mut luz) = (0u64, 0u64);
    for y in (0..h).step_by(2) {
        for x in (0..w).step_by(2) {
            if mostrar.iter().any(|r| r.contiene(x, y)) {
                continue;
            }
            fuera += 1;
            let i = ((y * w + x) * 4) as usize;
            let g = (u32::from(rgba[i]) * 299 + u32::from(rgba[i + 1]) * 587 + u32::from(rgba[i + 2]) * 114) / 1000;
            if g > ILUMINADO {
                luz += 1;
            }
        }
    }
    if fuera == 0 { 0.0 } else { luz as f32 / fuera as f32 }
}

/// Aplica el plan a la imagen y hace la comprobación por cuadro de `FrameGuard`. Devuelve el plan efectivo (un plan
/// «solo esta app» que no pasa la guardia se convierte en negro).
pub fn aplicar_privacidad(rgba: &mut [u8], ancho: u32, alto: u32, plan: PlanPrivacidad) -> PlanPrivacidad {
    match &plan {
        PlanPrivacidad::Completa { tapar: t } => {
            tapar(rgba, ancho, alto, t);
            plan
        }
        PlanPrivacidad::SoloApp { mostrar, tapar: t } => {
            solo_dentro(rgba, ancho, alto, mostrar);
            tapar(rgba, ancho, alto, t);
            if iluminado_fuera(rgba, ancho, alto, mostrar) > LIMITE_GUARDIA {
                tapar(rgba, ancho, alto, &[Rect::new(0, 0, ancho, alto)]);
                return PlanPrivacidad::Negro { motivo: "guardia" };
            }
            plan
        }
        PlanPrivacidad::Negro { .. } => {
            tapar(rgba, ancho, alto, &[Rect::new(0, 0, ancho, alto)]);
            plan
        }
    }
}

/// Lo que dijo el localizador de contraseñas del sistema.
#[derive(Debug, Clone, PartialEq)]
pub enum Contrasenas {
    /// El sistema buscó y estos son los campos (en unidades globales del sistema). Vacío = no hay ninguno.
    Localizadas(Vec<Rect>),
    /// El sistema no puede decirlo (sin permiso de accesibilidad, sin bus AT-SPI, sin soporte…).
    NoSePuede(&'static str),
}

/// Margen alrededor de cada campo de contraseña (borde, sombra y el emborronado del JPEG).
pub const MARGEN_CONTRASENA: u32 = 4;

/// Tapa los campos de contraseña de esta pantalla. Devuelve `(tapadas_sabido, cuántos, motivo)`.
pub fn tapar_contrasenas(rgba: &mut [u8], ancho: u32, alto: u32, p: &Pantalla, c: &Contrasenas) -> (bool, u32, Option<&'static str>) {
    match c {
        Contrasenas::Localizadas(rs) => {
            let en_imagen: Vec<Rect> = rs.iter().filter_map(|r| a_imagen(&r.con_margen(MARGEN_CONTRASENA), p, ancho, alto)).collect();
            tapar(rgba, ancho, alto, &en_imagen);
            (true, en_imagen.len() as u32, None)
        }
        Contrasenas::NoSePuede(m) => (false, 0, Some(m)),
    }
}

// ─────────────────────────── Pruebas ───────────────────────────

#[cfg(test)]
mod pruebas {
    use super::*;
    use serde_json::json;

    fn pantalla() -> Pantalla {
        Pantalla { id: 7, nombre: "p".into(), x: 0, y: 0, ancho: 100, alto: 50, escala: 1.0, principal: true }
    }

    fn imagen(w: u32, h: u32, v: u8) -> Vec<u8> {
        let mut i = vec![v; (w * h * 4) as usize];
        for p in i.chunks_mut(4) {
            p[3] = 255;
        }
        i
    }

    fn meta() -> Meta {
        Meta {
            id: 0,
            t_ms: 0,
            verificado_ms: 0,
            ancho: 10,
            alto: 10,
            pantalla: 7,
            origen_x: 0,
            origen_y: 0,
            ancho_pt: 10,
            alto_pt: 10,
            escala: 1.0,
            cambiado: true,
            latido: false,
            diferencia: 255.0,
            privacidad: "completa",
            motivo_negro: None,
            contrasenas_tapadas: true,
            campos_tapados: 0,
            motivo_contrasenas: None,
        }
    }

    fn m(t: u64, cambiado: bool) -> Meta {
        Meta { t_ms: t, verificado_ms: t, cambiado, latido: !cambiado, ..meta() }
    }

    // ── Opciones ──

    #[test]
    fn opciones_por_defecto_son_las_de_freefall() {
        let o = opciones(None).unwrap();
        assert_eq!((o.lado, o.fps, o.calidad, o.umbral_cambio, o.latido_ms, o.anillo), (1280, 4.0, 70, 1.5, 2000, 8));
        assert_eq!(o.pantalla, None);
        assert!(o.apps_excluidas.is_empty() && o.solo_app.is_none());
        assert_eq!(opciones(Some(&Value::Null)).unwrap(), o);
        assert_eq!(opciones(Some(&json!({}))).unwrap(), o);
    }

    #[test]
    fn opciones_se_acotan_y_aceptan_los_dos_estilos_de_nombre() {
        let o = opciones(Some(&json!({ "lado": 99999, "fps": 100, "calidad": 5, "umbralCambio": -3, "latido_ms": 1, "anillo": 500, "pantalla": 3, "soloApp": "Safari", "apps_excluidas": ["1Password"] }))).unwrap();
        assert_eq!((o.lado, o.fps, o.calidad, o.umbral_cambio, o.latido_ms, o.anillo), (LADO_MAX, FPS_MAX, 20, 0.0, 250, ANILLO_MAX));
        assert_eq!(o.pantalla, Some(3));
        assert_eq!(o.solo_app.as_deref(), Some("Safari"));
        assert_eq!(o.apps_excluidas, vec!["1Password".to_string()]);
        // La vigencia y el retenido nunca bajan de dos periodos.
        let lento = opciones(Some(&json!({ "fps": 0.5, "vigenciaMs": 500, "retenidoMs": 500 }))).unwrap();
        assert_eq!((lento.vigencia_ms, lento.retenido_ms), (4000, 4000));
    }

    #[test]
    fn opciones_con_campo_desconocido_o_tipo_malo_se_rechazan_enteras() {
        for malo in [
            json!({ "lado": "grande" }),
            json!({ "puerta": true }),
            json!({ "pantalla": -1 }),
            json!({ "pantalla": 1.5 }),
            json!({ "apps_excluidas": "Safari" }),
            json!({ "apps_excluidas": [""] }),
            json!({ "solo_app": "a\u{0}b" }),
            json!({ "fps": f64::NAN }),
            json!([1, 2]),
        ] {
            assert!(opciones(Some(&malo)).is_err(), "{malo}");
        }
        assert!(opciones(Some(&json!({ "apps_excluidas": vec!["x"; MAX_EXCLUIDAS + 1] }))).is_err());
    }

    // ── Permiso ──

    #[test]
    fn la_captura_solo_corre_con_un_true_local() {
        assert!(captura_permitida_en(r#"{"control_puerta_propia":true}"#));
        assert!(captura_permitida_en(r#"{"control_captura_propia":true,"indicador":"punto"}"#));
        // Apagada de fábrica y ante la duda.
        for no in ["", "{}", "no es json", r#"{"control_puerta_propia":"true"}"#, r#"{"control_puerta_propia":1}"#, r#"{"control_puerta_propia":false}"#, r#"{"puerta_propia":true}"#] {
            assert!(!captura_permitida_en(no), "{no}");
        }
    }

    // ── Pantallas ──

    #[test]
    fn se_elige_la_pantalla_pedida_la_principal_o_se_niega() {
        let a = Pantalla { id: 1, principal: false, ..pantalla() };
        let b = Pantalla { id: 2, principal: true, ..pantalla() };
        let ps = [a.clone(), b.clone()];
        assert_eq!(elegir_pantalla(&ps, None).unwrap().id, 2);
        assert_eq!(elegir_pantalla(&ps, Some(1)).unwrap().id, 1);
        assert_eq!(elegir_pantalla(&ps, Some(9)), Err("pantalla_desconocida"));
        assert_eq!(elegir_pantalla(&[], None), Err("sin_pantallas"));
        assert_eq!(elegir_pantalla(&[a], None).unwrap().id, 1, "sin principal, la primera");
    }

    #[test]
    fn el_cuadro_nunca_se_amplia_y_respeta_el_lado() {
        assert_eq!(tamano_cuadro(2560, 1600, 1280), (1280, 800));
        assert_eq!(tamano_cuadro(800, 600, 1280), (800, 600));
        assert_eq!(tamano_cuadro(1000, 3000, 1280), (427, 1280));
        assert_eq!(tamano_cuadro(0, 10, 1280), (0, 0));
    }

    // ── Puerta de cambio ──

    #[test]
    fn la_puerta_guarda_el_primero_los_cambios_y_el_latido() {
        let mut p = PuertaCambio::new(1.5, 2000);
        let gris = miniatura(&imagen(200, 100, 100), 200, 100).unwrap();
        assert_eq!(gris.len(), (MINI_ANCHO * MINI_ALTO) as usize);
        let v = p.comprobar(gris.clone(), 0);
        assert!(v.guardar && v.cambiado && !v.latido);
        let v = p.comprobar(gris.clone(), 500);
        assert!(!v.guardar, "igual y sin latido: no se guarda");
        assert_eq!(v.puntuacion, 0.0);
        let v = p.comprobar(gris.clone(), 2000);
        assert!(v.guardar && v.latido && !v.cambiado, "latido");
        let claro = miniatura(&imagen(200, 100, 110), 200, 100).unwrap();
        let v = p.comprobar(claro, 2100);
        assert!(v.guardar && v.cambiado && v.puntuacion >= 9.0);
        p.reiniciar();
        assert!(p.comprobar(gris, 2200).cambiado);
    }

    #[test]
    fn un_cambio_pequeno_bajo_el_umbral_no_cuenta() {
        let mut p = PuertaCambio::new(1.5, 60_000);
        let mut img = imagen(96, 60, 50);
        p.comprobar(miniatura(&img, 96, 60).unwrap(), 0);
        // Un píxel distinto en 5760: diferencia media ínfima.
        img[0] = 255;
        let v = p.comprobar(miniatura(&img, 96, 60).unwrap(), 10);
        assert!(!v.guardar && v.puntuacion < 1.5);
        assert_eq!(miniatura(&[1, 2, 3], 10, 10), None, "imagen corta: no se sabe");
        assert_eq!(diferencia(None, &[1]), 255.0);
        assert_eq!(diferencia(Some(&[1, 2]), &[1]), 255.0);
    }

    // ── Anillo y vigencia ──

    #[test]
    fn el_anillo_guarda_ocho_con_ids_crecientes() {
        let mut a = Anillo::new(8);
        for t in 0..10 {
            a.meter(m(t * 100, true), vec![t as u8]);
        }
        assert_eq!(a.len(), 8);
        assert_eq!(a.ids(), (3..=10).collect::<Vec<_>>());
        assert_eq!(a.ultimo().unwrap().jpeg, vec![9]);
        assert!(a.por_id(1).is_none());
        assert_eq!(a.desde(None).unwrap().meta.id, 10);
        assert_eq!(a.desde(Some(9)).unwrap().meta.id, 10);
        assert!(a.desde(Some(10)).is_none(), "nada nuevo");
        a.vaciar();
        assert!(a.is_empty());
        assert_eq!(a.meter(m(0, true), vec![]), 11, "los ids nunca se repiten");
    }

    #[test]
    fn un_cuadro_vale_mientras_la_pantalla_sigue_igual() {
        let mut a = Anillo::new(8);
        let id = a.meter(m(1000, true), vec![]);
        assert_eq!(a.vigente(id, 1500, 3000, false), Ok(()));
        // Sin confirmar, envejece.
        assert_eq!(a.vigente(id, 5000, 3000, false), Err(Obsoleto::Viejo { edad_ms: 4000 }));
        // La captura confirma que sigue igual: vuelve a valer.
        a.verificar_ultimo(4800);
        assert_eq!(a.vigente(id, 5000, 3000, false), Ok(()));
        // Un latido posterior (misma pantalla) no lo invalida y cuenta como visto.
        a.meter(m(6000, false), vec![]);
        assert_eq!(a.vigente(id, 7000, 3000, false), Ok(()));
    }

    #[test]
    fn un_cuadro_cambiado_fuera_del_anillo_o_retenido_no_vale() {
        let mut a = Anillo::new(2);
        assert_eq!(a.vigente(1, 0, 3000, false), Err(Obsoleto::SinCuadros));
        let viejo = a.meter(m(0, true), vec![]);
        let nuevo = a.meter(m(100, true), vec![]);
        assert_eq!(a.vigente(viejo, 200, 3000, false), Err(Obsoleto::Cambio { nuevo }));
        assert_eq!(a.vigente(nuevo, 200, 3000, false), Ok(()));
        a.meter(m(200, false), vec![]);
        assert_eq!(a.vigente(viejo, 300, 3000, false), Err(Obsoleto::FueraDelAnillo));
        assert_eq!(a.vigente(999, 300, 3000, false), Err(Obsoleto::FueraDelAnillo));
        assert_eq!(a.vigente(nuevo, 300, 3000, true), Err(Obsoleto::Retenido), "retenido manda");
        assert_eq!(Obsoleto::Cambio { nuevo: 1 }.codigo(), "stale_target");
        assert_eq!(Obsoleto::Retenido.codigo(), "frames_held");
    }

    #[test]
    fn retenido_y_perdida() {
        assert!(retenido(None, 0, 2000, false), "sin ningún cuadro: retenido");
        assert!(!retenido(Some(1000), 2500, 2000, false));
        assert!(retenido(Some(1000), 3500, 2000, false));
        assert!(retenido(Some(1000), 1000, 2000, true), "perdida manda");
        let mut f = Fallos::default();
        assert!(!f.fallo() && !f.fallo());
        assert!(f.fallo(), "al tercero, perdida");
        f.bien();
        assert!(!f.fallo());
    }

    // ── Privacidad ──

    #[test]
    fn las_ventanas_pasan_a_pixeles_de_la_imagen() {
        // Pantalla de 100×50 puntos capturada a 200×100 píxeles (Retina ×2), con origen desplazado.
        let p = Pantalla { x: 100, y: 0, ..pantalla() };
        assert_eq!(a_imagen(&Rect::new(110, 10, 20, 5), &p, 200, 100), Some(Rect::new(20, 20, 40, 10)));
        assert_eq!(a_imagen(&Rect::new(90, -10, 20, 20), &p, 200, 100), Some(Rect::new(0, 0, 20, 20)), "recortada");
        assert_eq!(a_imagen(&Rect::new(0, 0, 50, 50), &p, 200, 100), None, "en otra pantalla");
        assert_eq!(a_imagen(&Rect::new(110, 10, 0, 5), &p, 200, 100), None);
    }

    #[test]
    fn coincidencia_de_apps() {
        assert!(coincide_app("com.apple.Safari", "safari"));
        assert!(coincide_app("Safari", "com.apple.Safari"));
        assert!(coincide_app("1Password.exe", "1password"));
        assert!(coincide_app("KeePassXC", "keepassxc"));
        assert!(!coincide_app("Safari", "Safar"));
        assert!(!coincide_app("", ""));
        assert!(!coincide_app("Notas", " "));
    }

    fn v(app: &str, r: Rect) -> Ventana {
        Ventana { app: app.into(), rect: r, minimizada: false }
    }

    #[test]
    fn sin_privacidad_se_ve_todo_aunque_no_haya_lista() {
        let o = Opciones::default();
        assert_eq!(planificar_privacidad(None, &pantalla(), 100, 50, &o), PlanPrivacidad::Completa { tapar: vec![] });
    }

    #[test]
    fn las_apps_excluidas_salen_en_negro_y_sin_lista_todo_negro() {
        let o = Opciones { apps_excluidas: vec!["1Password".into()], ..Opciones::default() };
        let vs = [v("Notas", Rect::new(0, 0, 100, 50)), v("1Password", Rect::new(10, 10, 20, 10)), Ventana { minimizada: true, ..v("1Password", Rect::new(50, 10, 20, 10)) }];
        let plan = planificar_privacidad(Some(&vs), &pantalla(), 100, 50, &o);
        assert_eq!(plan, PlanPrivacidad::Completa { tapar: vec![Rect::new(10, 10, 20, 10)] });
        assert_eq!(plan.nombre(), "excluidas");
        let mut img = imagen(100, 50, 200);
        let efectivo = aplicar_privacidad(&mut img, 100, 50, plan);
        assert_eq!(efectivo.nombre(), "excluidas");
        let px = |x: usize, y: usize| img[(y * 100 + x) * 4];
        assert_eq!((px(15, 15), px(5, 5), px(55, 15)), (0, 200, 200));
        assert_eq!(planificar_privacidad(None, &pantalla(), 100, 50, &o), PlanPrivacidad::Negro { motivo: "ventanas_desconocidas" });
    }

    #[test]
    fn solo_esta_app_deja_ver_sus_ventanas_y_tapa_las_de_encima() {
        let o = Opciones { solo_app: Some("Notas".into()), ..Opciones::default() };
        // Arriba: un diálogo de otra app encima de Notas; luego Notas; abajo, el navegador.
        let vs = [v("Chat", Rect::new(20, 10, 10, 10)), v("Notas", Rect::new(10, 5, 40, 30)), v("Navegador", Rect::new(0, 0, 100, 50))];
        let plan = planificar_privacidad(Some(&vs), &pantalla(), 100, 50, &o);
        assert_eq!(plan, PlanPrivacidad::SoloApp { mostrar: vec![Rect::new(10, 5, 40, 30)], tapar: vec![Rect::new(20, 10, 10, 10)] });
        let mut img = imagen(100, 50, 200);
        let efectivo = aplicar_privacidad(&mut img, 100, 50, plan);
        assert_eq!(efectivo.nombre(), "solo_app");
        let px = |x: usize, y: usize| img[(y * 100 + x) * 4];
        assert_eq!(px(12, 7), 200, "Notas se ve");
        assert_eq!(px(25, 15), 0, "el chat de encima no");
        assert_eq!(px(80, 40), 0, "el navegador de debajo no");
        assert_eq!(iluminado_fuera(&img, 100, 50, &[Rect::new(10, 5, 40, 30)]), 0.0);
    }

    #[test]
    fn solo_esta_app_falla_cerrado() {
        let o = Opciones { solo_app: Some("Notas".into()), ..Opciones::default() };
        let otra = [v("Navegador", Rect::new(0, 0, 100, 50))];
        assert_eq!(planificar_privacidad(Some(&otra), &pantalla(), 100, 50, &o), PlanPrivacidad::Negro { motivo: "app_no_visible" });
        assert_eq!(planificar_privacidad(None, &pantalla(), 100, 50, &o), PlanPrivacidad::Negro { motivo: "ventanas_desconocidas" });
        // Excluida y «solo» a la vez: gana la exclusión.
        let ambas = Opciones { apps_excluidas: vec!["Notas".into()], ..o.clone() };
        assert_eq!(planificar_privacidad(Some(&[v("Notas", Rect::new(0, 0, 10, 10))]), &pantalla(), 100, 50, &ambas), PlanPrivacidad::Negro { motivo: "app_no_visible" });
        let mut img = imagen(10, 10, 255);
        let plan = aplicar_privacidad(&mut img, 10, 10, PlanPrivacidad::Negro { motivo: "x" });
        assert_eq!(plan.nombre(), "negro");
        assert!(img.chunks(4).all(|p| p[..3] == [0, 0, 0]));
    }

    #[test]
    fn la_guardia_por_cuadro_convierte_en_negro_lo_que_se_escapa() {
        // Un plan «solo app» cuyo rectángulo a mostrar es vacío deja todo negro: pasa. Uno con `mostrar` fuera de la
        // imagen tampoco deja nada iluminado. Simulamos una fuga: la imagen se ilumina DESPUÉS de enmascarar.
        let mostrar = vec![Rect::new(0, 0, 5, 10)];
        let mut img = imagen(10, 10, 255);
        solo_dentro(&mut img, 10, 10, &mostrar);
        assert_eq!(iluminado_fuera(&img, 10, 10, &mostrar), 0.0);
        let fuga = imagen(10, 10, 255);
        assert!(iluminado_fuera(&fuga, 10, 10, &mostrar) > LIMITE_GUARDIA);
        assert_eq!(iluminado_fuera(&[0u8; 4], 10, 10, &mostrar), 1.0, "imagen corta: se da por fuga");
    }

    #[test]
    fn las_contrasenas_se_tapan_antes_de_codificar_o_se_dice_que_no_se_puede() {
        let p = pantalla();
        let mut img = imagen(100, 50, 200);
        let (sabido, n, motivo) = tapar_contrasenas(&mut img, 100, 50, &p, &Contrasenas::Localizadas(vec![Rect::new(40, 20, 20, 6)]));
        assert_eq!((sabido, n, motivo), (true, 1, None));
        let px = |img: &[u8], x: usize, y: usize| img[(y * 100 + x) * 4];
        assert_eq!(px(&img, 50, 22), 0);
        assert_eq!(px(&img, 37, 18), 0, "con margen");
        assert_eq!(px(&img, 10, 10), 200);
        // Localizadas sin ninguna: se sabe, nada tapado.
        let mut limpia = imagen(100, 50, 200);
        assert_eq!(tapar_contrasenas(&mut limpia, 100, 50, &p, &Contrasenas::Localizadas(vec![])), (true, 0, None));
        // No se puede saber: nada tapado y bandera en falso.
        let mut otra = imagen(100, 50, 200);
        assert_eq!(tapar_contrasenas(&mut otra, 100, 50, &p, &Contrasenas::NoSePuede("sin_accesibilidad")), (false, 0, Some("sin_accesibilidad")));
        assert_eq!(otra, imagen(100, 50, 200));
    }
}
