'use client';

import { useState, type ReactNode } from 'react';
import { RotateCcw, Save, Share2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { CAPAS_QUINTA_DIMENSION } from '@/lib/ramas4d/capas';
import {
  ESTILOS_ETIQUETA, FONDOS, PERMISOS_COMPARTIR, PERSPECTIVAS, PLANTILLAS, TIPOS_BASE,
  VISTA_DEFECTO, configuracionPublica, permisoValido, variacionDesdeVista,
  type AmbitoVista, type PermisoCompartir, type VistaConfig,
} from '@/lib/ramas4d/vistas';

export interface PersonalizarVistaProps {
  config: VistaConfig;
  ambito: AmbitoVista;
  idAmbito: string;
  onChange: (config: VistaConfig) => void;
  onGuardar: (config: VistaConfig) => void;
  onCompartir: (config: VistaConfig, permiso: PermisoCompartir) => void;
  onExportar?: (variacion: ReturnType<typeof variacionDesdeVista>) => void;
  autor?: string;
}

const SECCION = 'space-y-3 rounded-[24px] border border-border/60 bg-muted/30 p-4';
const CONTROL = 'w-full min-w-0 cursor-pointer rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground focus-visible:outline-ring';
const CAPAS = Object.values(CAPAS_QUINTA_DIMENSION).flat();
const NOMBRES: Record<string, string> = {
  educacion: 'Educación', cerebros: 'Cerebros', politica: 'Política', cultura: 'Cultura',
  ia: 'Astraura e IA', creacion: 'Creación', metagenesis: 'MetaGenesis', yo: 'Yo',
  grupo: 'Mi grupo', comunidad: 'Comunidad', neurona: 'Esta neurona', noche: 'Noche',
  aurora: 'Aurora', cristal: 'Cristal', vacio: 'Vacío', natural: 'Natural',
  compacta: 'Compacta', destacada: 'Destacada', contactos: 'Contactos', publico: 'Público',
  individual: 'Individual', colectiva: 'Colectiva', universal: 'Universal',
  cognitivas: 'Cognitivas', creativas: 'Creativas', tecnicas: 'Técnicas', sociales: 'Sociales',
  internas: 'Internas', externas: 'Externas', sincronizacion: 'Sincronización',
  privado: 'Privado', politico: 'Político', educativo: 'Educativo', cultural: 'Cultural',
  social: 'Social', variaciones: 'Variaciones', versiones: 'Versiones', cerebro: 'Cerebro',
  archivo: 'Archivo', memoria: 'Memoria', agente: 'Agente', proceso: 'Proceso',
};

const nombre = (clave: string) => NOMBRES[clave] ?? clave;
const hexValido = (valor: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(valor.trim());
const numero = (valor: string, actual: number) => {
  const n = Number(valor);
  return valor.trim() !== '' && Number.isFinite(n) ? n : actual;
};

function Campo({ rotulo, hijos }: { rotulo: string; hijos: ReactNode }) {
  return <label className="block min-w-0 space-y-1"><span className="block text-xs text-muted-foreground">{rotulo}</span>{hijos}</label>;
}

function Lista({ valor, opciones, alCambiar }: { valor: string; opciones: readonly string[]; alCambiar: (valor: string) => void }) {
  return <select value={valor} onChange={(e) => alCambiar(e.target.value)} className={CONTROL}>
    {opciones.map((opcion) => <option key={opcion} value={opcion}>{nombre(opcion)}</option>)}
  </select>;
}

function Numero({ rotulo, valor, alCambiar, paso, min, max }: { rotulo: string; valor: number; alCambiar: (valor: string) => void; paso: string; min?: number; max?: number }) {
  return <Campo rotulo={rotulo} hijos={<Input type="number" inputMode="decimal" step={paso} min={min} max={max} className={CONTROL} value={valor} onChange={(e) => alCambiar(e.target.value)} />} />;
}

export default function PersonalizarVista(props: PersonalizarVistaProps) {
  const { config, ambito, idAmbito, onChange, onGuardar, onCompartir, onExportar, autor = 'yo' } = props;
  const [permiso, setPermiso] = useState<PermisoCompartir>('contactos');
  const [aviso, setAviso] = useState('');
  const cambiar = (parche: Partial<VistaConfig>) => { setAviso(''); onChange({ ...config, ...parche }); };
  const publica = () => configuracionPublica(config);
  return (<div className="space-y-4 break-words" data-ss-personalizar-vista={ambito}>
      <div className="space-y-1"><h2 className="text-lg font-semibold text-foreground">Personalizar vista</h2><p className="text-xs leading-relaxed text-muted-foreground">Se guarda para {ambito === 'grupo' ? 'el grupo' : 'esta persona'} «{idAmbito}». Solo viaja la configuración: nunca se publica contenido privado ni referencias a él.</p></div>
      <fieldset className={SECCION}><legend className="text-sm font-medium text-foreground">Estructura y perspectiva</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo rotulo="Plantilla" hijos={<Lista valor={config.plantilla} opciones={PLANTILLAS} alCambiar={(v) => cambiar({ plantilla: v })} />} />
          <Campo rotulo="Perspectiva" hijos={<Lista valor={config.perspectiva} opciones={PERSPECTIVAS} alCambiar={(v) => cambiar({ perspectiva: v })} />} />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Capas visibles">
          {CAPAS.map((capa) => { const activa = config.capas.includes(capa); return <button key={capa} type="button" aria-pressed={activa} onClick={() => cambiar({ capas: activa ? config.capas.filter((c) => c !== capa) : [...config.capas, capa] })} className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs ${activa ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}>{nombre(capa)}</button>; })}
        </div>
      </fieldset>
      <fieldset className={SECCION}><legend className="text-sm font-medium text-foreground">Formas e iconos por tipo</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {TIPOS_BASE.map((tipo) => <div key={tipo} className="grid min-w-0 grid-cols-2 gap-2">
            <Campo rotulo={`Forma · ${nombre(tipo)}`} hijos={<Input className={CONTROL} value={config.formasPorTipo[tipo] ?? ''} onChange={(e) => cambiar({ formasPorTipo: { ...config.formasPorTipo, [tipo]: e.target.value } })} />} />
            <Campo rotulo={`Icono · ${nombre(tipo)}`} hijos={<Input className={CONTROL} value={config.iconosPorTipo[tipo] ?? ''} onChange={(e) => cambiar({ iconosPorTipo: { ...config.iconosPorTipo, [tipo]: e.target.value } })} />} />
          </div>)}
        </div>
      </fieldset>
      <fieldset className={SECCION}><legend className="text-sm font-medium text-foreground">Color, física y fondo</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo rotulo="Token de acento" hijos={<Input className={CONTROL} placeholder="primary" value={config.colores.tokens.acento ?? ''} onChange={(e) => cambiar({ colores: { ...config.colores, tokens: { ...config.colores.tokens, acento: e.target.value } } })} />} />
          <Campo rotulo="Color personalizado (opcional)" hijos={<div className="flex items-center gap-2"><Input className={CONTROL} placeholder="#007fff" value={config.colores.personalizados.acento ?? ''} onChange={(e) => cambiar({ colores: { ...config.colores, personalizados: { ...config.colores.personalizados, acento: e.target.value } } })} /><span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-full border border-border" style={{ backgroundColor: hexValido(config.colores.personalizados.acento ?? '') ? config.colores.personalizados.acento : 'transparent' }} /></div>} />
          <Numero rotulo="Gravedad" valor={config.fisica.gravedad} paso="0.1" min={0} max={1} alCambiar={(v) => cambiar({ fisica: { ...config.fisica, gravedad: numero(v, config.fisica.gravedad) } })} />
          <Numero rotulo="Distancia" valor={config.fisica.distancia} paso="0.5" min={1} alCambiar={(v) => cambiar({ fisica: { ...config.fisica, distancia: numero(v, config.fisica.distancia) } })} />
          <Numero rotulo="Velocidad" valor={config.fisica.velocidad} paso="0.1" min={0.1} alCambiar={(v) => cambiar({ fisica: { ...config.fisica, velocidad: numero(v, config.fisica.velocidad) } })} />
          <Campo rotulo="Fondo" hijos={<Lista valor={config.fondo} opciones={FONDOS} alCambiar={(v) => cambiar({ fondo: v })} />} />
        </div>
      </fieldset>
      <fieldset className={SECCION}><legend className="text-sm font-medium text-foreground">Sonido espacial y etiquetas</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2"><span className="text-xs text-muted-foreground">Sonido espacial</span><Switch className="cursor-pointer" checked={config.sonidoEspacial.activo} onCheckedChange={(v) => cambiar({ sonidoEspacial: { ...config.sonidoEspacial, activo: v } })} /></label>
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2"><span className="text-xs text-muted-foreground">Etiquetas visibles</span><Switch className="cursor-pointer" checked={config.etiquetas.visibles} onCheckedChange={(v) => cambiar({ etiquetas: { ...config.etiquetas, visibles: v } })} /></label>
          <Numero rotulo="Volumen (0 a 1)" valor={config.sonidoEspacial.volumen} paso="0.1" min={0} max={1} alCambiar={(v) => cambiar({ sonidoEspacial: { ...config.sonidoEspacial, volumen: Math.min(1, Math.max(0, numero(v, config.sonidoEspacial.volumen))) } })} />
          <Numero rotulo="Tamaño de etiqueta" valor={config.etiquetas.tamano} paso="0.1" min={0.5} alCambiar={(v) => cambiar({ etiquetas: { ...config.etiquetas, tamano: Math.max(0.5, numero(v, config.etiquetas.tamano)) } })} />
          <Campo rotulo="Diseño de etiqueta" hijos={<Lista valor={config.etiquetas.estilo} opciones={ESTILOS_ETIQUETA} alCambiar={(v) => cambiar({ etiquetas: { ...config.etiquetas, estilo: v } })} />} />
        </div>
      </fieldset>
      <div className="space-y-3 rounded-[24px] border border-border/60 bg-muted/30 p-4">
        <Campo rotulo="Permiso al compartir" hijos={<Lista valor={permiso} opciones={PERMISOS_COMPARTIR} alCambiar={(v) => { if (permisoValido(v)) setPermiso(v); }} />} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="cursor-pointer gap-1.5" onClick={() => { onGuardar(config); setAviso('Vista guardada.'); }}><Save className="h-3.5 w-3.5" /> Guardar</Button>
          <Button size="sm" variant="outline" className="cursor-pointer gap-1.5" onClick={() => { onCompartir(publica(), permiso); setAviso(`Vista compartida con ${nombre(permiso)}.`); }}><Share2 className="h-3.5 w-3.5" /> Compartir</Button>
          <Button size="sm" variant="ghost" className="cursor-pointer gap-1.5" disabled={!onExportar} onClick={() => { onExportar?.(variacionDesdeVista(publica(), `Vista de ${ambito} ${idAmbito}`, autor)); setAviso('Variación pública preparada para la Librería.'); }}><Sparkles className="h-3.5 w-3.5" /> Exportar variación</Button>
          <Button size="sm" variant="ghost" className="cursor-pointer gap-1.5" onClick={() => { onChange(VISTA_DEFECTO); setAviso('Valores por defecto restablecidos.'); }}><RotateCcw className="h-3.5 w-3.5" /> Restablecer</Button>
        </div>
        {aviso && <p role="status" className="text-xs text-muted-foreground">{aviso}</p>}
        <p className="text-[11px] leading-relaxed text-muted-foreground">El grafo guarda referencias, nunca contenido privado. Al compartir solo se envía esta configuración.</p>
      </div>
    </div>);
}
