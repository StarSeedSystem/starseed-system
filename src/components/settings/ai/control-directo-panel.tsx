"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
const esquemaCapa = z.object({ modelo: z.string().min(1), lugar: z.enum(["local", "equipo", "nube"]) });
const esquemaConfig = z.object({
  capas: z.object({ reflejo: esquemaCapa, decisor: esquemaCapa, anclaje: esquemaCapa, planificador: esquemaCapa }),
  nadaSaleDelEquipo: z.boolean(), modo: z.enum(["ensayo", "guia", "fondo", "conducir"]),
  confirmaciones: z.record(z.string(), z.boolean()),
  destinosPermitidos: z.array(z.enum(["esta-neurona", "neurona-cuenta", "nodo-publico", "nodo-privado", "servidor-publico", "servidor-privado"])).min(1),
  medio: z.enum(["auto", "bluetooth", "wifi-direct", "red-local", "capa", "servidor"]),
  orbe: z.object({ pulsar: z.enum(["control-directo", "chat"]), mantener: z.enum(["menu", "control-directo", "chat"]) }),
});
const esquemaPerfil = z.object({ version: z.literal(1), id: z.string().min(1), nombre: z.string().min(1), configuracion: esquemaConfig });
export type ConfigControlDirecto = z.infer<typeof esquemaConfig>;
export type PerfilControlDirecto = z.infer<typeof esquemaPerfil>;
export type CapaControlDirecto = keyof ConfigControlDirecto["capas"];
type CambioCapa = Partial<ConfigControlDirecto["capas"][CapaControlDirecto]>;
const CAPAS = [
  ["reflejo", "Reflejo", ["sin-modelo"]],
  ["decisor", "Decisor", ["cactus-needle", "bitnet-1.58"]],
  ["anclaje", "Anclaje", ["arbol-accesibilidad", "dom", "omniparser"]],
  ["planificador", "Planificador", ["laya-local", "jev-local", "bonsai-local", "astraura-158-nube", "openrouter-free", "groq-free", "nvidia-nim"]],
] as const;
const DESTINOS = [
  ["esta-neurona", "Esta neurona"], ["neurona-cuenta", "Otra neurona de la cuenta"],
  ["nodo-publico", "Nodo público"], ["nodo-privado", "Nodo privado"],
  ["servidor-publico", "Servidor público"], ["servidor-privado", "Servidor privado"],
] as const;
const MODELOS_PLANIFICADOR_LOCAL = new Set(["laya-local", "jev-local", "bonsai-local"]);
export const CONFIG_CONTROL_DIRECTO_POR_DEFECTO: ConfigControlDirecto = {
  capas: {
    reflejo: { modelo: "sin-modelo", lugar: "local" }, decisor: { modelo: "cactus-needle", lugar: "local" },
    anclaje: { modelo: "arbol-accesibilidad", lugar: "local" }, planificador: { modelo: "laya-local", lugar: "local" },
  },
  nadaSaleDelEquipo: true, modo: "ensayo", confirmaciones: Object.fromEntries(DESTINOS.map(([id]) => [id, true])),
  destinosPermitidos: ["esta-neurona"], medio: "auto", orbe: { pulsar: "control-directo", mantener: "menu" },
};
export function activarPrivacidadControl(config: ConfigControlDirecto, activo: boolean): ConfigControlDirecto {
  const capas = { ...config.capas };
  if (activo) {
    for (const capa of Object.keys(capas) as CapaControlDirecto[]) capas[capa] = { ...capas[capa], lugar: "local" };
    if (!MODELOS_PLANIFICADOR_LOCAL.has(capas.planificador.modelo)) capas.planificador = { modelo: "laya-local", lugar: "local" };
  }
  return { ...config, nadaSaleDelEquipo: activo, capas };
}
export function actualizarCapaControl(config: ConfigControlDirecto, capa: CapaControlDirecto, cambio: CambioCapa): ConfigControlDirecto {
  const siguiente = { ...config, capas: { ...config.capas, [capa]: { ...config.capas[capa], ...cambio } } };
  return activarPrivacidadControl(siguiente, siguiente.nadaSaleDelEquipo);
}
export function crearPerfilControl(nombre: string, config: ConfigControlDirecto): PerfilControlDirecto {
  const limpio = nombre.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { version: 1, id: limpio || "control", nombre: nombre.trim() || "Control local", configuracion: activarPrivacidadControl(config, config.nadaSaleDelEquipo) };
}
export function restaurarPerfilControl(perfil: PerfilControlDirecto): ConfigControlDirecto {
  return activarPrivacidadControl(perfil.configuracion, perfil.configuracion.nadaSaleDelEquipo);
}
export function serializarPerfilControl(perfil: PerfilControlDirecto): string {
  return JSON.stringify(perfil);
}
export function leerPerfilControlCompartido(texto: string): PerfilControlDirecto | null {
  try {
    const resultado = esquemaPerfil.safeParse(JSON.parse(texto) as unknown);
    return resultado.success ? resultado.data : null;
  } catch { return null; }
}
const CLAVE_PERFILES = "starseed.control-directo.perfiles.v1";
export function ControlDirectoPanel() {
  const [config, setConfig] = useState<ConfigControlDirecto>(CONFIG_CONTROL_DIRECTO_POR_DEFECTO);
  const [perfiles, setPerfiles] = useState<PerfilControlDirecto[]>([]);
  const [nombre, setNombre] = useState("Control local"), [id, setId] = useState("");
  const [aviso, setAviso] = useState(""), [compartido, setCompartido] = useState("");
  useEffect(() => {
    try {
      const dato: unknown = JSON.parse(localStorage.getItem(CLAVE_PERFILES) ?? "[]");
      if (Array.isArray(dato)) setPerfiles((dato as unknown[]).flatMap((item: unknown) => { const p = esquemaPerfil.safeParse(item); return p.success ? [p.data] : []; }));
    } catch { setPerfiles([]); }
  }, []);
  function persistir(lista: PerfilControlDirecto[]) { localStorage.setItem(CLAVE_PERFILES, JSON.stringify(lista)); setPerfiles(lista); }
  function guardar() { const perfil = crearPerfilControl(nombre, config); persistir([...perfiles.filter((p) => p.id !== perfil.id), perfil]); setId(perfil.id); setAviso("Perfil guardado en este dispositivo."); }
  function restaurar() { const perfil = perfiles.find((p) => p.id === id); if (perfil) { setConfig(restaurarPerfilControl(perfil)); setAviso(`Perfil «${perfil.nombre}» restaurado.`); } }
  async function compartir() {
    const perfil = perfiles.find((p) => p.id === id);
    if (!perfil) { setAviso("Elige un perfil para compartir."); return; }
    try { await navigator.clipboard.writeText(serializarPerfilControl(perfil)); setAviso("Perfil copiado para compartir."); }
    catch { setAviso("No se pudo copiar el perfil en este dispositivo."); }
  }
  function importar() {
    const perfil = leerPerfilControlCompartido(compartido);
    if (!perfil) { setAviso("El perfil compartido no es válido."); return; }
    persistir([...perfiles.filter((p) => p.id !== perfil.id), perfil]); setId(perfil.id); setConfig(restaurarPerfilControl(perfil)); setAviso("Perfil compartido importado.");
  }
  return (
    <section className="rounded-xl border border-cyan-400/25 bg-cyan-400/[0.05] p-4 space-y-4 text-sm" aria-label="Control directo de Astraura">
      <header><h2 className="font-semibold">Control directo de Astraura</h2><p className="text-xs text-muted-foreground">Capas, privacidad y destinos. Local primero, nube StarSeed después y proveedores gratuitos al final.</p></header>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-black/20 px-3"><input type="checkbox" className="cursor-pointer accent-cyan-300" checked={config.nadaSaleDelEquipo} onChange={(e) => setConfig((c) => activarPrivacidadControl(c, e.target.checked))} />
        <span><strong className="block">Nada sale del equipo</strong><small className="text-muted-foreground">Solo modelos y tareas locales. Al desactivarlo, el planificador releva al siguiente proveedor ante 429 o 402.</small></span></label>
      <fieldset className="rounded-lg border border-white/10 p-3"><legend className="px-1 text-xs font-semibold">Modelo y lugar de cada capa</legend><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{CAPAS.map(([capa, etiqueta, modelos]) => (
          <div key={capa} className="grid gap-2 rounded-lg bg-black/20 p-3"><strong className="text-xs">{etiqueta}</strong>
            <select aria-label={`Modelo de ${etiqueta}`} className="min-h-11 cursor-pointer rounded-md border border-white/10 bg-background px-2" value={config.capas[capa].modelo} onChange={(e) => setConfig((c) => actualizarCapaControl(c, capa, { modelo: e.target.value }))}>{modelos.map((modelo) => <option key={modelo} value={modelo}>{modelo}</option>)}</select>
            <select aria-label={`Lugar de ${etiqueta}`} className="min-h-11 cursor-pointer rounded-md border border-white/10 bg-background px-2" value={config.capas[capa].lugar} disabled={config.nadaSaleDelEquipo} onChange={(e) => setConfig((c) => actualizarCapaControl(c, capa, { lugar: e.target.value as ConfigControlDirecto["capas"][CapaControlDirecto]["lugar"] }))}><option value="local">Esta neurona</option><option value="equipo">Cuenta</option><option value="nube">Nube StarSeed</option></select>
          </div>))}</div>
      </fieldset>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs">Modo por defecto<select className="min-h-11 cursor-pointer rounded-md border border-white/10 bg-background px-2" value={config.modo} onChange={(e) => setConfig((c) => ({ ...c, modo: e.target.value as ConfigControlDirecto["modo"] }))}><option value="ensayo">Ensayo · no toca nada</option><option value="guia">Guía</option><option value="fondo">Segundo plano</option><option value="conducir">Conducir</option></select></label>
        <label className="grid gap-1 text-xs">Medio<select className="min-h-11 cursor-pointer rounded-md border border-white/10 bg-background px-2" value={config.medio} onChange={(e) => setConfig((c) => ({ ...c, medio: e.target.value as ConfigControlDirecto["medio"] }))}><option value="auto">Automático · el más directo</option><option value="bluetooth">Bluetooth</option><option value="wifi-direct">Wi-Fi Direct</option><option value="red-local">Red local</option><option value="capa">Capa</option><option value="servidor">Servidor</option></select></label>
        <label className="grid gap-1 text-xs">Pulsar la orbe<select className="min-h-11 cursor-pointer rounded-md border border-white/10 bg-background px-2" value={config.orbe.pulsar} onChange={(e) => setConfig((c) => ({ ...c, orbe: { ...c.orbe, pulsar: e.target.value as ConfigControlDirecto["orbe"]["pulsar"] } }))}><option value="control-directo">Activar control directo</option><option value="chat">Abrir chat</option></select></label>
        <label className="grid gap-1 text-xs">Mantener pulsada la orbe<select className="min-h-11 cursor-pointer rounded-md border border-white/10 bg-background px-2" value={config.orbe.mantener} onChange={(e) => setConfig((c) => ({ ...c, orbe: { ...c.orbe, mantener: e.target.value as ConfigControlDirecto["orbe"]["mantener"] } }))}><option value="menu">Abrir menú</option><option value="control-directo">Activar control directo</option><option value="chat">Abrir chat</option></select></label>
      </div>
      <fieldset className="rounded-lg border border-white/10 p-3"><legend className="px-1 text-xs font-semibold">Destinos permitidos y confirmaciones</legend><div className="grid gap-2">{DESTINOS.map(([destino, etiqueta]) => <div key={destino} className="flex min-h-11 flex-wrap items-center gap-4 rounded-md bg-black/20 px-3">
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="cursor-pointer accent-cyan-300" checked={config.destinosPermitidos.includes(destino)} disabled={config.destinosPermitidos.length === 1 && config.destinosPermitidos.includes(destino)} onChange={(e) => setConfig((c) => ({ ...c, destinosPermitidos: e.target.checked ? [...c.destinosPermitidos, destino] : c.destinosPermitidos.filter((d) => d !== destino) }))} />Permitir {etiqueta}</label>
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="cursor-pointer accent-amber-300" checked={config.confirmaciones[destino] ?? true} onChange={(e) => setConfig((c) => ({ ...c, confirmaciones: { ...c.confirmaciones, [destino]: e.target.checked } }))} />Confirmar acciones irreversibles</label>
        </div>)}</div><div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground"><label className="flex min-h-11 cursor-not-allowed items-center gap-2"><input type="checkbox" checked readOnly disabled />Esc dos veces · siempre activo</label><label className="flex min-h-11 cursor-not-allowed items-center gap-2"><input type="checkbox" checked readOnly disabled />Tu entrada gana · siempre activo</label></div>
      </fieldset>
      <fieldset className="rounded-lg border border-white/10 p-3"><legend className="px-1 text-xs font-semibold">Perfiles de control</legend><div className="grid gap-2 sm:grid-cols-[1fr_auto]"><input aria-label="Nombre del perfil" className="min-h-11 cursor-text rounded-md border border-white/10 bg-background px-3" value={nombre} onChange={(e) => setNombre(e.target.value)} /><div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 cursor-pointer rounded-md bg-cyan-400 px-3 font-medium text-black" onClick={guardar}>Guardar</button><button type="button" className="min-h-11 cursor-pointer rounded-md border border-white/15 px-3" onClick={restaurar}>Restaurar</button><button type="button" className="min-h-11 cursor-pointer rounded-md border border-white/15 px-3" onClick={() => void compartir()}>Compartir</button></div></div>
        <select aria-label="Perfil guardado" className="mt-2 min-h-11 w-full cursor-pointer rounded-md border border-white/10 bg-background px-2" value={id} onChange={(e) => setId(e.target.value)}><option value="">Elige un perfil guardado</option>{perfiles.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]"><textarea aria-label="Perfil compartido" className="min-h-20 cursor-text rounded-md border border-white/10 bg-background p-3" placeholder="Pega aquí un perfil compartido" value={compartido} onChange={(e) => setCompartido(e.target.value)} /><button type="button" className="min-h-11 cursor-pointer self-end rounded-md border border-white/15 px-3" onClick={importar}>Importar</button></div>
        <p role="status" className="mt-2 text-xs text-muted-foreground">{aviso}</p></fieldset>
    </section>
  );
}
