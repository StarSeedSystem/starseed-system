/**
 * Dónde se puede usar de verdad (Maggasukha, 24-12-2026): completo en las versiones de prueba, «Próximamente» en las
 * oficiales. En la web decide solo la cuenta: únicamente las de `semillas_pruebas` lo ven encendido.
 */
import { esVersionDePrueba } from "@/lib/actualizaciones/canal-pruebas";
import { leerVersionNativa } from "@/lib/nativa/info-neurona";
import { esAppNativa } from "@/lib/nativa/puente";

/** PURA. Una app instalada cuya versión no se sabe cuenta como oficial. */
export const esOficial = (nativa: boolean, version: string | null): boolean => nativa && !esVersionDePrueba(version);

export async function enAppOficial(): Promise<boolean> {
  if (!esAppNativa()) return false;
  return esOficial(true, (await leerVersionNativa().catch(() => null))?.version ?? null);
}
