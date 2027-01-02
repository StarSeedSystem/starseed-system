"use client";
/**
 * «Rig automático»: esqueleto y pesos para un modelo 3D que ya tienes, con UniRig (MIT) en el taller 3D.
 * Contrato: architecture/astraura-avatares-3d.md §4. Al abrirlo pregunta al taller de este equipo qué puede;
 * si no puede, dice por qué y qué otra neurona sí tiene la GPU. La malla no se remalla (se conservan forma y
 * texturas) y el original no se toca: el resultado entra en la Biblioteca como modelo nuevo con su procedencia.
 */
import { useEffect, useId, useRef, useState } from "react";
import type { PlanAvatar } from "@/lib/avatares/adn/canalizacion";
import type { NeuronaTaller } from "@/lib/avatares/adaptadores/reparto-taller";
import { consultarCapacidades, ejecutarEnTaller, subirResultado, type ConexionTaller } from "@/lib/avatares/adaptadores/taller-cliente";
import type { Dependencias3D } from "@/lib/avatares/adaptadores/use-generar-3d";
import { gigasDeLosModelos, nombreDeModelo, otraNeurona, planDeRig } from "@/lib/avatares/rig-automatico";
import { useSavedLibrary } from "@/lib/library-store";
import { avisarOrbe } from "@/lib/protomolecula/orbe4d/eventos";
import { dependenciasDelOs, neuronasDelRegistro } from "./generar-3d";

/** El servidor del OS pone el token de verdad (`/api/avatares/taller`): el navegador nunca lo ve. */
const CONEXION: ConexionTaller = { url: "/api/avatares/taller", token: "lo-pone-el-servidor" };
const MAX_BYTES = 64 * 1024 * 1024;

export interface RigAutomaticoProps {
  conexion?: ConexionTaller;
  guardar?: Dependencias3D["guardar"];
  leerNeuronas?: () => Promise<readonly NeuronaTaller[] | null>;
  medirModelos?: () => Promise<number | null>;
}
type Aqui = { fase: "mirando" } | { fase: "puede"; plan: PlanAvatar; gigas: number | null } | { fase: "no"; motivo: string; otra: string };
type Trabajo = { fase: "nada" } | { fase: "va"; etapa: string } | { fase: "hecho" | "error"; texto: string };

export function RigAutomatico({ conexion = CONEXION, guardar, leerNeuronas = neuronasDelRegistro, medirModelos = gigasDeLosModelos }: RigAutomaticoProps) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [aqui, setAqui] = useState<Aqui>({ fase: "mirando" });
  const [modelo, setModelo] = useState<{ blob: Blob; nombre: string } | null>(null);
  const eleccion = useRef(0); // cada modelo elegido anula la descarga anterior
  const [t, setT] = useState<Trabajo>({ fase: "nada" });
  const modelos = useSavedLibrary().items.filter((r) => r.kind === "modelo-3d" && r.url);
  const ocupado = t.fase === "va";

  useEffect(() => { if (window.location.hash === "#rig-automatico") setAbierto(true); }, []);
  useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    setAqui({ fase: "mirando" });
    void (async () => {
      const caps = await consultarCapacidades(conexion);
      const plan = caps.ok ? planDeRig(caps.valor) : null, paso = plan?.pasos.find((p) => p.etapa === "riggear");
      const nuevo: Aqui = plan && paso?.motor ? { fase: "puede", plan, gigas: await medirModelos() }
        : { fase: "no", motivo: caps.ok ? paso?.descartes.join(" ") || "El taller de este equipo no puede poner esqueletos." : caps.motivo, otra: otraNeurona(await leerNeuronas()) };
      if (vivo) setAqui(nuevo);
    })();
    return () => { vivo = false; };
  }, [abierto, conexion, leerNeuronas, medirModelos]);

  const deBiblioteca = async (url: string, titulo: string) => {
    const turno = ++eleccion.current;
    setModelo(null);
    setT({ fase: "nada" });
    let nombre: string | null = null, blob: Blob | null = null;
    try {
      const r = await fetch(url);
      if (r.ok) { blob = await r.blob(); nombre = nombreDeModelo(titulo, url, new Uint8Array(await blob.slice(0, 18).arrayBuffer())); }
    } catch { blob = null; }
    if (turno !== eleccion.current) return; // mientras bajaba se eligió otro
    if (blob && nombre) setModelo({ blob, nombre });
    else setT({ fase: "error", texto: blob ? "Ese modelo no es GLB, OBJ ni FBX: el taller no puede leerlo." : "No se pudo leer ese modelo de tu Biblioteca." });
  };
  const riggear = async () => {
    if (!modelo || aqui.fase !== "puede" || ocupado) return;
    if (modelo.blob.size > MAX_BYTES) return setT({ fase: "error", texto: "El modelo pasa de 64 MB, el máximo del taller." });
    setT({ fase: "va", etapa: "Enviando el modelo al taller…" });
    try {
      const r = await ejecutarEnTaller(conexion, aqui.plan, { nombre: modelo.nombre, bytes: new Uint8Array(await modelo.blob.arrayBuffer()) },
        { progreso: (_pct, etapa) => setT({ fase: "va", etapa }) });
      if (!r.ok) return setT({ fase: "error", texto: r.motivo });
      const titulo = `${modelo.nombre.replace(/\.[^.]+$/, "")} (con esqueleto)`;
      const g = await subirResultado(r, { titulo, destino: "avatar", region: null, comercial: false }, guardar ?? dependenciasDelOs().guardar);
      if (!g.ok) return setT({ fase: "error", texto: `El esqueleto salió bien, pero no se pudo guardar: ${g.motivo}` });
      avisarOrbe({ estado: "transformar", modelo: r.glb, titulo });
      setT({ fase: "hecho", texto: `«${titulo}» está en tu Biblioteca, listo para animar.${g.aviso ? ` ${g.aviso}` : ""}` });
    } catch (e) { setT({ fase: "error", texto: `Falló el rig automático: ${e instanceof Error ? e.message : "error desconocido"}.` }); }
  };

  const boton = "cursor-pointer rounded-xl border px-3 py-2 text-sm transition-colors duration-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";
  if (!abierto) return <button type="button" className={boton} onClick={() => setAbierto(true)}>Rig automático</button>;
  return (
    <section aria-labelledby={`${id}-t`} className="rounded-2xl border p-4 text-sm">
      <h2 id={`${id}-t`} className="text-lg font-semibold">Rig automático</h2>
      <p className="text-white/70">Pone esqueleto a un modelo 3D (persona, animal u objeto) para poder animarlo. Tu original no cambia.</p>
      {aqui.fase === "mirando" && <p role="status" className="mt-3">Mirando si este equipo puede…</p>}
      {aqui.fase === "no" && <div role="status" className="mt-3 text-amber-300"><p>{aqui.motivo}</p><p>{aqui.otra}</p></div>}
      {aqui.fase === "puede" && (
        <fieldset disabled={ocupado} className="mt-3 space-y-2">
          <label className="block">Modelo de este aparato (GLB, OBJ o FBX, hasta 64 MB)
            <input type="file" accept=".glb,.obj,.fbx" className="mt-1 block cursor-pointer" onChange={(e) => { const f = e.target.files?.[0]; if (f) { eleccion.current++; setModelo({ blob: f, nombre: f.name }); setT({ fase: "nada" }); } }} />
          </label>
          {modelos.length > 0 && (
            <label className="block">O de tu Biblioteca
              <select defaultValue="" className="mt-1 block cursor-pointer rounded border bg-transparent" onChange={(e) => { const r = modelos.find((x) => x.id === e.target.value); if (r?.url) void deBiblioteca(r.url, r.title); }}>
                <option value="" disabled>Elige un modelo…</option>
                {modelos.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </label>
          )}
          {modelo && <p className="text-white/70">Elegido: {modelo.nombre}</p>}
          <p className="text-white/70">La primera vez, este equipo descarga los modelos de UniRig desde Hugging Face: {aqui.gigas ? `unos ${aqui.gigas.toFixed(1).replace(".", ",")} GB` : "no se pudo consultar cuánto ocupan"}.</p>
          <button type="button" disabled={!modelo} className={boton} onClick={() => void riggear()}>Poner esqueleto</button>
        </fieldset>
      )}
      <div role="status" aria-live="polite" className="mt-3">
        {t.fase === "va" && <p>{t.etapa} Puede tardar varios minutos: deja esta página abierta.</p>}
        {t.fase === "error" && <p className="text-amber-300">{t.texto}</p>}
        {t.fase === "hecho" && <p className="text-emerald-300">{t.texto}</p>}
      </div>
      <button type="button" disabled={ocupado} className={`${boton} mt-3`} onClick={() => setAbierto(false)}>Cerrar</button>
    </section>
  );
}
