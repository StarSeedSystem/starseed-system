/**
 * Selección de estilos de la persona (EST1222) — PURO.
 *
 * Forma COMÚN en la que se guarda qué estilo lleva cada parte del OS: los widgets, los menús del
 * multimenú y el material (transparencia y tono) de los elementos. Vive en `AppearanceConfig.estilos`
 * (clave `appearance-config-v2`, que ya viaja con la cuenta), así que se cambia con
 * `updateConfig({ estilos: … })` y no hace falta otra clave ni otra sincronización.
 *
 * Aquí solo se guardan IDS. Qué dibuja cada id lo decide el catálogo de su área:
 *   · widgets  → catálogo de estilos de widget (por tipo o por defecto para todos)
 *   · menus    → catálogo de estilos del multimenú, uno por orilla
 *   · material → catálogo de transparencias y tonos
 *   · iconos   → NO va aquí: ya tiene su almacén (`src/lib/dock/iconos/almacen.ts`).
 *
 * Regla: un id que el catálogo no conoce (estilo desinstalado, versión vieja) se pinta como
 * «de siempre»; nunca rompe. Ausente = el diseño predeterminado de StarSeed.
 */

export type OrillaMenu = "zenith" | "horizon" | "logic" | "anchor";
export const ORILLAS_MENU: readonly OrillaMenu[] = ["zenith", "horizon", "logic", "anchor"];

export interface SeleccionEstilos {
  widgets?: {
    /** Estilo para todos los widgets que no tengan uno propio. */
    porDefecto?: string;
    /** Estilo por tipo de widget (`CLOCK_DATE`, `INTERNET_RADAR`…). */
    porTipo?: Record<string, string>;
  };
  menus?: {
    /** Estilo de los cuatro menús. */
    todos?: string;
    /** Estilo propio de una orilla; gana a `todos`. */
    porOrilla?: Partial<Record<OrillaMenu, string>>;
  };
  /** Transparencia y tono de los elementos (ventanas, tarjetas, menús). */
  material?: string;
  /** Preset completo del que se partió (`presets-inicio.ts`); solo informa: cada parte se puede cambiar después. */
  preset?: string;
}

/** Clave dentro de `DashboardWidget.settings` para el estilo de UN widget concreto; gana a todo lo demás. */
export const CLAVE_ESTILO_WIDGET = "estiloId";

const ID_VALIDO = /^[a-z0-9][a-z0-9._:-]{0,79}$/i;

export function esIdEstilo(v: unknown): v is string {
  return typeof v === "string" && ID_VALIDO.test(v);
}

function mapaDeIds(v: unknown, permitidas?: readonly string[]): Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(
    Object.entries(v).filter(([k, id]) => esIdEstilo(k) && (!permitidas || permitidas.includes(k)) && esIdEstilo(id)),
  ) as Record<string, string>;
}

/** Limpia lo que venga de otro aparato, de un archivo o de la IA: solo ids válidos, sin claves extrañas. */
export function normalizarSeleccion(v: unknown): SeleccionEstilos {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const o = v as { widgets?: Record<string, unknown>; menus?: Record<string, unknown>; material?: unknown; preset?: unknown };
  const porTipo = mapaDeIds(o.widgets?.porTipo);
  const porOrilla = mapaDeIds(o.menus?.porOrilla, ORILLAS_MENU);
  const widgets = {
    ...(esIdEstilo(o.widgets?.porDefecto) ? { porDefecto: o.widgets.porDefecto } : {}),
    ...(Object.keys(porTipo).length ? { porTipo } : {}),
  };
  const menus = {
    ...(esIdEstilo(o.menus?.todos) ? { todos: o.menus.todos } : {}),
    ...(Object.keys(porOrilla).length ? { porOrilla } : {}),
  };
  return {
    ...(Object.keys(widgets).length ? { widgets } : {}),
    ...(Object.keys(menus).length ? { menus } : {}),
    ...(esIdEstilo(o.material) ? { material: o.material } : {}),
    ...(esIdEstilo(o.preset) ? { preset: o.preset } : {}),
  };
}

/** Estilo de un widget: el suyo › el de su tipo › el de todos › null (diseño predeterminado). */
export function estiloDeWidget(s: SeleccionEstilos | undefined, tipo: string, ajustes?: Record<string, unknown> | null): string | null {
  const propio = ajustes?.[CLAVE_ESTILO_WIDGET];
  if (esIdEstilo(propio)) return propio;
  return s?.widgets?.porTipo?.[tipo] ?? s?.widgets?.porDefecto ?? null;
}

/** Estilo de un menú: el de su orilla › el de todos › null (diseño predeterminado). */
export function estiloDeMenu(s: SeleccionEstilos | undefined, orilla: OrillaMenu): string | null {
  return s?.menus?.porOrilla?.[orilla] ?? s?.menus?.todos ?? null;
}

/**
 * Parche para `updateConfig({ estilos })` que deja la selección EXACTAMENTE como `nueva`. `updateConfig` fusiona en
 * profundidad: sin apagar a mano las claves de la selección anterior, un widget conservaría el estilo del preset de antes.
 */
export function parcheSeleccion(anterior: SeleccionEstilos | undefined, nueva: SeleccionEstilos): Record<string, unknown> {
  const mapa = (a: Record<string, string> | undefined, b: Record<string, string> | undefined): Record<string, string | undefined> => ({
    ...Object.fromEntries(Object.keys(a ?? {}).map((k) => [k, undefined])),
    ...(b ?? {}),
  });
  return {
    widgets: { porDefecto: nueva.widgets?.porDefecto, porTipo: mapa(anterior?.widgets?.porTipo, nueva.widgets?.porTipo) },
    menus: { todos: nueva.menus?.todos, porOrilla: mapa(anterior?.menus?.porOrilla, nueva.menus?.porOrilla) },
    material: nueva.material,
    preset: nueva.preset,
  };
}

/** Vale como «el de siempre» para un menú cuando los demás llevan otro: ningún catálogo tiene ese id. */
export const ESTILO_DE_SIEMPRE = "serie";

/**
 * El cambio que hay que pasar a `updateConfig` para vestir los cuatro menús o uno solo. `updateConfig` mezcla en
 * profundidad: lo que se quita va como `undefined` explícito.
 */
export function cambioDeMenu(donde: "todos" | OrillaMenu, id: string | null): { estilos: SeleccionEstilos } {
  return {
    estilos: {
      menus: donde === "todos"
        ? { todos: id ?? undefined, porOrilla: undefined }
        : { porOrilla: { [donde]: id ?? ESTILO_DE_SIEMPRE } },
    },
  };
}
