//! FF1221N1 · Motor de la puerta nativa de entrada propia en Android (servicio de accesibilidad) — MARCADOR del frente «núcleo».
//!
//! El frente de este sistema sustituye SOLO el cuerpo de `motor()` (y añade lo que necesite en este archivo). Hasta entonces
//! el núcleo (`control_entrada_propia.rs`) recibe `MotorSinSoporte`: todo sobre contesta `sin_soporte` y nada se finge.
//! El motor de verdad implementa `MotorEntradaPropia` (`control_entrada_propia_logica.rs`), nunca se salta `decidir` (lo
//! llama el núcleo) y, si tiene vigía de entrada física, llama a `control_entrada_propia::nota_entrada_local`,
//! `nota_esc_fisico` y `vigia_presente`.

use crate::control_entrada_propia_logica as l;

pub fn motor() -> Box<dyn l::MotorEntradaPropia> {
    Box::new(l::MotorSinSoporte)
}
