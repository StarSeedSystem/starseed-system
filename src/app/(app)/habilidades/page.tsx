"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import AbilitiesHub, { type FiltroTipoArchivo } from "@/components/abilities/abilities-hub";
import { enlaceCanal, nombreDe, refDesdeParametros } from "@/lib/canales/archivo-en-herramienta";
import { esClaseArchivo } from "@/lib/canales/habilidades-por-tipo";
import MediaGenPanel from "@/components/media/media-gen-panel";
import SugerenciasInstalacion from "@/components/imagenes/sugerencias-instalacion";
import { isCapabilityDisabled, setCapabilityDisabled } from "@/ai/astraura/skills";

// Adenda 138 · La habilidad de GENERACIÓN AUDIOVISUAL está ENCENDIDA por defecto
// para toda cuenta desde la web (sin instalar nada, motor gratis Pollinations).
// Aquí se puede apagar y elegir otro servicio (local u online) por neurona o cuenta.
function AudiovisualAbilitySection() {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    setEnabled(!isCapabilityDisabled("av-gen"));
    const on = () => setEnabled(!isCapabilityDisabled("av-gen"));
    window.addEventListener("starseed:capabilities", on);
    return () => window.removeEventListener("starseed:capabilities", on);
  }, []);

  return (
    <section className="mt-8 rounded-xl border border-fuchsia-500/20 bg-fuchsia-950/10 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-col">
          <h2 className="text-lg font-semibold text-fuchsia-50">Generación audiovisual</h2>
          <p className="text-sm text-white/55 mt-0.5">
            Encendida por defecto para tu cuenta: Aurora genera imágenes desde cualquier chat, gratis y sin instalar
            nada (Pollinations). Elige otro servicio —local para más calidad, u online— por neurona o para toda la cuenta.
          </p>
        </div>
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-white/70">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              setCapabilityDisabled("av-gen", !e.target.checked);
              setEnabled(e.target.checked);
            }}
          />
          {enabled ? "Activada para todas" : "Desactivada"}
        </label>
      </div>
      <div className="mt-4 space-y-4">
        <MediaGenPanel />
        <SugerenciasInstalacion />
      </div>
    </section>
  );
}

/** Lee `?tipo=&canal=&ruta=` (dentro de Suspense). Sin `?tipo=` válido el hub es el de siempre. */
function HubConParametros() {
  const q = useSearchParams();
  const tipoParam = q?.get("tipo") ?? null;
  const ref = refDesdeParametros(q);
  const refCanal = ref?.canal;
  const refRuta = ref?.ruta;
  const filtro = useMemo<FiltroTipoArchivo | undefined>(() => {
    if (!esClaseArchivo(tipoParam)) return undefined;
    return refCanal && refRuta
      ? { clase: tipoParam, nombre: nombreDe({ canal: refCanal, ruta: refRuta }), hrefCanal: enlaceCanal({ canal: refCanal, ruta: refRuta }) }
      : { clase: tipoParam };
  }, [tipoParam, refCanal, refRuta]);
  return <AbilitiesHub tipo={filtro} />;
}

export default function HabilidadesPage() {
  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold text-violet-50">Habilidades · Skills · Tools · MCP · Conexiones</h1>
        <p className="text-sm text-white/50 mt-1 mb-6">
          Unifica todas las capacidades de StarSeed en un solo hub y átalas a tus cerebros, lienzos, apps o tu cuenta.
        </p>
        <Suspense fallback={null}>
          <HubConParametros />
        </Suspense>
        <AudiovisualAbilitySection />
      </div>
    </main>
  );
}
