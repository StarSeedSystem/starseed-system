//! Estado del servidor del ayudante.

use std::collections::HashMap;
use std::sync::RwLock;

/// Estado compartido del servidor del ayudante.
pub struct ServidorAyudante {
    /// Series de discos autorizadas para formatear.
    series_autorizadas: RwLock<Vec<String>>,
    /// Contador de órdenes ejecutadas.
    ordenes_ejecutadas: RwLock<u64>,
}

impl ServidorAyudante {
    /// Crea un nuevo servidor.
    pub fn new() -> Self {
        Self {
            series_autorizadas: RwLock::new(Vec::new()),
            ordenes_ejecutadas: RwLock::new(0),
        }
    }

    /// Obtiene las series autorizadas.
    pub fn series_autorizadas(&self) -> Vec<String> {
        self.series_autorizadas.read().unwrap().clone()
    }

    /// Establece las series autorizadas.
    pub fn set_series_autorizadas(&self, series: Vec<String>) {
        *self.series_autorizadas.write().unwrap() = series;
    }

    /// Incrementa el contador de órdenes.
    pub fn incrementar_ordenes(&self) {
        *self.ordenes_ejecutadas.write().unwrap() += 1;
    }

    /// Obtiene el contador de órdenes.
    pub fn ordenes_ejecutadas(&self) -> u64 {
        *self.ordenes_ejecutadas.read().unwrap()
    }

    /// Verifica si una serie está autorizada.
    pub fn serie_autorizada(&self, serie: &str) -> bool {
        self.series_autorizadas.read().unwrap().contains(&serie.to_string())
    }
}

impl Default for ServidorAyudante {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn servidor_nuevo_tiene_listas_vacias() {
        let s = ServidorAyudante::new();
        assert!(s.series_autorizadas().is_empty());
        assert_eq!(s.ordenes_ejecutadas(), 0);
    }

    #[test]
    fn servidor_gestiona_series() {
        let s = ServidorAyudante::new();
        s.set_series_autorizadas(vec!["ABC123".into(), "XYZ789".into()]);
        assert!(s.serie_autorizada("ABC123"));
        assert!(s.serie_autorizada("XYZ789"));
        assert!(!s.serie_autorizada("NO_AUTORIZADA"));
    }

    #[test]
    fn servidor_incrementa_contador() {
        let s = ServidorAyudante::new();
        assert_eq!(s.ordenes_ejecutadas(), 0);
        s.incrementar_ordenes();
        s.incrementar_ordenes();
        assert_eq!(s.ordenes_ejecutadas(), 2);
    }
}