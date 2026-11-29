'use client';

import { useState, type ReactNode } from 'react';
import { Save, Share2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { CAPAS_QUINTA_DIMENSION } from '@/lib/ramas4d/capas';
import {
  ESTILOS_ETIQUETA, FONDOS, PERMISOS_COMPARTIR, PERSPECTIVAS, PLANTILLAS, TIPOS_BASE,
  configuracionPublica, permisoValido, variacionDesdeVista,
  type AmbitoVista, type PermisoCompartir, type VistaConfig,
} from '@/lib/ramas4d/vistas';

export interface PersonalizarVistaProps {
  config: VistaConfig; ambito: AmbitoVista; idAmbito: string;
  onChange: (config: VistaConfig) => void;
  onGuardar: (config: VistaConfig) => void;
  onCompartir: (config: VistaConfig, permiso: PermisoCompartir) => void;
  onExportar?: (variacion: ReturnType<typeof variacionDesdeVista>) => void; autor?: string;
}

const SELECT = 'w-full min-w-0 cursor-pointer rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const TEXTO = 'w-full min-w-0 cursor-text rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const SECCION = 'min-w-0 space-y-3 rounded-2xl border border-border/60 bg-muted/30 p-4';

const CAPAS = Object.values(CAPAS_QUINTA_DIMENSION).flat();
const NOMBRES: Record<string, string> = {
  educacion: 'Educación', cerebros: 'Cerebros', politica: 'Política', cultura: 'Cultura', ia: 'Astraura e IA',
  creacion: 'Creación', metagenesis: 'MetaGenesis', yo: 'Yo', grupo: 'Mi grupo', comunidad: 'Comunidad',
  neurona: 'Esta neurona', noche: 'Noche', aurora: 'Aurora', cristal: 'Cristal', vacio: 'Vacío',
  natural: 'Natural', compacta: 'Compacta', destacada: 'Destacada', contactos: 'Contactos', publico: 'Público',
  cerebro: 'Cerebro', archivo: 'Archivo', memoria: 'Memoria', agente: 'Agente', proceso: 'Proceso',
  individual: 'Individual', colectiva: 'Colectiva', universal: 'Universal', cognitivas: 'Cognitivas',
  creativas: 'Creativas', tecnicas: 'Técnicas', sociales: 'Sociales', internas: 'Internas', externas: 'Externas',
  sincronizacion: 'Sincronización', privado: 'Privado', politico: 'Político', educativo: 'Educativo',
  cultural: 'Cultural', social: 'Social', variaciones: 'Variaciones', versiones: 'Versiones',
};
const nombre = (valor: string) => NOMBRES[valor] ?? valor;

function Campo({ id, rotulo, hijos }: { id: string; rotulo: string; hijos: ReactNode }) {
  return <div className="min-w-0 space-y-1"><Label htmlFor={id} className="text-xs text-muted-foreground">{rotulo}</Label>{hijos}</div>;
}
function Lista({ id, rotulo, valor, opciones, alCambiar }: { id: string; rotulo: string; valor: string; opciones: readonly string[]; alCambiar: (valor: string) => void }) {
  return <Campo id={id} rotulo={rotulo} hijos={<select id={id} value={valor} onChange={(e) => alCambiar(e.target.value)} className={SELECT}>{opciones.map((o) => <option key={o} value={o}>{nombre(o)}</option>)}</select>} />;
}
function Entrada({ id, rotulo, valor, alCambiar, tipo = 'text', paso }: { id: string; rotulo: string; valor: string | number; alCambiar: (valor: string) => void; tipo?: string; paso?: string }) {
  return <Campo id={id} rotulo={rotulo} hijos={<Input id={id} type={tipo} step={paso} className={TEXTO} value={valor} onChange={(e) => alCambiar(e.target.value)} />} />;
}
function numero(valor: string, actual: number, minimo = -Infinity, maximo = Infinity): number {
  const n = Number(valor.replace(',', '.'));
  return valor.trim() === '' || !Number.isFinite(n) ? actual : Math.min(maximo, Math.max(minimo, n));
}

export default function PersonalizarVista(props: PersonalizarVistaProps) {
  const { config, ambito, idAmbito, onChange, onGuardar, onCompartir, onExportar, autor = 'yo' } = props;
  const [permiso, setPermiso] = useState<PermisoCompartir>('contactos');
  const [aviso, setAviso] = useState('');
  const cambiar = (parche: Partial<VistaConfig>) => onChange({ ...config, ...parche });
  const publica = () => configuracionPublica(config);
  const alternarCapa = (capa: string) => cambiar({ capas: config.capas.includes(capa) ? config.capas.filter((c) => c !== capa) : [...config.capas, capa] });
  const guardar = () => { onGuardar(config); setAviso(`Vista guardada para ${ambito === 'grupo' ? 'el grupo' : 'esta persona'}.`); };
  const compartir = () => { onCompartir(publica(), permiso); setAviso(`Vista compartida con ${nombre(permiso)}. Solo viaja la configuración.`); };
  const exportar = () => { onExportar?.(variacionDesdeVista(publica(), `Vista de ${ambito === 'grupo' ? 'grupo' : 'persona'} ${idAmbito}`, autor)); setAviso('Variación pública preparada para la Librería.'); };
  return (
    <div className="min-w-0 space-y-4 break-words" data-ss-personalizar-vista={ambito}>
      <header className="min-w-0 space-y-1">
        <h2 className="text-lg font-semibold text-foreground">Personalizar vista</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">Se guarda para {ambito === 'grupo' ? 'el grupo' : 'esta persona'} «{idAmbito}». Solo viaja la configuración: nunca se publica contenido privado ni referencias a él.</p>
      </header>
      <fieldset className={SECCION}><legend className="text-sm font-medium text-foreground">Estructura y perspectiva</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Lista id="pv-plantilla" rotulo="Plantilla" valor={config.plantilla} opciones={PLANTILLAS} alCambiar={(v) => cambiar({ plantilla: v })} />
          <Lista id="pv-perspectiva" rotulo="Perspectiva" valor={config.perspectiva} opciones={PERSPECTIVAS} alCambiar={(v) => cambiar({ perspectiva: v })} />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Capas visibles">
          {CAPAS.map((capa) => { const activa = config.capas.includes(capa); return <button key={capa} type="button" aria-pressed={activa} onClick={() => alternarCapa(capa)} className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs transition-colors ${activa ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted'}`}>{nombre(capa)}</button>; })}
        </div>
      </fieldset>
      <fieldset className={SECCION}><legend className="text-sm font-medium text-foreground">Formas e iconos por tipo</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {TIPOS_BASE.map((tipo) => <div key={tipo} className="grid min-w-0 grid-cols-2 gap-2">
            <Entrada id={`pv-forma-${tipo}`} rotulo={`Forma · ${nombre(tipo)}`} valor={config.formasPorTipo[tipo] ?? ''} alCambiar={(v) => cambiar({ formasPorTipo: { ...config.formasPorTipo, [tipo]: v } })} />
            <Entrada id={`pv-icono-${tipo}`} rotulo={`Icono · ${nombre(tipo)}`} valor={config.iconosPorTipo[tipo] ?? ''} alCambiar={(v) => cambiar({ iconosPorTipo: { ...config.iconosPorTipo, [tipo]: v } })} />
          </div>)}
        </div>
      </fieldset>
      <fieldset className={SECCION}><legend className="text-sm font-medium text-foreground">Color, física y fondo</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo id="pv-token" rotulo="Token de acento" hijos={<Input id="pv-token" className={TEXTO} value={config.colores.tokens.acento ?? ''} onChange={(e) => cambiar({ colores: { ...config.colores, tokens: { ...config.colores.tokens, acento: e.target.value } } })} />} />
          <Campo id="pv-color" rotulo="Color personalizado (opcional)" hijos={<Input id="pv-color" className={TEXTO} placeholder="Solo si el tema no basta" value={config.colores.personalizados.acento ?? ''} onChange={(e) => cambiar({ colores: { ...config.colores, personalizados: { ...config.colores.personalizados, acento: e.target.value } } })} />} />
          <Entrada id="pv-gravedad" rotulo="Gravedad" tipo="number" paso="0.1" valor={config.fisica.gravedad} alCambiar={(v) => cambiar({ fisica: { ...config.fisica, gravedad: numero(v, config.fisica.gravedad) } })} />
          <Entrada id="pv-distancia" rotulo="Distancia" tipo="number" paso="0.5" valor={config.fisica.distancia} alCambiar={(v) => cambiar({ fisica: { ...config.fisica, distancia: numero(v, config.fisica.distancia) } })} />
          <Entrada id="pv-velocidad" rotulo="Velocidad" tipo="number" paso="0.1" valor={config.fisica.velocidad} alCambiar={(v) => cambiar({ fisica: { ...config.fisica, velocidad: numero(v, config.fisica.velocidad) } })} />
          <Lista id="pv-fondo" rotulo="Fondo" valor={config.fondo} opciones={FONDOS} alCambiar={(v) => cambiar({ fondo: v })} />
        </div>
      </fieldset>
      <fieldset className={SECCION}><legend className="text-sm font-medium text-foreground">Sonido espacial y etiquetas</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2"><Label htmlFor="pv-sonido" className="cursor-pointer text-xs">Sonido espacial</Label><Switch id="pv-sonido" className="cursor-pointer" checked={config.sonidoEspacial.activo} onCheckedChange={(v) => cambiar({ sonidoEspacial: { ...config.sonidoEspacial, activo: v } })} /></div>
          <div className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2"><Label htmlFor="pv-etiquetas" className="cursor-pointer text-xs">Etiquetas visibles</Label><Switch id="pv-etiquetas" className="cursor-pointer" checked={config.etiquetas.visibles} onCheckedChange={(v) => cambiar({ etiquetas: { ...config.etiquetas, visibles: v } })} /></div>
          <Entrada id="pv-volumen" rotulo="Volumen (0 a 1)" tipo="number" paso="0.1" valor={config.sonidoEspacial.volumen} alCambiar={(v) => cambiar({ sonidoEspacial: { ...config.sonidoEspacial, volumen: numero(v, config.sonidoEspacial.volumen, 0, 1) } })} />
          <Entrada id="pv-tamano" rotulo="Tamaño de etiqueta" tipo="number" paso="0.1" valor={config.etiquetas.tamano} alCambiar={(v) => cambiar({ etiquetas: { ...config.etiquetas, tamano: numero(v, config.etiquetas.tamano, 0.5) } })} />
          <Lista id="pv-estilo" rotulo="Diseño de etiqueta" valor={config.etiquetas.estilo} opciones={ESTILOS_ETIQUETA} alCambiar={(v) => cambiar({ etiquetas: { ...config.etiquetas, estilo: v } })} />
        </div>
      </fieldset>
      <section aria-label="Guardar y compartir la vista" className="min-w-0 space-y-3 rounded-2xl border border-border/60 bg-muted/30 p-4">
        <Lista id="pv-permiso" rotulo="Permiso al compartir" valor={permiso} opciones={PERMISOS_COMPARTIR} alCambiar={(v) => { if (permisoValido(v)) setPermiso(v); }} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" className="cursor-pointer gap-1.5" onClick={guardar}><Save className="h-3.5 w-3.5" aria-hidden="true" /> Guardar</Button>
          <Button type="button" size="sm" variant="outline" className="cursor-pointer gap-1.5" onClick={compartir}><Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Compartir</Button>
          <Button type="button" size="sm" variant="ghost" className="cursor-pointer gap-1.5" disabled={!onExportar} onClick={exportar}><Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Exportar variación</Button>
        </div>
        {aviso && <p role="status" aria-live="polite" className="text-xs text-muted-foreground">{aviso}</p>}
        <p className="text-[11px] leading-relaxed text-muted-foreground">El grafo guarda referencias, nunca contenido privado. Al compartir solo se envía esta configuración.</p>
      </section>
    </div>
  );
}
