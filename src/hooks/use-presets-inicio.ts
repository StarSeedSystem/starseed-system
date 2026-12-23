"use client";

/**
 * Aplica los temas completos (PRE1222), tanto los presets del final de la guía como los de la persona: apariencia, modo
 * claro u oscuro, iconos, cursor y widgets del Inicio, todo de una vez. Antes del primero guarda cómo estaba todo; «el
 * actual» lo devuelve. También convierte el aspecto de ahora en un tema propio.
 */

import { useCallback, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { defaultConfig, useAppearance, type AppearanceConfig, type DeepPartial } from "@/context/appearance-context";
import { guardarPerfilIconos, leerPerfilIconos, quitarPlantillaDelPerfil } from "@/lib/dock/iconos/almacen";
import { perfilVacio } from "@/lib/dock/iconos/modelo";
import { plantillaDeSerie } from "@/lib/dock/iconos/plantillas-serie";
import { appliedTheme, applyTheme, quitarTemaAplicado } from "@/lib/design/theme-engine";
import { localizarPredeterminada } from "@/components/dashboard/pestanas/migracion";
import { guardarAntes, guardarTableros, leerAntes, leerTableros, type EstadoAnterior } from "@/lib/estilos/almacen-preset";
import { conInicio, inicioIntacto } from "@/lib/estilos/inicio-preset";
import { PRESET_ACTUAL, presetPorId, recortarConfig, type ConfigPreset, type CursorTema, type PresetInicio } from "@/lib/estilos/presets-inicio";
import { DEFAULT_CONFIG as CURSOR_FABRICA, setCursorFxConfig, useCursorFxConfig, type CursorFxConfig } from "@/components/desktop/cursor-fx";
import { editarAjustesCursor, leerAjustesCursor } from "@/lib/desktop/cursor-ajustes";
import { empaquetarPiezas, instalarPiezas, registrarPieza } from "@/lib/estilos/piezas-tema";
import { empaquetarEstilosPropios, instalarEstilos } from "@/lib/widgets/estilos/almacen";
import * as menusPropios from "@/lib/estilos/menus/propios";
import { capturarTema, type TemaPropio } from "@/lib/estilos/tema-completo";
import { crearIdTema, guardarTema, leerTemas, suscribirTemas, temasEnServidor, type ResultadoGuardar } from "@/lib/estilos/temas-almacen";
import { parcheSeleccion, type SeleccionEstilos } from "@/lib/estilos/seleccion";

// El material viaja entero en su id; los estilos de widget y de menú creados por la persona, no.
registrarPieza("widgets", { empaquetar: empaquetarEstilosPropios, instalar: instalarEstilos });
registrarPieza("menus", { empaquetar: menusPropios.empaquetar, instalar: menusPropios.instalar });

export interface ResultadoPreset {
  /** false = la persona había cambiado su Inicio y se conservó. */
  inicioAplicado: boolean;
}

export interface PresetsInicio {
  /** Id del tema en uso (`actual` si no hay ninguno). */
  elegido: string;
  /** Los temas guardados o instalados por la persona. */
  propios: TemaPropio[];
  aplicar: (id: string) => ResultadoPreset;
  /** Pone los widgets del preset en el Inicio aunque la persona lo hubiera cambiado (el anterior queda en el «antes»). */
  ponerInicio: (id: string) => boolean;
  /** Guarda el aspecto de ahora como tema propio. Con `id`, actualiza ese tema en vez de crear otro. */
  guardarActual: (d: { nombre: string; descripcion?: string; conInicio: boolean; id?: string }) => ResultadoGuardar;
}

function temaPorId(id: string): PresetInicio | null {
  return presetPorId(id) ?? leerTemas().find((t) => t.id === id) ?? null;
}

function ponerCursor(c: CursorTema): void {
  setCursorFxConfig({ cursor: c.cursor, click: c.click } as CursorFxConfig);
  editarAjustesCursor("cuenta", { aura: c.aura });
}

function deps(): { uuid: () => string; ahora: string } {
  return { uuid: () => crypto.randomUUID(), ahora: new Date().toISOString() };
}

const INICIO = { categoryId: "social", name: "Inicio" } as const;

export function usePresetsInicio(): PresetsInicio {
  const { rawConfig, updateConfig } = useAppearance();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const cursorFx = useCursorFxConfig();
  const propios = useSyncExternalStore(suscribirTemas, leerTemas, temasEnServidor);
  const elegido = rawConfig.estilos?.preset ?? PRESET_ACTUAL;

  const escribir = useCallback((config: ConfigPreset, estilos: SeleccionEstilos) => {
    updateConfig({ ...config, estilos: parcheSeleccion(rawConfig.estilos, estilos) } as DeepPartial<AppearanceConfig>);
  }, [rawConfig.estilos, updateConfig]);

  const cursorActual = useCallback((): CursorTema => {
    const aura = leerAjustesCursor().cuenta.aura;
    return { cursor: cursorFx.cursor, click: cursorFx.click, ...(aura ? { aura } : {}) };
  }, [cursorFx]);

  const aplicar = useCallback((id: string): ResultadoPreset => {
    const preset = temaPorId(id);
    const antes = leerAntes();
    const tableros = leerTableros();

    if (!preset) {
      // Volver al diseño actual. Sin tema puesto, o si el pedido ya no existe, no hay nada que cambiar.
      if (id !== PRESET_ACTUAL || elegido === PRESET_ACTUAL) return { inicioAplicado: true };
      escribir(antes?.config ? completar(antes.config) : recortarConfig(defaultConfig), antes?.estilos ?? {});
      setTheme(antes?.tema ?? "dark");
      if (antes?.temaCatalogo) applyTheme(antes.temaCatalogo.id, antes.temaCatalogo.mode as "light" | "dark" | "auto");
      if (antes) guardarPerfilIconos({ ...antes.iconos, actualizado: Date.now() });
      else quitarPlantillaDelPerfil();
      ponerCursor(antes?.cursor ?? CURSOR_FABRICA);
      const inicioAplicado = devolverInicio(antes);
      guardarAntes(null);
      return { inicioAplicado };
    }

    if (elegido === PRESET_ACTUAL) {
      const tablero = localizarPredeterminada(tableros.dashboards, INICIO);
      guardarAntes({
        v: 1,
        config: recortarConfig(rawConfig),
        estilos: rawConfig.estilos ?? {},
        tema: theme ?? "dark",
        temaCatalogo: appliedTheme(),
        iconos: leerPerfilIconos(),
        cursor: cursorActual(),
        inicio: tablero ? { tablero, widgets: tableros.widgets[tablero.id] ?? [] } : null,
      });
    }
    instalarPiezas((preset as TemaPropio).piezas);
    quitarTemaAplicado();
    escribir(preset.config, { ...preset.estilos, preset: preset.id });
    setTheme(preset.tema);
    const { propia } = preset.iconos;
    const plantilla = propia ?? plantillaDeSerie(preset.iconos.plantilla) ?? plantillaDeSerie(preset.iconos.respaldo);
    if (propia === null) quitarPlantillaDelPerfil();
    else if (plantilla) guardarPerfilIconos({ ...leerPerfilIconos(), plantilla, actualizado: Date.now() });
    ponerCursor(preset.cursor);
    if (!preset.inicio.length) return { inicioAplicado: true };
    const r = conInicio(tableros, preset, deps());
    return { inicioAplicado: r.aplicado && guardarTableros(r) };
  }, [cursorActual, elegido, escribir, rawConfig, setTheme, theme]);

  const ponerInicio = useCallback((id: string): boolean => {
    const preset = temaPorId(id);
    if (!preset?.inicio.length) return false;
    const t = leerTableros();
    const d = localizarPredeterminada(t.dashboards, INICIO) as (typeof t.dashboards)[number] | undefined;
    const suyos = d ? t.widgets[d.id] ?? [] : [];
    // El Inicio que la persona arregló a mano se guarda antes de taparlo: «el actual» lo devuelve.
    if (d && !inicioIntacto(d, suyos)) guardarAntes({ ...(leerAntes() ?? antesDeFabrica()), inicio: { tablero: d, widgets: suyos } });
    return guardarTableros(conInicio(t, preset, deps(), true));
  }, []);

  const guardarActual = useCallback<PresetsInicio["guardarActual"]>((d) => {
    const t = leerTableros();
    const tablero = localizarPredeterminada(t.dashboards, INICIO);
    const estilos = rawConfig.estilos ?? {};
    return guardarTema(capturarTema({
      config: recortarConfig(rawConfig),
      tema: resolvedTheme === "light" ? "light" : "dark",
      estilos,
      iconos: leerPerfilIconos().plantilla,
      cursor: cursorActual(),
      widgets: d.conInicio && tablero ? t.widgets[tablero.id] ?? [] : null,
      piezas: empaquetarPiezas(estilos),
    }, { id: d.id ?? crearIdTema(d.nombre), nombre: d.nombre, descripcion: d.descripcion, creado: new Date().toISOString() }));
  }, [cursorActual, rawConfig, resolvedTheme]);

  return { elegido, propios, aplicar, ponerInicio, guardarActual };
}

/** Sin «antes» en este aparato (el tema se puso en otro), lo anterior es el diseño de fábrica. */
function antesDeFabrica(): EstadoAnterior {
  return { v: 1, config: recortarConfig(defaultConfig), estilos: {}, tema: "dark", temaCatalogo: null, iconos: perfilVacio(), cursor: CURSOR_FABRICA, inicio: null };
}

/** El «antes» pasó por JSON, que pierde los campos `undefined`; se reponen para que apaguen lo que puso el preset. */
function completar(c: ConfigPreset): ConfigPreset {
  return recortarConfig({ ...defaultConfig, ...c } as AppearanceConfig);
}

/** Devuelve el Inicio de antes si el del preset sigue sin tocar; si la persona lo cambió después, se queda el suyo. */
function devolverInicio(antes: EstadoAnterior | null): boolean {
  const t = leerTableros();
  const d = localizarPredeterminada(t.dashboards, INICIO) as (typeof t.dashboards)[number] | undefined;
  if (!d?.preset) return true;
  if (!inicioIntacto(d, t.widgets[d.id] ?? [])) return false;
  const previo = antes?.inicio;
  if (previo && previo.tablero.id === d.id) {
    return guardarTableros({
      dashboards: t.dashboards.map((x) => (x.id === d.id ? { ...previo.tablero, updated_at: new Date().toISOString() } : x)),
      widgets: { ...t.widgets, [d.id]: previo.widgets },
    });
  }
  return guardarTableros(conInicio(t, null, deps()));
}
