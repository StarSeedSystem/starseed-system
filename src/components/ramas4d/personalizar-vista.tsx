'use client';

/**
 * Panel «Personalizar vista» de Ramas 4D (MV1125Jc · parte 2).
 * Guarda por persona y por grupo la plantilla, las capas, la perspectiva, las
 * formas e iconos por tipo, los colores (tokens o propios), la física, el fondo,
 * el sonido espacial y las etiquetas. Compartir guarda SOLO la configuración.
 * Todo con tokens del tema: ningún color suelto en la interfaz.
 */

import { useEffect, useState } from 'react';
import {
  Check, Copy, Download, Layers, Palette, Plus, RotateCcw, Save, Share2,
  SlidersHorizontal, Sparkles, Tag, Volume2, X,
} from 'lucide-react';
import {
  ESTILOS_ETIQUETA, FONDOS, PERMISOS_COMPARTIR, PERSPECTIVAS, PLANTILLAS, TIPOS_BASE,
  VISTA_DEFECTO, compartirVista, guardarVista, leerAlmacen, normalizarConfig,
  variacionDesdeVista,
  type AlmacenVistas, type AmbitoVista, type PermisoCompartir, type VistaConfig,
} from '@/lib/ramas4d/vistas';

const ROTULOS_PLANTILLA: Record<string, string> = {
  educacion: 'Educación', cerebros: 'Cerebros', politica: 'Política', cultura: 'Cultura',
  ia: 'IA', creacion: 'Creación', metagenesis: 'MetaGenesis',
};
const ROTULOS_PERSPECTIVA: Record<string, string> = {
  yo: 'Yo', grupo: 'Mi grupo', comunidad: 'Mi comunidad', neurona: 'Una neurona',
};
const ROTULOS_FONDO: Record<string, string> = {
  noche: 'Noche profunda', aurora: 'Aurora', cristal: 'Cristal', vacio: 'Vacío cósmico',
};
const ROTULOS_ESTILO: Record<string, string> = {
  natural: 'Natural', compacta: 'Compacta', destacada: 'Destacada',
};
const ROTULOS_TIPO: Record<string, string> = {
  neurona: 'Neurona', cerebro: 'Cerebro', archivo: 'Archivo', memoria: 'Memoria',
  agente: 'Agente', proceso: 'Proceso',
};
const ROTULOS_PERMISO: Record<string, string> = {
  contactos: 'Contactos', grupo: 'Grupo', publico: 'Público',
};
const FORMAS = ['auto', 'esfera', 'cubo', 'tetraedro', 'octaedro', 'dodecaedro', 'icosaedro', 'toro', 'cono', 'cilindro', 'rombo', 'prisma'] as const;
const ICONOS = ['auto', 'estrella', 'cerebro', 'archivo', 'recuerdo', 'bot', 'proceso', 'ojo', 'semilla', 'flor', 'espiral', 'nodo'] as const;
const TOKENS = ['primary', 'secondary', 'accent', 'background', 'foreground', 'muted', 'card'] as const;
const CAPAS_SUGERIDAS = ['privado', 'contactos', 'grupo', 'comunidad', 'publico', 'educativo', 'politico', 'cultural', 'social', 'ia', 'creacion', 'metagenesis', 'conciencia', 'capacidades', 'senales', 'universosParalelos'] as const;
const CLAVES_COLOR: readonly { clave: string; rotulo: string }[] = [
  { clave: 'acento', rotulo: 'Acento' },
  { clave: 'fondo', rotulo: 'Fondo' },
  { clave: 'arista', rotulo: 'Aristas' },
];

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Un color propio solo puede ser #rgb o #rrggbb; nunca CSS arbitrario. */
export function esHexValido(valor: string): boolean {
  return HEX_RE.test(valor.trim());
}

export function claveDeVista(ambito: AmbitoVista, idAmbito: string): string {
  return `${ambito}:${idAmbito}`;
}

/** Configuración guardada de una persona o grupo; si no existe, la de fábrica. */
export function configuracionDeVista(almacen: AlmacenVistas, ambito: AmbitoVista, idAmbito: string): VistaConfig {
  const guardada = almacen.vistas[claveDeVista(ambito, idAmbito)]?.config;
  return normalizarConfig(guardada ?? VISTA_DEFECTO);
}

export function alternarCapa(config: VistaConfig, capa: string): VistaConfig {
  const limpia = capa.trim();
  if (!limpia) return config;
  const capas = config.capas.includes(limpia)
    ? config.capas.filter((valor) => valor !== limpia)
    : [...config.capas, limpia];
  return { ...config, capas };
}

export function conForma(config: VistaConfig, tipo: string, forma: string): VistaConfig {
  const formasPorTipo = { ...config.formasPorTipo };
  if (forma && forma !== 'auto') formasPorTipo[tipo] = forma;
  else delete formasPorTipo[tipo];
  return { ...config, formasPorTipo };
}

export function conIcono(config: VistaConfig, tipo: string, icono: string): VistaConfig {
  const iconosPorTipo = { ...config.iconosPorTipo };
  if (icono && icono !== 'auto') iconosPorTipo[tipo] = icono;
  else delete iconosPorTipo[tipo];
  return { ...config, iconosPorTipo };
}

export function conColorToken(config: VistaConfig, claveColor: string, token: string): VistaConfig {
  const tokens = { ...config.colores.tokens };
  if (token) tokens[claveColor] = token;
  else delete tokens[claveColor];
  return { ...config, colores: { ...config.colores, tokens } };
}

export function conColorPersonalizado(config: VistaConfig, claveColor: string, hex: string): VistaConfig {
  if (!esHexValido(hex)) return config;
  return {
    ...config,
    colores: {
      ...config.colores,
      personalizados: { ...config.colores.personalizados, [claveColor]: hex.trim().toLowerCase() },
    },
  };
}

export function quitarColorPersonalizado(config: VistaConfig, claveColor: string): VistaConfig {
  const personalizados = { ...config.colores.personalizados };
  delete personalizados[claveColor];
  return { ...config, colores: { ...config.colores, personalizados } };
}

export interface PersonalizarVistaProps {
  inicial?: VistaConfig;
  ambitoInicial?: AmbitoVista;
  idAmbitoInicial?: string;
  autor?: string;
  onGuardado?: (clave: string) => void;
}

const CLASE_CAMPO = 'w-full rounded-xl border border-border bg-background px-2.5 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function CampoColor({ rotulo, claveColor, config, onCambio }: {
  rotulo: string;
  claveColor: string;
  config: VistaConfig;
  onCambio: (siguiente: VistaConfig) => void;
}) {
  const token = config.colores.tokens[claveColor] ?? '';
  const propio = config.colores.personalizados[claveColor] ?? '';
  const [texto, setTexto] = useState(propio);
  useEffect(() => { setTexto(propio); }, [propio]);
  const muestra = propio || (token ? `hsl(var(--${token}))` : 'transparent');
  const cambiarTexto = (valor: string) => {
    setTexto(valor);
    onCambio(conColorPersonalizado(config, claveColor, valor));
  };
  return (
    <div className="rounded-xl border border-border bg-background/60 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{rotulo}</span>
        <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border border-border" style={{ background: muestra }} />
          <span className="break-all">{propio || (token ? `token ${token}` : 'sin color')}</span>
        </span>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Token del tema
          <select value={token} onChange={(evento) => onCambio(conColorToken(config, claveColor, evento.target.value))} className={CLASE_CAMPO}>
            <option value="">Sin token</option>
            {TOKENS.map((nombre) => <option key={nombre} value={nombre}>{nombre}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Color propio (#rrggbb)
          <input
            type="text"
            value={texto}
            onChange={(evento) => cambiarTexto(evento.target.value)}
            placeholder="#10b981"
            spellCheck={false}
            className={CLASE_CAMPO}
          />
        </label>
      </div>
      {propio && (
        <button type="button" onClick={() => onCambio(quitarColorPersonalizado(config, claveColor))} className="mt-2 inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-border px-2 text-xs text-muted-foreground transition-colors hover:bg-muted">
          <X size={12} aria-hidden="true" /> Quitar color propio
        </button>
      )}
    </div>
  );
}

function FilaRango({ rotulo, valor, min, max, paso, sufijo, onCambio }: {
  rotulo: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  sufijo?: string;
  onCambio: (valor: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-foreground">{rotulo}</span>
        <span className="tabular-nums">{valor}{sufijo ?? ''}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={paso}
        value={valor}
        onChange={(evento) => onCambio(Number(evento.target.value))}
        className="w-full cursor-pointer accent-primary"
      />
    </label>
  );
}

export default function PersonalizarVista({ inicial, ambitoInicial = 'persona', idAmbitoInicial = 'yo', autor = 'yo', onGuardado }: PersonalizarVistaProps) {
  const [config, setConfig] = useState<VistaConfig>(() => normalizarConfig(inicial ?? VISTA_DEFECTO));
  const [ambito, setAmbito] = useState<AmbitoVista>(ambitoInicial);
  const [idAmbito, setIdAmbito] = useState(idAmbitoInicial);
  const [capaNueva, setCapaNueva] = useState('');
  const [permiso, setPermiso] = useState<PermisoCompartir>('contactos');
  const [tituloVariacion, setTituloVariacion] = useState('Mi vista 4D');
  const [salida, setSalida] = useState('');
  const [aviso, setAviso] = useState('');
  const [copiado, setCopiado] = useState(false);
  const idEfectivo = idAmbito.trim() || (ambito === 'persona' ? 'yo' : '');
  const clave = claveDeVista(ambito, idEfectivo || 'sin-id');

  const actualizar = (siguiente: VistaConfig) => { setConfig(siguiente); setAviso(''); setCopiado(false); };
  const cargar = () => {
    if (!idEfectivo) { setAviso('Escribe el id del grupo para cargar su vista.'); return; }
    setConfig(configuracionDeVista(leerAlmacen(), ambito, idEfectivo));
    setSalida('');
    setAviso('Vista guardada cargada.');
  };
  const guardar = () => {
    if (!idEfectivo) { setAviso('Escribe el id del grupo para guardar su vista.'); return; }
    guardarVista({ ambito, idAmbito: idEfectivo, config: normalizarConfig(config) });
    onGuardado?.(claveDeVista(ambito, idEfectivo));
    setAviso(`Vista guardada para ${ambito === 'persona' ? 'la persona' : 'el grupo'} ${idEfectivo}.`);
  };
  const compartir = () => {
    const paquete = compartirVista(config, permiso);
    if (!paquete) { setAviso('Ese permiso no es válido.'); return; }
    setSalida(JSON.stringify(paquete, null, 2));
    setAviso(`Compartible con ${ROTULOS_PERMISO[permiso].toLowerCase()}: viaja solo la configuración, nunca datos del grafo.`);
  };
  const exportar = () => {
    const variacion = variacionDesdeVista(config, tituloVariacion.trim() || 'Mi vista 4D', autor);
    setSalida(JSON.stringify(variacion, null, 2));
    setAviso('Variación pública preparada. Publícala desde la Librería cuando quieras.');
  };
  const copiar = async () => {
    if (!salida) return;
    try {
      await navigator.clipboard.writeText(salida);
      setCopiado(true);
      setAviso('Copiado al portapapeles.');
    } catch {
      setAviso('No se pudo copiar; selecciona el texto y cópialo a mano.');
    }
  };
  const restablecer = () => { setConfig(normalizarConfig(VISTA_DEFECTO)); setSalida(''); setAviso('Valores de fábrica restablecidos (sin guardar).'); };
  const anadirCapa = () => { if (!capaNueva.trim()) return; actualizar(alternarCapa(config, capaNueva)); setCapaNueva(''); };

  return (
    <section aria-label="Personalizar vista 4D" className="flex min-h-0 flex-col gap-3 rounded-2xl border border-border bg-card/80 p-3 text-card-foreground">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Personalizar vista 4D</h2>
          <p className="break-words text-xs text-muted-foreground">Se guarda por persona y por grupo. Clave: <span className="break-all font-mono text-foreground">{clave}</span></p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-1 text-xs text-muted-foreground">
          <Layers size={12} aria-hidden="true" /> {config.capas.length} capas
        </span>
      </header>
      <div className="grid gap-3 md:grid-cols-2">
        <fieldset className="rounded-xl border border-border p-2.5">
          <legend className="px-1 text-xs font-medium text-foreground">Ámbito y guardado</legend>
          <div className="grid gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              ¿De quién es la vista?
              <select value={ambito} onChange={(evento) => setAmbito(evento.target.value === 'grupo' ? 'grupo' : 'persona')} className={CLASE_CAMPO}>
                <option value="persona">Persona</option>
                <option value="grupo">Grupo</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {ambito === 'persona' ? 'Identidad de la persona' : 'Identidad del grupo'}
              <input type="text" value={idAmbito} onChange={(evento) => setIdAmbito(evento.target.value)} placeholder={ambito === 'persona' ? 'yo' : 'grupo'} className={CLASE_CAMPO} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={guardar} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">
                <Save size={15} aria-hidden="true" /> Guardar vista
              </button>
              <button type="button" onClick={cargar} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-sm text-foreground transition-colors hover:bg-muted">
                <RotateCcw size={15} aria-hidden="true" /> Cargar guardada
              </button>
              <button type="button" onClick={restablecer} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-sm text-muted-foreground transition-colors hover:bg-muted">
                <RotateCcw size={15} aria-hidden="true" /> Fábrica
              </button>
            </div>
          </div>
        </fieldset>
        <fieldset className="rounded-xl border border-border p-2.5">
          <legend className="px-1 text-xs font-medium text-foreground">Plantilla y perspectiva</legend>
          <div className="grid gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Plantilla
              <select value={config.plantilla} onChange={(evento) => actualizar({ ...config, plantilla: evento.target.value })} className={CLASE_CAMPO}>
                {PLANTILLAS.map((valor) => <option key={valor} value={valor}>{ROTULOS_PLANTILLA[valor] ?? valor}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Perspectiva
              <select value={config.perspectiva} onChange={(evento) => actualizar({ ...config, perspectiva: evento.target.value })} className={CLASE_CAMPO}>
                {PERSPECTIVAS.map((valor) => <option key={valor} value={valor}>{ROTULOS_PERSPECTIVA[valor] ?? valor}</option>)}
              </select>
            </label>
          </div>
        </fieldset>
      </div>
      <fieldset className="rounded-xl border border-border p-2.5">
        <legend className="px-1 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-1"><Layers size={13} aria-hidden="true" /> Capas visibles</span>
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {config.capas.length === 0 && <p className="text-xs text-muted-foreground">Sin capas: se ve todo lo que ya puedes ver.</p>}
          {config.capas.map((capa) => (
            <span key={capa} className="inline-flex min-w-0 items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-1 text-xs text-foreground">
              <span className="break-all">{capa}</span>
              <button type="button" aria-label={`Quitar capa ${capa}`} onClick={() => actualizar(alternarCapa(config, capa))} className="cursor-pointer rounded-full p-0.5 text-muted-foreground transition-colors hover:text-foreground">
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            type="text"
            value={capaNueva}
            onChange={(evento) => setCapaNueva(evento.target.value)}
            onKeyDown={(evento) => { if (evento.key === 'Enter') { evento.preventDefault(); anadirCapa(); } }}
            placeholder="privado, educativo, señales…"
            aria-label="Nueva capa"
            className={`${CLASE_CAMPO} min-w-0 flex-1`}
          />
          <button type="button" onClick={anadirCapa} className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-border px-3 text-sm text-foreground transition-colors hover:bg-muted">
            <Plus size={15} aria-hidden="true" /> Añadir
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {CAPAS_SUGERIDAS.filter((capa) => !config.capas.includes(capa)).slice(0, 8).map((capa) => (
            <button key={capa} type="button" onClick={() => actualizar(alternarCapa(config, capa))} className="cursor-pointer rounded-full border border-dashed border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted">
              {capa}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="rounded-xl border border-border p-2.5">
        <legend className="px-1 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-1"><Sparkles size={13} aria-hidden="true" /> Formas e iconos por tipo</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {TIPOS_BASE.map((tipo) => (
            <div key={tipo} className="rounded-xl border border-border bg-background/60 p-2">
              <p className="text-xs font-medium text-foreground">{ROTULOS_TIPO[tipo] ?? tipo}</p>
              <label className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
                Forma
                <select value={config.formasPorTipo[tipo] ?? 'auto'} onChange={(evento) => actualizar(conForma(config, tipo, evento.target.value))} className={CLASE_CAMPO}>
                  {FORMAS.map((forma) => <option key={forma} value={forma}>{forma === 'auto' ? 'Automática' : forma}</option>)}
                </select>
              </label>
              <label className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
                Icono
                <select value={config.iconosPorTipo[tipo] ?? 'auto'} onChange={(evento) => actualizar(conIcono(config, tipo, evento.target.value))} className={CLASE_CAMPO}>
                  {ICONOS.map((icono) => <option key={icono} value={icono}>{icono === 'auto' ? 'Automático' : icono}</option>)}
                </select>
              </label>
            </div>
          ))}
        </div>
      </fieldset>
      <fieldset className="rounded-xl border border-border p-2.5">
        <legend className="px-1 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-1"><Palette size={13} aria-hidden="true" /> Colores</span>
        </legend>
        <p className="mb-2 break-words text-xs text-muted-foreground">Usa los tokens del tema o un color propio; el color propio tiene prioridad y nunca viaja CSS arbitrario.</p>
        <div className="grid gap-2 md:grid-cols-3">
          {CLAVES_COLOR.map(({ clave: claveColor, rotulo }) => (
            <CampoColor key={claveColor} rotulo={rotulo} claveColor={claveColor} config={config} onCambio={actualizar} />
          ))}
        </div>
      </fieldset>
      <fieldset className="rounded-xl border border-border p-2.5">
        <legend className="px-1 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-1"><SlidersHorizontal size={13} aria-hidden="true" /> Escena, física y sonido</span>
        </legend>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Fondo
              <select value={config.fondo} onChange={(evento) => actualizar({ ...config, fondo: evento.target.value })} className={CLASE_CAMPO}>
                {FONDOS.map((fondo) => <option key={fondo} value={fondo}>{ROTULOS_FONDO[fondo] ?? fondo}</option>)}
              </select>
            </label>
            <FilaRango rotulo="Gravedad" valor={config.fisica.gravedad} min={0} max={2} paso={0.05} onCambio={(gravedad) => actualizar({ ...config, fisica: { ...config.fisica, gravedad } })} />
            <FilaRango rotulo="Distancia" valor={config.fisica.distancia} min={1} max={40} paso={0.5} onCambio={(distancia) => actualizar({ ...config, fisica: { ...config.fisica, distancia } })} />
            <FilaRango rotulo="Velocidad" valor={config.fisica.velocidad} min={0.1} max={4} paso={0.1} sufijo="×" onCambio={(velocidad) => actualizar({ ...config, fisica: { ...config.fisica, velocidad } })} />
          </div>
          <div className="space-y-2">
            <label className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-background/60 px-2.5 text-xs text-foreground">
              <input type="checkbox" checked={config.sonidoEspacial.activo} onChange={(evento) => actualizar({ ...config, sonidoEspacial: { ...config.sonidoEspacial, activo: evento.target.checked } })} className="h-4 w-4 cursor-pointer accent-primary" />
              <Volume2 size={14} aria-hidden="true" /> Sonido espacial
            </label>
            <FilaRango rotulo="Volumen" valor={Math.round(config.sonidoEspacial.volumen * 100)} min={0} max={100} paso={5} sufijo=" %" onCambio={(volumen) => actualizar({ ...config, sonidoEspacial: { ...config.sonidoEspacial, volumen: volumen / 100 } })} />
            <div className="rounded-xl border border-border bg-background/60 p-2">
              <label className="flex min-h-9 items-center gap-2 text-xs text-foreground">
                <input type="checkbox" checked={config.etiquetas.visibles} onChange={(evento) => actualizar({ ...config, etiquetas: { ...config.etiquetas, visibles: evento.target.checked } })} className="h-4 w-4 cursor-pointer accent-primary" />
                <Tag size={14} aria-hidden="true" /> Mostrar etiquetas
              </label>
              <div className="mt-1 space-y-2">
                <FilaRango rotulo="Tamaño de etiqueta" valor={config.etiquetas.tamano} min={0.5} max={3} paso={0.1} sufijo="×" onCambio={(tamano) => actualizar({ ...config, etiquetas: { ...config.etiquetas, tamano } })} />
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  Estilo
                  <select value={config.etiquetas.estilo} onChange={(evento) => actualizar({ ...config, etiquetas: { ...config.etiquetas, estilo: evento.target.value } })} className={CLASE_CAMPO}>
                    {ESTILOS_ETIQUETA.map((estilo) => <option key={estilo} value={estilo}>{ROTULOS_ESTILO[estilo] ?? estilo}</option>)}
                  </select>
                </label>
              </div>
            </div>
          </div>
        </div>
      </fieldset>
      <fieldset className="rounded-xl border border-border p-2.5">
        <legend className="px-1 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-1"><Share2 size={13} aria-hidden="true" /> Compartir y variación pública</span>
        </legend>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              ¿Con quién se comparte?
              <select value={permiso} onChange={(evento) => setPermiso(evento.target.value as PermisoCompartir)} className={CLASE_CAMPO}>
                {PERMISOS_COMPARTIR.map((valor) => <option key={valor} value={valor}>{ROTULOS_PERMISO[valor] ?? valor}</option>)}
              </select>
            </label>
            <button type="button" onClick={compartir} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-sm text-foreground transition-colors hover:bg-muted">
              <Share2 size={15} aria-hidden="true" /> Preparar para compartir
            </button>
            <p className="break-words text-xs text-muted-foreground">Compartir guarda solo la configuración de la vista: nunca el id de la persona ni datos del grafo que el otro no pueda ver.</p>
          </div>
          <div className="space-y-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Título de la variación
              <input type="text" value={tituloVariacion} onChange={(evento) => setTituloVariacion(evento.target.value)} className={CLASE_CAMPO} />
            </label>
            <button type="button" onClick={exportar} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">
              <Download size={15} aria-hidden="true" /> Exportar variación pública
            </button>
            <p className="break-words text-xs text-muted-foreground">La variación se prepara con <span className="font-mono">src/lib/variaciones</span>; se publica en la Librería con tu permiso.</p>
          </div>
        </div>
      </fieldset>
      {salida && (
        <div className="rounded-xl border border-border bg-background/60 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-foreground">Configuración lista para compartir</span>
            <button type="button" onClick={copiar} className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-border px-2 text-xs text-foreground transition-colors hover:bg-muted">
              {copiado ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />} {copiado ? 'Copiado' : 'Copiar'}
            </button>
          </div>
          <textarea readOnly value={salida} rows={7} aria-label="Configuración serializada" className="mt-2 w-full resize-y break-all rounded-lg border border-border bg-background p-2 font-mono text-xs text-foreground" />
        </div>
      )}
      {aviso && <p role="status" className="break-words rounded-xl border border-border bg-muted/40 px-2.5 py-2 text-xs text-foreground">{aviso}</p>}
    </section>
  );
}
