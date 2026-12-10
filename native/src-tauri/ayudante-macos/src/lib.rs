//! Biblioteca del ayudante privilegiado macOS.
//! Exporta los tipos y funciones públicas para pruebas.

pub mod ordenes;
pub mod servidor;
pub mod validacion;

pub use ordenes::{OrdenAyudante, EjecutarResultado};
pub use servidor::ServidorAyudante;
pub use validacion::{
    CredencialesCliente, ErrorValidacion, convertir_pid, credenciales_aceptables,
    ejecutable_aceptable, validar_cliente, validar_cliente_es_starseed,
};