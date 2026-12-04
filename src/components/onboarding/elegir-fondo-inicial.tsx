"use client";

/** PASO «ELIGE TU FONDO» (Ola 1018F · FSH1018J · architecture/fondos-shaders.md §3): el fondo actual
 * va primero y sigue debajo; sets oficiales y catálogo se combinan para perfil y apps, se guardan en
 * «Fondos» (`fondos-biblioteca`), viajan como `ConfigFondo` y «Ahora no» aplaza siete días. */
import { useEffect, useState, useCallback } from "react";
import { Check, Loader2, Smartphone, User, Palette, Upload, Library, Play, Pause } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  aplazarElegirFondo, elegirFondoUnico, incorporarFondo, modoVistaPrevia, opcionElegida, opcionesFondoCompletas,
  TARJETAS_ANADIR_FONDO, type OrigenAnadirFondo,
} from "@/lib/onboarding/fondo-inicial";
import type { AmbitoFondo, ConfigFondo } from "@/lib/appearance/alcance-fondos";
import { guardarSet } from "@/lib/appearance/fondos-biblioteca";
import { useMyLibraryDestinations } from "@/lib/library/entity-library";
import { FORMATO_SET, type SetFondo } from "@/lib/appearance/sets-fondo";
import { EFECTOS_FONDO, planFondo, type EfectoFondoId } from "@/lib/protomolecula/atomos/fondo-shader";
import { SETS_FONDO } from "@/lib/protomolecula/peticion/fondo";
import { MiniaturaFondo } from "@/components/onboarding/miniatura-fondo";
import { PersonalizarFondoDialog } from "@/components/onboarding/personalizar-fondo-dialog";
import type { ModoVistaPrevia } from "@/lib/onboarding/fondo-inicial";

export interface OpcionFondoInicial { id: string; nombre: string; descripcion?: string; set?: SetFondo }

export interface ElegirFondoInicialProps {
  fondoActual?: OpcionFondoInicial; oficiales?: OpcionFondoInicial[]; catalogo?: OpcionFondoInicial[];
  perfilId?: string; apps?: Array<{ id: string; nombre: string }>;
  onGuardar?: (config: ConfigFondo, itemId?: string) => void | Promise<void>;
  onAplazar?: (aplazadoHasta: string) => void | Promise<void>; className?: string;
  /** Abre el selector de Librería o de archivos y devuelve el fondo añadido (null = cancelado). */
  onAnadir?: (origen: OrigenAnadirFondo) => Promise<OpcionFondoInicial | null>;
  /** Abre el editor de fondos/Protomolécula para personalizar un fondo existente. */
  onPersonalizar?: (opcion: OpcionFondoInicial) => Promise<OpcionFondoInicial | null>;
}

const CREADO = "2026-10-18T00:00:00.000Z";
const MAPA: Record<string, EfectoFondoId> = { "diseno-cosmos-violeta": "aurora", "diseno-aurora-suave": "aurora",
  "diseno-vidrio-cuarzo": "cristal", "diseno-semilla-dorada": "gradiente" };
/** Colores propios de cada set oficial: así dos sets sobre el mismo efecto (Cosmos y Aurora suave) NO salen iguales. */
const COLORES_SET: Record<string, Record<string, unknown>> = {
  "diseno-cosmos-violeta": { colorA: "#7c3aed", colorB: "#4338ca", colorC: "#c026d3" },
  "diseno-aurora-suave": { colorA: "#2dd4bf", colorB: "#4ade80", colorC: "#38bdf8" },
  "diseno-vidrio-cuarzo": { tintColor: "#d4f1ff" },
  "diseno-semilla-dorada": { colorA: "#fbbf24", colorB: "#7c2d12" },
};
/** Frases para personas (sin jerga técnica) de cada fondo oficial y cada efecto del catálogo. */
const DESCRIPCION: Record<string, string> = {
  "diseno-cosmos-violeta": "Violetas profundos, como una noche estrellada.",
  "diseno-aurora-suave": "Verdes y azules tranquilos que ondean despacio.",
  "diseno-vidrio-cuarzo": "Cristal helado, claro y translúcido.",
  "diseno-semilla-dorada": "Tonos dorados, cálidos y luminosos.",
  aurora: "Cortinas de luz de colores que ondean despacio.",
  cristal: "Un cristal que parte la luz en destellos.",
  cromo: "Metal líquido y brillante, como un espejo.",
  "metal-cepillado": "Metal pulido con vetas finas.",
  haz: "Un rayo de luz que cruza la pantalla.",
  bokeh: "Luces desenfocadas, suaves y cálidas.",
  turbulencia: "Humo en remolino, en blanco y negro.",
  aberracion: "Colores que se separan como en una lente.",
  gradiente: "Dos colores que se funden con suavidad.",
};
const dePlan = (id: string, nombre: string, efecto: EfectoFondoId, props?: Record<string, unknown>): OpcionFondoInicial => ({
  id, nombre, descripcion: DESCRIPCION[id],
  set: planFondo({ id, nombre, autor: "StarSeed", creado: CREADO, valores: { efecto, capas: 1 }, ...(props ? { props } : {}) }),
});
/** Los cuatro sets oficiales StarSeed y los efectos del catálogo instalado (`shaders` 4.0.4). */
export const FONDOS_OFICIALES = SETS_FONDO.map((s) => dePlan(s.id, s.nombre, MAPA[s.id] ?? "aurora", COLORES_SET[s.id]));
export const CATALOGO_FONDOS = (Object.keys(EFECTOS_FONDO) as EfectoFondoId[]).map((id) => dePlan(id, EFECTOS_FONDO[id].nombre, id));
const DESCRIPCION_ACTUAL = "Se queda el fondo que ya tienes. Puedes cambiarlo cuando quieras.";
const ACTUAL: OpcionFondoInicial = { id: "actual", nombre: "Fondo actual", descripcion: DESCRIPCION_ACTUAL };

export function ElegirFondoInicial({
  fondoActual = ACTUAL, oficiales = FONDOS_OFICIALES, catalogo = CATALOGO_FONDOS,
  perfilId = "perfil", apps = [], onGuardar, onAplazar, onAnadir, onPersonalizar, className,
}: ElegirFondoInicialProps) {
  const [elegido, setElegido] = useState<string>(fondoActual.id);
  const [propios, setPropios] = useState<OpcionFondoInicial[]>([]);
  const [movimientoReducido, setMovimientoReducido] = useState(false);
  const [webgpu, setWebgpu] = useState(false);
  const [rendimientoBajo, setRendimientoBajo] = useState(false);
  const [alcances, setAlcances] = useState<AmbitoFondo[]>(["perfil"]);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pausadoGrande, setPausadoGrande] = useState(false);
  /** La tarjeta con el cursor o el foco encima: es la única que enciende su motor. */
  const [viva, setViva] = useState<string | null>(null);
  const [personalizando, setPersonalizando] = useState<OpcionFondoInicial | null>(null);
  const destino = useMyLibraryDestinations().destinations[0] ?? null;
  const opciones = opcionesFondoCompletas([fondoActual], oficiales, catalogo, propios);
  const actual = opcionElegida(opciones, elegido);
  /** «animada» solo si el aparato puede (WebGPU), no hay «reducir movimiento» y no va justo de batería. */
  const modo = modoVistaPrevia({ webgpu, movimientoReducido, rendimientoBajo, activa: true });
  const puedeAnimar = modo === "animada";
  const modoGrande: ModoVistaPrevia = puedeAnimar && pausadoGrande ? "quieta" : modo;

  useEffect(() => {
    setMovimientoReducido(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    setWebgpu(typeof navigator !== "undefined" && "gpu" in navigator);
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean; level: number }> };
    nav.getBattery?.().then((b) => { setRendimientoBajo(!b.charging && b.level < 0.2); }).catch(() => {});
  }, []);

  const elegir = useCallback((id: string) => {
    setElegido((a) => elegirFondoUnico(a, id));
  }, []);

  const anadir = async (origen: OrigenAnadirFondo): Promise<void> => {
    const nuevo = await onAnadir?.(origen);
    if (!nuevo) return;
    setPropios((p) => incorporarFondo(p, nuevo));
    elegir(nuevo.id);
  };

  const abrirPersonalizar = useCallback((opcion: OpcionFondoInicial) => {
    setPersonalizando(opcion);
  }, []);

  const cerrarPersonalizar = useCallback(() => {
    setPersonalizando(null);
  }, []);

  const guardarPersonalizado = useCallback((opcion: OpcionFondoInicial) => {
    setPropios((p) => incorporarFondo(p, opcion));
    elegir(opcion.id);
    setPersonalizando(null);
    onPersonalizar?.(opcion);
  }, [onPersonalizar, elegir]);

  const alternarAlcance = (a: AmbitoFondo): void => setAlcances((s) => (s.includes(a) ? s.filter((x) => x !== a) : [...s, a]));

  const guardar = async (): Promise<void> => {
    setGuardando(true);
    try {
      const sets = actual?.set ? [actual.set] : [];
      const set: SetFondo | null = sets.length ? {
        formato: FORMATO_SET, version: 1, id: `fondo-inicial-${Date.now()}`, nombre: "Fondo de bienvenida",
        autor: "Yo", licencias: [...new Set(sets.flatMap((s) => s.licencias))], base: null,
        capas: sets.flatMap((s) => s.capas), creado: new Date().toISOString(),
      } : null;
      const config: ConfigFondo = set ? {
        ...(alcances.includes("perfil") ? { perfil: { [perfilId]: set } } : {}),
        ...(alcances.includes("app") ? { apps: Object.fromEntries((apps.length ? apps : [{ id: "app-activa", nombre: "Apps" }]).map((a) => [a.id, set])) } : {}),
      } : {};
      if (set && destino) {
        const r = await guardarSet(destino.ref, set);
        setAviso(r.ok ? "Fondo guardado en la carpeta «Fondos» de tu Biblioteca." : `No se pudo guardar en tu Biblioteca (${r.motivo}); se aplica igualmente.`);
      } else setAviso(set ? "Se aplicará ahora; entra en tu cuenta para guardarlo." : "Se queda el fondo que ya tienes, sin cambios.");
      await onGuardar?.(config);
    } finally { setGuardando(false); }
  };

  const tarjetasGrupo = [
    { titulo: "Tu fondo de ahora", tipo: "actual" as const, opciones: [fondoActual] },
    { titulo: "Fondos de StarSeed", tipo: "oficial" as const, opciones: oficiales },
    { titulo: "Más efectos para probar", tipo: "efecto" as const, opciones: catalogo },
    ...(propios.length ? [{ titulo: "Mis fondos", tipo: "propio" as const, opciones: propios }] : []),
  ];
  const pista = (tipo: "actual" | "oficial" | "efecto" | "propio"): string =>
    tipo === "actual" ? "Sin cambios" : tipo === "oficial" ? "Fondo de StarSeed" : tipo === "efecto" ? "Efecto animado" : "Hecho por ti";
  const foco = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0b1a]";

  return (
    <section aria-label="Elige tu fondo" className={cn("space-y-4", className)}>
      {/* Vista grande: enseña el fondo que tienes marcado */}
      {actual && (
        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-white/15 bg-black/30 sm:aspect-[2/1]" data-vista-grande="">
          <MiniaturaFondo
            set={actual.set}
            className="absolute inset-0"
            modo={modoGrande}
            animar
            webgpu={webgpu}
            movimientoReducido={movimientoReducido}
            rendimientoBajo={rendimientoBajo}
            ariaLabel={`Vista previa grande de ${actual.nombre}`}
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/40 to-transparent px-4 pb-3 pt-10">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fuchsia-200">Así se verá</p>
            <p className="mt-0.5 text-[15px] font-semibold leading-tight text-white">{actual.nombre}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-white/80">
              {actual.descripcion ?? (actual.id === "actual" ? DESCRIPCION_ACTUAL : "Fondo de tu elección.")}
            </p>
          </div>
          {puedeAnimar && (
            <button
              type="button"
              onClick={() => setPausadoGrande((p) => !p)}
              className={cn("absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white/90 transition-colors hover:bg-black/70 hover:text-white", foco)}
              aria-label={pausadoGrande ? "Poner en movimiento la vista previa" : "Dejar quieta la vista previa"}
              aria-pressed={!pausadoGrande}
            >
              {pausadoGrande ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
            </button>
          )}
        </div>
      )}

      <div className="space-y-5" role="group" aria-label="Fondos disponibles">
        {tarjetasGrupo.map((grupo) => (
          <div key={grupo.titulo} className="space-y-2">
            <h3 className="px-0.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-white/65">{grupo.titulo}</h3>
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" aria-label={grupo.titulo}>
              {grupo.opciones.map((o) => {
                const activo = actual?.id === o.id;
                return (
                  <li
                    key={o.id}
                    className="relative"
                    onPointerEnter={() => setViva(o.id)}
                    onPointerLeave={() => setViva((v) => (v === o.id ? null : v))}
                    onFocus={() => setViva(o.id)}
                    onBlur={() => setViva((v) => (v === o.id ? null : v))}
                  >
                    <button
                      type="button"
                      onClick={() => elegir(o.id)}
                      aria-pressed={activo}
                      aria-label={activo ? `${o.nombre}, elegido` : `Elegir ${o.nombre}`}
                      className={cn("group flex min-h-11 w-full flex-col overflow-hidden rounded-xl border-2 text-left transition-all duration-200", foco,
                        activo ? "border-fuchsia-400 bg-fuchsia-500/[0.14] shadow-[0_0_22px_-6px_rgba(217,70,239,0.55)]" : "border-white/10 bg-white/[0.04] hover:border-fuchsia-300/50 hover:bg-white/[0.07]")}
                    >
                      <span className="relative block aspect-[16/10] w-full overflow-hidden">
                        <MiniaturaFondo
                          set={o.set}
                          className="absolute inset-0"
                          modo={modo}
                          animar={viva === o.id}
                          webgpu={webgpu}
                          movimientoReducido={movimientoReducido}
                          rendimientoBajo={rendimientoBajo}
                          ariaLabel={`Vista previa de ${o.nombre}`}
                        />
                        {activo && (
                          <span className="absolute left-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-fuchsia-500 text-white shadow-md" aria-hidden>
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                        )}
                      </span>
                      <span className="block space-y-0.5 px-2.5 pb-2.5 pt-2">
                        <span className="block truncate text-[13px] font-semibold leading-tight text-white">{o.nombre}</span>
                        <span className={cn("block truncate text-[12px] leading-tight", activo ? "font-medium text-fuchsia-200" : "text-white/60")}>
                          {activo ? "Elegido" : pista(grupo.tipo)}
                        </span>
                      </span>
                    </button>
                    {onPersonalizar && o.id !== "actual" && (
                      <button
                        type="button"
                        onClick={() => abrirPersonalizar(o)}
                        className={cn("absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center rounded-full", foco)}
                        aria-label={`Personalizar ${o.nombre}`}
                      >
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white/85 backdrop-blur transition-colors group-hover:bg-black/70 hover:bg-black/75 hover:text-white">
                          <Palette className="h-3.5 w-3.5" aria-hidden />
                        </span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

        {/* Añadir los tuyos: Librería y archivos */}
        <div className="space-y-2">
          <h3 className="px-0.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-white/65">Añadir el tuyo</h3>
          <ul className="grid gap-2.5 sm:grid-cols-2" aria-label="Añadir más fondos">
            {TARJETAS_ANADIR_FONDO.map((t) => (
              <li key={t.origen}>
                <button
                  type="button"
                  onClick={() => void anadir(t.origen)}
                  className={cn("flex min-h-[60px] w-full items-center gap-3 rounded-xl border-2 border-dashed border-white/20 px-3 py-2.5 text-left transition-colors hover:border-fuchsia-300/60 hover:bg-white/[0.05]", foco)}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-gradient-to-br from-fuchsia-500/25 to-cyan-400/20">
                    {t.origen === "libreria" ? <Library className="h-4 w-4 text-white/80" aria-hidden /> : <Upload className="h-4 w-4 text-white/80" aria-hidden />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold leading-tight text-white">{t.titulo}</span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-white/60">{t.ayuda}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Dónde se aplica">
        <span className="text-[12px] font-medium text-white/65">Se aplica a</span>
        {(["perfil", "app"] as const).map((a) => (
          <button key={a} type="button" onClick={() => alternarAlcance(a)} aria-pressed={alcances.includes(a)}
            className={cn("inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-[13px] transition-colors", foco,
              alcances.includes(a) ? "border-cyan-300/70 bg-cyan-500/20 text-cyan-50" : "border-white/20 text-white/70 hover:text-white")}>
            {alcances.includes(a) ? <Check className="h-3.5 w-3.5" aria-hidden /> : a === "perfil" ? <User className="h-3.5 w-3.5" aria-hidden /> : <Smartphone className="h-3.5 w-3.5" aria-hidden />}
            {a === "perfil" ? "Mi perfil" : apps.length > 1 ? `${apps.length} apps` : "Mis apps"}
          </button>
        ))}
      </div>

      {aviso && <p role="status" className="text-center text-[12px] leading-snug text-white/70">{aviso}</p>}

      <div className="flex flex-col-reverse items-stretch justify-center gap-2 sm:flex-row sm:items-center">
        <button type="button" onClick={() => void onAplazar?.(aplazarElegirFondo(new Date()))}
          className={cn("min-h-11 cursor-pointer rounded-full border border-white/20 px-5 text-[13px] text-white/75 transition-colors hover:border-white/40 hover:text-white", foco)}>
          Ahora no · te lo recuerdo en 7 días
        </button>
        <button type="button" onClick={() => void guardar()} disabled={guardando}
          className={cn("inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-fuchsia-300/60 bg-fuchsia-500/25 px-5 text-[13px] font-semibold text-fuchsia-50 transition-colors hover:bg-fuchsia-500/35 disabled:cursor-not-allowed disabled:opacity-50", foco)}>
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
          Guardar y seguir
        </button>
      </div>

      {personalizando && (
        <PersonalizarFondoDialog
          opcion={personalizando}
          open={true}
          onClose={cerrarPersonalizar}
          onGuardar={guardarPersonalizado}
        />
      )}
    </section>
  );
}

export default ElegirFondoInicial;
