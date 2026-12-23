"use client";

/**
 * Cómo un menú del Menú StarSeed se pone su estilo (EST1222B). `useEstiloMenu(orilla)` dice cuál toca según la
 * apariencia de la persona y devuelve los atributos y variables para la raíz del menú; `CapaMenu` pinta el fondo, el
 * motivo y el marco. Sin estilo elegido devuelve vacío y no se monta nada: el menú queda como siempre.
 */

import { useContext, useMemo, type CSSProperties } from "react";
import { EstilosContext } from "@/lib/estilos/contexto";
import { estiloDeMenu, type OrillaMenu } from "@/lib/estilos/seleccion";
import type { EstiloMenu } from "@/lib/estilos/menus/modelo";
import { CSS_MENUS, acentoDe, atributosMenu, variablesMenu } from "@/lib/estilos/menus/pintar";
import { resolverEstiloMenu, useMenusPropios } from "@/lib/estilos/menus/propios";

export interface MenuVestido {
  estilo: EstiloMenu;
  atributos: Record<string, string>;
  variables: CSSProperties;
  acento: string;
}

export function vestirMenu(estilo: EstiloMenu, orilla: OrillaMenu): MenuVestido {
  return {
    estilo,
    atributos: { ...atributosMenu(estilo), "data-menu-orilla": orilla },
    variables: variablesMenu(estilo, orilla) as CSSProperties,
    acento: acentoDe(estilo, orilla),
  };
}

export function useEstiloMenu(orilla: OrillaMenu): MenuVestido | null {
  const estilos = useContext(EstilosContext);
  const propios = useMenusPropios();
  const id = estiloDeMenu(estilos, orilla);
  return useMemo(() => {
    const e = resolverEstiloMenu(id, propios);
    return e ? vestirMenu(e, orilla) : null;
  }, [id, propios, orilla]);
}

/** Van dentro de la raíz del menú, que ya está posicionada. */
export function CapaMenu() {
  return (
    <>
      <style href="ss-estilos-menus" precedence="default">{CSS_MENUS}</style>
      <span aria-hidden="true" data-menu-capa="fondo" />
      <span aria-hidden="true" data-menu-capa="motivo" />
      <span aria-hidden="true" data-menu-capa="marco" />
    </>
  );
}
