//! Biblioteca del ayudante privilegiado macOS.
//! Exporta los tipos y funciones públicas para pruebas.

pub mod ordenes;
pub mod servidor;
pub mod validacion;

pub use ordenes::{OrdenAyudante, EjecutarResultado};
pub use servidor::ServidorAyudante;
pub use validacion::{CredencialesCliente, validar_cliente, credenciales_aceptables};