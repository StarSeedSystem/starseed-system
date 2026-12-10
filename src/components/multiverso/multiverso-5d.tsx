'use client';

/**
 * Multiverso 5D (MV1125S, parte 1): todo StarSeed como universo vivo con perspectiva relativa.
 * Fuentes: el bus de Ramas 4D (solo lee lo que ya existe; no crea registros). Cadena:
 * bus → poda por permisos → perspectiva → tiempo → facetas → disposición (worker) → escena 3D.
 */

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Loader2, SlidersHorizontal } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { neuronDeviceIdActual } from '@/lib/network/identidad-dispositivo';
import { cn } from '@/lib/utils';
import { crearBusRamas4D } from '@/lib/ramas4d/bus';
import { crearGrafo, type Grafo4D, type Nodo } from '@/lib/ramas4d/modelo';
import { crearTaxonomia, filtrarPorFacetas, type SeleccionFacetas, type Taxonomia } from '@/lib/ramas4d/facetas';
import { useDisposicion } from '@/lib/ramas4d/use-disposicion';
import {
  PLANTILLAS_ESPECIALIZADAS,
  fuentesDelMultiverso,
  nodoDePlantilla,
  obtenerPlantillaEspecializada,
  type PlantillaEspecializadaId,
} from '@/lib/ramas4d/plantillas/todas';
import { ControlesFacetas } from '@/components/ramas4d/controles/facetas';
import {
  SelectorPerspectiva,
  enfocarPerspectiva,
  observadorDe,
  perspectivasConCentro,
  type ContextoPerspectiva,
  type Perspectiva,
} from './perspectiva';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando el universo…
    </div>
  ),
});

const Cerebros4D = dynamic(() => import('@/components/ramas4d/plantillas/cerebros-4d'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Tejiendo los recuerdos vivos…
    </div>
  ),
});

const Educacion4D = dynamic(() => import('@/components/ramas4d/plantillas/educacion-4d'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando rutas de aprendizaje…
    </div>
  ),
});

const RecorridoAstraura = dynamic(() => import('./recorrido-astraura'), { ssr: false });

/** Todas las plantillas: las de la parte 1 y las especializadas del registro común. */
export type PlantillaMultiverso = 'universo' | 'educacion' | 'cerebros' | PlantillaEspecializadaId;

export const PLANTILLAS_MULTIVERSO: readonly { id: PlantillaMultiverso; rotulo: string }[] = [
  { id: 'universo', rotulo: 'Todo el universo' },
  { id: 'educacion', rotulo: 'Educación' },
  { id: 'cerebros', rotulo: 'Cerebros' },
  ...PLANTILLAS_ESPECIALIZADAS.map(({ id, titulo }) => ({ id, rotulo: titulo })),
];

export const DIMENSIONES_5D: readonly { clave: string; nombre: string; texto: string }[] = [
  { clave: 'XYZ', nombre: 'Espacio', texto: 'La distancia es afinidad: lo vinculado queda cerca.' },
  { clave: 'T', nombre: 'Tiempo', texto: 'Todo se mueve con la actividad real; puedes volver atrás.' },
  { clave: 'C', nombre: 'Capa y perspectiva', texto: 'Planos que enciendes y apagas, vistos desde quien mira.' },
];

/** Plantilla Educación del grafo común: lo educativo (capa o tipo de lección, ruta, tema). */
export function esDeEducacion(nodo: Nodo): boolean {
  return (
    nodo.tipo === 'leccion' ||
    nodo.capas.some((c) => c.includes('educ')) ||
    nodo.etiquetas.some((e) => e.toLowerCase().startsWith('educ'))
  );
}

/** Subgrafo con los nodos que cumplen el criterio y las aristas/ramas entre ellos. */
export function subgrafoDe(grafo: Grafo4D, criterio: (nodo: Nodo) => boolean): Grafo4D {
  const nodos = new Map<string, Nodo>();
  for (const [id, nodo] of grafo.nodos) if (criterio(nodo)) nodos.set(id, nodo);
  const ramas = new Map<string, string[]>();
  for (const [padre, hijos] of grafo.ramas) {
    const vivos = hijos.filter((h) => nodos.has(h));
    if (nodos.has(padre) && vivos.length > 0) ramas.set(padre, vivos);
  }
  return { nodos, aristas: grafo.aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a)), ramas };
}

/** Rango de tiempo del grafo [mínimo de creación, máximo de actividad]; null si está vacío. */
export function rangoDeTiempo(grafo: Grafo4D): { t0: number; t1: number } | null {
  let t0 = Infinity;
  let t1 = -Infinity;
  for (const nodo of grafo.nodos.values()) {
    t0 = Math.min(t0, nodo.t_creado);
    t1 = Math.max(t1, nodo.t_actividad, nodo.t_creado);
  }
  return Number.isFinite(t0) ? { t0, t1 } : null;
}

/** Lo que ya existía en `instante`. `null` = en vivo (todo). */
export function grafoHasta(grafo: Grafo4D, instante: number | null): Grafo4D {
  return instante === null ? grafo : subgrafoDe(grafo, (n) => n.t_creado <= instante);
}

/** Capas presentes en el grafo, con su recuento, de mayor a menor. */
export function capasPresentes(grafo: Grafo4D): { capa: string; cuenta: number }[] {
  const cuentas = new Map<string, number>();
  for (const nodo of grafo.nodos.values()) for (const c of nodo.capas) cuentas.set(c, (cuentas.get(c) ?? 0) + 1);
  return [...cuentas].map(([capa, cuenta]) => ({ capa, cuenta })).sort((a, b) => b.cuenta - a.cuenta || a.capa.localeCompare(b.capa));
}

/** La estrella de quien mira: su neurona, o su cerebro, o el primer nodo propio. */
export function estrellaDe(grafo: Grafo4D, uid: string): string | null {
  const propios = [...grafo.nodos.values()].filter((n) => n.dueno === uid);
  const estrella = propios.find((n) => n.tipo === 'neurona') ?? propios.find((n) => n.tipo === 'cerebro') ?? propios[0];
  return estrella?.id ?? null;
}

export function aristasParaDisposicion(grafo: Grafo4D): { de: number; a: number; intensidad: number }[] {
  const indice = new Map([...grafo.nodos.keys()].map((id, i) => [id, i]));
  const salida: { de: number; a: number; intensidad: number }[] = [];
  for (const arista of grafo.aristas) {
    const de = indice.get(arista.de);
    const a = indice.get(arista.a);
    if (de !== undefined && a !== undefined) salida.push({ de, a, intensidad: arista.intensidad });
  }
  return salida;
}

export interface Multiverso5DProps {
  /** Datos simulados (pruebas y vistas previas): salta el bus y la sesión. */
  grafoSimulado?: Grafo4D;
  contextoSimulado?: ContextoPerspectiva;
}

/** Lee el bus de Ramas 4D con los permisos de quien mira. Nunca abre ningún permiso. */
function useUniverso(ctx: ContextoPerspectiva | null, simulado?: Grafo4D): Grafo4D {
  const [grafo, setGrafo] = useState<Grafo4D>(() => simulado ?? crearGrafo());
  useEffect(() => {
    if (simulado) {
      setGrafo(simulado);
      return;
    }
    if (!ctx) return;
    let vivo = true;
    let limpiar: (() => void) | null = null;
    // Todas las fuentes que ya existen en el OS; cada una poda por permisos en el bus.
    void fuentesDelMultiverso()
      .then((fuentes) => {
        if (!vivo) return;
        const bus = crearBusRamas4D({ observador: observadorDe(ctx), fuentes });
        const baja = bus.onGrafo((g) => setGrafo({ ...g }));
        bus.iniciar();
        limpiar = () => {
          baja();
          bus.destruir();
        };
      })
      .catch(() => {
        // Una fuente que no carga no deja la pantalla en «0 cuerpos» sin explicación: se sigue con el grafo vacío.
        if (vivo) setGrafo(crearGrafo());
      });
    return () => {
      vivo = false;
      limpiar?.();
    };
  }, [ctx, simulado]); // eslint-disable-line react-hooks/exhaustive-deps
  return grafo;
}

export function useContexto(simulado?: ContextoPerspectiva): ContextoPerspectiva | null {
  const [ctx, setCtx] = useState<ContextoPerspectiva | null>(simulado ?? null);
  useEffect(() => {
    if (simulado) return;
    let vivo = true;
    const cliente = createClient();
    const aplicar = (uid: string | null) => {
      if (vivo) setCtx({ uid: uid ?? "", neuronaId: neuronDeviceIdActual() });
    };
    // La sesión LOCAL primero (lectura instantánea): la perspectiva «Yo» no depende de una petición a
    // `/auth/v1/user`, que puede tardar o fallar y dejaba el universo en «0 cuerpos».
    void cliente.auth
      .getSession()
      .then(({ data }) => aplicar(data.session?.user?.id ?? null))
      .catch(() => aplicar(null));
    // Y se sigue en vivo: al restaurarse la sesión o al entrar/salir, el centro cambia sin recargar.
    const { data } = cliente.auth.onAuthStateChange((_evento, sesion) => aplicar(sesion?.user?.id ?? null));
    return () => {
      vivo = false;
      data.subscription.unsubscribe();
    };
  }, [simulado]);
  return ctx;
}

export default function Multiverso5D({ grafoSimulado, contextoSimulado }: Multiverso5DProps) {
  const router = useRouter();
  const ctx = useContexto(contextoSimulado);
  const universo = useUniverso(ctx, grafoSimulado);
  const { posiciones, calcular } = useDisposicion();
  const [plantilla, setPlantilla] = useState<PlantillaMultiverso>('universo');
  const [perspectiva, setPerspectiva] = useState<Perspectiva>('yo');
  const [capas, setCapas] = useState<string[]>([]);
  const [seleccion, setSeleccion] = useState<SeleccionFacetas>({});
  const [taxonomia, setTaxonomia] = useState<Taxonomia>(() => crearTaxonomia(contextoSimulado?.uid ?? 'yo'));
  const [paso, setPaso] = useState(100);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [controles, setControles] = useState(false);
  const [entrando, setEntrando] = useState(true);
  const [tocado, setTocado] = useState(false);

  const uid = ctx?.uid ?? '';
  const contexto = useMemo<ContextoPerspectiva>(() => ctx ?? { uid: '' }, [ctx]);
  const enfocado = useMemo(() => enfocarPerspectiva(universo, perspectiva, contexto), [universo, perspectiva, contexto]);
  const dePlantilla = useMemo(() => {
    if (plantilla === 'educacion') return subgrafoDe(enfocado, esDeEducacion);
    const especializada = obtenerPlantillaEspecializada(plantilla);
    return especializada ? subgrafoDe(enfocado, (n) => nodoDePlantilla(n, especializada)) : enfocado;
  }, [enfocado, plantilla]);
  const rango = useMemo(() => rangoDeTiempo(dePlantilla), [dePlantilla]);
  const instante = rango && paso < 100 ? rango.t0 + ((rango.t1 - rango.t0) * paso) / 100 : null;
  const visible = useMemo(
    () => filtrarPorFacetas(grafoHasta(dePlantilla, instante), seleccion),
    [dePlantilla, instante, seleccion]
  );
  const capasDisponibles = useMemo(() => capasPresentes(visible), [visible]);
  const ids = useMemo(() => [...visible.nodos.keys()], [visible]);

  useEffect(() => {
    const t = setTimeout(() => setEntrando(false), 1600);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (uid) setTaxonomia(crearTaxonomia(uid));
  }, [uid]);
  useEffect(() => {
    void calcular({ modo: 'fuerza', n: visible.nodos.size, aristas: aristasParaDisposicion(visible) });
  }, [visible, calcular]);
  useEffect(() => {
    if (tocado || !uid) return;
    const estrella = estrellaDe(universo, uid);
    if (estrella) setSeleccionado(estrella);
  }, [universo, uid, tocado]);

  const elegir = useCallback((id: string | null) => {
    setTocado(true);
    setSeleccionado(id);
  }, []);
  const alternarCapa = useCallback(
    (capa: string) => setCapas((actual) => (actual.includes(capa) ? actual.filter((c) => c !== capa) : [...actual, capa])),
    []
  );
  const nodo = seleccionado ? visible.nodos.get(seleccionado) ?? null : null;
  const textoTiempo = instante === null ? 'En vivo' : new Date(instante).toLocaleDateString('es');

  const panelControles = (
    <div className="flex flex-col gap-3">
      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground">Plantilla</p>
        <div role="radiogroup" aria-label="Plantilla" className="flex flex-wrap gap-1.5">
          {PLANTILLAS_MULTIVERSO.map(({ id, rotulo }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={plantilla === id}
              onClick={() => setPlantilla(id)}
              className={cn(
                'min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors duration-200',
                plantilla === id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-accent'
              )}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </div>
      {plantilla !== 'cerebros' && (
        <>
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Perspectiva</p>
            <SelectorPerspectiva valor={perspectiva} onCambiar={setPerspectiva} disponibles={perspectivasConCentro(contexto)} />
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Capas ({capas.length === 0 ? 'todas' : capas.length})</p>
            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="Capas">
              {capasDisponibles.length === 0 && <span className="text-xs text-muted-foreground">Sin capas todavía</span>}
              {capasDisponibles.map(({ capa, cuenta }) => (
                <button
                  key={capa}
                  type="button"
                  aria-pressed={capas.includes(capa)}
                  onClick={() => alternarCapa(capa)}
                  className={cn(
                    'min-h-8 cursor-pointer rounded-full border px-2.5 py-0.5 text-xs transition-colors duration-200',
                    capas.includes(capa) ? 'border-primary bg-primary/15 text-foreground' : 'border-border text-muted-foreground hover:bg-accent'
                  )}
                >
                  {capa} · {cuenta}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="multiverso-tiempo" className="mb-1 flex justify-between text-xs font-medium text-muted-foreground">
              <span>Tiempo</span>
              <span aria-live="polite">{textoTiempo}</span>
            </label>
            <input
              id="multiverso-tiempo"
              type="range"
              min={0}
              max={100}
              value={paso}
              disabled={!rango}
              onChange={(e) => setPaso(Number(e.target.value))}
              className="w-full cursor-pointer accent-[hsl(var(--primary))]"
            />
            <button
              type="button"
              onClick={() => setPaso(100)}
              className="mt-1 cursor-pointer text-xs text-primary underline-offset-2 hover:underline"
            >
              Volver al presente
            </button>
          </div>
        </>
      )}
    </div>
  );

  return (
    <section className="relative flex min-h-[78vh] flex-1 flex-col gap-3" aria-labelledby="multiverso-titulo">
      <header className="shrink-0">
        <h1 id="multiverso-titulo" className="text-2xl font-bold text-foreground">Multiverso 5D</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Todo StarSeed como un universo vivo: cada neurona es una estrella, cada cerebro una galaxia. Lo ves desde donde
          estás tú y solo con lo que ya puedes ver.
        </p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-3" aria-label="Las cinco dimensiones">
          {DIMENSIONES_5D.map(({ clave, nombre, texto }) => (
            <li key={clave} className="rounded-lg border border-border bg-card/60 px-3 py-2">
              <span className="text-xs font-semibold text-primary">{clave}</span>{' '}
              <span className="text-sm font-medium text-foreground">{nombre}</span>
              <p className="text-xs text-muted-foreground">{texto}</p>
            </li>
          ))}
        </ul>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        <aside className="shrink-0 lg:w-72">
          <button
            type="button"
            aria-expanded={controles}
            aria-controls="multiverso-controles"
            onClick={() => setControles((v) => !v)}
            className="flex min-h-10 w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-card px-3 text-sm text-foreground transition-colors hover:bg-accent lg:hidden"
          >
            <span className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" /> Controles</span>
            <span className="text-xs text-muted-foreground">{controles ? 'Ocultar' : 'Mostrar'}</span>
          </button>
          <div id="multiverso-controles" className={cn('mt-2 space-y-3 lg:mt-0 lg:block', !controles && 'hidden')}>
            {panelControles}
            {plantilla !== 'cerebros' && (
              <ControlesFacetas grafo={dePlantilla} seleccion={seleccion} onCambiar={setSeleccion} taxonomia={taxonomia} onTaxonomia={setTaxonomia} />
            )}
          </div>
        </aside>

        <div className="relative flex min-h-[26rem] min-w-0 flex-1 flex-col gap-2">
          {plantilla === 'cerebros' ? (
            <Cerebros4D brainId={null} />
          ) : plantilla === 'educacion' ? (
            <Educacion4D />
          ) : (
            <>
              <div className="relative min-h-[24rem] flex-1 overflow-hidden rounded-xl border border-border bg-background/40">
                <EscenaRamas grafo={visible} posiciones={posiciones} seleccionado={seleccionado} onSeleccionar={elegir} capasVisibles={capas} />
                {entrando && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/60 motion-reduce:hidden" aria-hidden="true">
                    <span className="h-3 w-3 animate-ping rounded-full bg-primary" />
                  </div>
                )}
                {ids.length === 0 && (
                  <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground" role="status">
                    Aún no hay nada que mostrar con esta perspectiva y estos filtros.
                  </p>
                )}
              </div>
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {visible.nodos.size} cuerpos · {visible.aristas.length} vínculos
              </p>
              <RecorridoAstraura grafo={visible} onSeleccionar={elegir} />
              {nodo && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2" aria-label="Detalle">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{nodo.titulo}</p>
                    <p className="text-xs text-muted-foreground">{nodo.tipo} · {nodo.formato} · {nodo.alcance}</p>
                  </div>
                  {nodo.ref.startsWith('/') && (
                    <button
                      type="button"
                      onClick={() => router.push(nodo.ref)}
                      className="flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-border px-3 text-sm text-foreground transition-colors hover:bg-accent"
                    >
                      Abrir en su app <ArrowUpRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
              <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto" role="list" aria-label="Cuerpos visibles">
                {ids.slice(0, 40).map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="listitem"
                    onClick={() => elegir(id)}
                    className={cn(
                      'min-h-8 cursor-pointer rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent',
                      id === seleccionado && 'bg-accent text-foreground'
                    )}
                  >
                    {visible.nodos.get(id)?.titulo}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
