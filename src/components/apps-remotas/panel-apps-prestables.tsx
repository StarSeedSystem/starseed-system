"use client";
// (UNI1223A) Apps entre mis neuronas: las que puedo usar aquí y corren en otra, y las que este aparato
// deja usar a las demás. Marcar una app no la presta: cada uso se confirma con el aviso del sistema.
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppWindow, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { alCambiarCatalogos, appsPrestables, guardarPrestables } from "@/lib/apps-remotas/catalogo";
import { explicarPrestamo, pedirAppsAbiertas } from "@/lib/apps-remotas/nativo";
import { useAppsRemotas } from "@/lib/apps-remotas/use-apps-remotas";
import { esAppNativa, puenteNativo } from "@/lib/nativa/puente";

const NINGUNA: string[] = [];

export function PanelAppsPrestables() {
  const remotas = useAppsRemotas();
  const marcadas = useSyncExternalStore(alCambiarCatalogos, appsPrestables, () => NINGUNA);
  const [puede, setPuede] = useState(false);
  const [abiertas, setAbiertas] = useState<string[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!esAppNativa()) return;
    let vivo = true;
    // Solo la app de escritorio tiene este comando: en Android y iOS contesta que no existe.
    void puenteNativo().llamar("prestamo_ventana_estado").then((r) => { if (vivo) setPuede(r.ok); });
    return () => { vivo = false; };
  }, []);

  const elegir = async () => {
    setBuscando(true);
    setError(null);
    try {
      setAbiertas(await pedirAppsAbiertas(async (cmd, args) => {
        const r = await puenteNativo().llamar<unknown>(cmd, args);
        if (!r.ok) throw new Error(r.motivo);
        return r.valor;
      }));
    } catch (e) {
      setError(explicarPrestamo(e));
    } finally {
      setBuscando(false);
    }
  };
  const porMarcar = (abiertas ?? []).filter((a) => !marcadas.includes(a));

  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-2">
        <h3 className="font-semibold text-white/85">En tus otras neuronas</h3>
        {remotas.apps.length === 0 ? (
          <p className="text-white/60">Ninguna neurona conectada ofrece apps ahora. Elígelas desde la app de StarSeed OS de tu ordenador, en esta misma página.</p>
        ) : (
          <ul className="space-y-1">
            {remotas.apps.map((a) => (
              <li key={`${a.destino}·${a.nombre}`} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2">
                <AppWindow className="size-4 shrink-0 text-sky-300" aria-hidden />
                <span className="min-w-0 flex-1 truncate" title={`${a.nombre} · ${a.neurona}`}>{a.nombre} <span className="text-white/60">en {a.neurona}</span></span>
                <Button variant="outline" size="sm" className="cursor-pointer bg-transparent text-white hover:bg-white/10 hover:text-white" aria-label={`Abrir ${a.nombre} de ${a.neurona}`} onClick={() => remotas.abrir(a.id, a.destino)}>Abrir</Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {puede && (
        <div className="space-y-2">
          <h3 className="font-semibold text-white/85">De este aparato</h3>
          <p className="text-white/60">Tus otras neuronas podrán pedir la ventana de estas apps. Cada vez saldrá aquí un aviso para que aceptes.</p>
          {marcadas.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {marcadas.map((a) => (
                <li key={a} className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/10 py-1 pl-3 pr-1">
                  <span className="truncate" title={a}>{a}</span>
                  <button type="button" aria-label={`Quitar ${a}`} className="grid size-7 cursor-pointer place-items-center rounded-full hover:bg-white/10" onClick={() => guardarPrestables(marcadas.filter((x) => x !== a))}>
                    <X className="size-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline" size="sm" className="cursor-pointer bg-transparent text-white hover:bg-white/10 hover:text-white" disabled={buscando} onClick={() => void elegir()}>
            {buscando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />} Elegir entre las apps abiertas
          </Button>
          {error && <p role="alert" className="text-amber-300">{error}</p>}
          {abiertas && porMarcar.length === 0 && !error && <p className="text-white/60">No hay más apps abiertas para añadir.</p>}
          {porMarcar.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {porMarcar.map((a) => (
                <li key={a} className="max-w-full">
                  <button type="button" className="inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1 rounded-full border border-dashed border-white/25 px-3 hover:bg-white/10" onClick={() => guardarPrestables([...marcadas, a])}>
                    <Plus className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">{a}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
