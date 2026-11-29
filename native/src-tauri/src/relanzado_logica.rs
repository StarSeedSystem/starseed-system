// ═══════════════════════════════════════════════════════════════════════════
// relanzado_logica — cómo se vuelve a abrir la app tras una actualización (LNX1128 · 2026-11-28).
// Solo std: se prueba en cualquier sistema (scripts/ci/probar-logica-rust.sh la recoge).
// ---------------------------------------------------------------------------
// Problema: `app.restart()` repite los argumentos con que se lanzó el proceso. Si la app había
// arrancado con el sistema (`--segundo-plano`: ventana oculta), tras actualizar volvía a arrancar
// sin ventana y la persona tenía que abrirla a mano.
// Regla:
//   · si NO estaba en segundo plano → mismos argumentos;
//   · si estaba en segundo plano pero la ventana está visible, o la persona pidió reiniciar
//     (botón «Reiniciar ahora») → se quita `--segundo-plano`: la ventana se abre;
//   · si estaba en segundo plano y nadie la había abierto (reinicio automático) → sigue en
//     segundo plano y se añade `--actualizado`: el proceso nuevo deja el aviso
//     «StarSeed OS se actualizó a la X».
// Los argumentos van SIN el nombre del programa (el primero de la línea de órdenes).
// ═══════════════════════════════════════════════════════════════════════════

#![allow(dead_code)]

pub const ARG_SEGUNDO_PLANO: &str = "--segundo-plano";
/// Marca que lleva el proceso relanzado en segundo plano para avisar de la actualización.
pub const ARG_ACTUALIZADO: &str = "--actualizado";

/// Argumentos con los que se relanza la app y si el proceso nuevo debe avisar.
#[derive(Debug, PartialEq, Eq, Clone)]
pub struct Relanzado {
    pub args: Vec<String>,
    /// El proceso nuevo seguirá en segundo plano y debe dejar el aviso de actualización.
    pub avisar: bool,
}

pub fn decidir_relanzado(args: &[String], pidio_persona: bool, ventana_visible: bool) -> Relanzado {
    // Una marca de relanzado anterior no se hereda.
    let base: Vec<String> = args.iter().filter(|a| a.as_str() != ARG_ACTUALIZADO).cloned().collect();
    let en_segundo_plano = base.iter().any(|a| a == ARG_SEGUNDO_PLANO);
    if !en_segundo_plano {
        return Relanzado { args: base, avisar: false };
    }
    if pidio_persona || ventana_visible {
        let sin: Vec<String> = base.into_iter().filter(|a| a != ARG_SEGUNDO_PLANO).collect();
        return Relanzado { args: sin, avisar: false };
    }
    let mut con = base;
    con.push(ARG_ACTUALIZADO.to_string());
    Relanzado { args: con, avisar: true }
}

/// ¿Este proceso es el relanzado en segundo plano tras una actualización?
pub fn es_relanzado_tras_actualizar(args: &[String]) -> bool {
    args.iter().any(|a| a == ARG_ACTUALIZADO)
}

/// Texto del aviso.
pub fn texto_aviso(version: &str) -> String {
    let v = version.trim();
    if v.is_empty() {
        "StarSeed OS se actualizó".to_string()
    } else {
        format!("StarSeed OS se actualizó a la {v}")
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn v(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn sin_segundo_plano_no_cambia_nada() {
        let r = decidir_relanzado(&v(&["--x"]), false, false);
        assert_eq!(r, Relanzado { args: v(&["--x"]), avisar: false });
        assert_eq!(decidir_relanzado(&[], true, true).args.len(), 0);
    }

    #[test]
    fn la_persona_pidio_reiniciar_abre_la_ventana() {
        let r = decidir_relanzado(&v(&["--segundo-plano", "--x"]), true, false);
        assert_eq!(r, Relanzado { args: v(&["--x"]), avisar: false });
    }

    #[test]
    fn ventana_visible_abre_la_ventana() {
        let r = decidir_relanzado(&v(&["--segundo-plano"]), false, true);
        assert_eq!(r, Relanzado { args: v(&[]), avisar: false });
    }

    #[test]
    fn en_segundo_plano_sin_nadie_mirando_sigue_oculta_con_aviso() {
        let r = decidir_relanzado(&v(&["--segundo-plano"]), false, false);
        assert_eq!(r, Relanzado { args: v(&["--segundo-plano", "--actualizado"]), avisar: true });
        assert!(es_relanzado_tras_actualizar(&r.args));
    }

    #[test]
    fn la_marca_no_se_acumula_ni_se_hereda() {
        let r = decidir_relanzado(&v(&["--segundo-plano", "--actualizado"]), false, false);
        assert_eq!(r.args, v(&["--segundo-plano", "--actualizado"]));
        let r2 = decidir_relanzado(&v(&["--segundo-plano", "--actualizado"]), true, false);
        assert_eq!(r2.args.len(), 0);
        let r3 = decidir_relanzado(&v(&["--actualizado"]), false, false);
        assert_eq!(r3, Relanzado { args: v(&[]), avisar: false });
    }

    #[test]
    fn texto_del_aviso() {
        assert_eq!(texto_aviso("0.1.0-prueba.71"), "StarSeed OS se actualizó a la 0.1.0-prueba.71");
        assert_eq!(texto_aviso(" "), "StarSeed OS se actualizó");
        assert!(!es_relanzado_tras_actualizar(&v(&["--segundo-plano"])));
    }
}
