import { NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { gatherAuroraCapabilitiesForHermes, installCapabilitiesOnNeuron } from "@/lib/aurora/hermione-server";
import { firmaDePeticion } from "@/lib/neurons/firma-puente";

interface CapacidadesNeurona {
  bridge?: { mode?: string } | null;
  hermesInstalled?: boolean;
  servesPersonalities?: unknown;
}

const fallo = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

/** Cuenta de la sesión (cookie o `Authorization: Bearer <access_token>`), o `null` si no hay. */
async function cuentaDeSesion(req: Request): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data: porCookie } = await supabase.auth.getUser();
    if (porCookie.user) return porCookie.user.id;
    const cabecera = req.headers.get("authorization") ?? "";
    if (!cabecera.startsWith("Bearer ")) return null;
    const { data: porToken } = await supabase.auth.getUser(cabecera.slice(7));
    return porToken.user?.id ?? null;
  } catch {
    return null;
  }
}

/** Cliente de servicio: se salta RLS, así que cada consulta de aquí filtra por neurona o por cuenta. */
function clienteDeServicio() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) throw new Error("Falta la configuración de servicio.");
  return createServiceClient(url, clave, { auth: { persistSession: false } });
}

/** Cuenta dueña de la neurona, o `null` si no está registrada. Lanza si no se puede leer. */
async function duenaDeNeurona(neuronId: string): Promise<string | null> {
  const { data, error } = await clienteDeServicio()
    .from("neuron_devices")
    .select("owner")
    .eq("id", neuronId)
    .maybeSingle();
  if (error) throw new Error("No se pudo leer la neurona.");
  return (data as { owner: string } | null)?.owner ?? null;
}

/** Neuronas con Hermes de esa cuenta. Lanza si no se pueden leer. */
async function neuronasConHermes(cuenta: string): Promise<string[]> {
  const { data, error } = await clienteDeServicio()
    .from("neuron_devices")
    .select("id, capabilities")
    .eq("owner", cuenta)
    .limit(50);
  if (error) throw new Error("No se pudieron leer las neuronas.");
  const filas = (data ?? []) as Array<{ id: string; capabilities: CapacidadesNeurona | null }>;
  return filas
    .filter(({ capabilities }) => {
      const { bridge, hermesInstalled, servesPersonalities }: CapacidadesNeurona = capabilities ?? {};
      return (
        bridge?.mode === "external-hermes" ||
        hermesInstalled === true ||
        (Array.isArray(servesPersonalities) && servesPersonalities.includes("hermione"))
      );
    })
    .map((f) => f.id);
}

/**
 * POST /api/neurons/hermione/sync-capabilities
 * Sincroniza las habilidades y conexiones de Aurora con las neuronas que tienen Hermes.
 *   · { neuronId } → solo esa neurona. Con sesión de su cuenta dueña (403 si es de otra), o
 *     con la firma del puente local (`firma-puente.ts`), que solo vale para la neurona que firma.
 *   · sin neuronId → todas las neuronas con Hermes de la cuenta. Siempre con sesión.
 */
export async function POST(req: Request) {
  // Se lee como texto: la firma cubre el cuerpo tal como llegó.
  const cuerpo = await req.text().catch(() => "");
  let neuronId: string | undefined;
  try {
    neuronId = (JSON.parse(cuerpo) as { neuronId?: string } | null)?.neuronId || undefined;
  } catch {
    /* sin cuerpo o sin JSON: equivale a pedir todas */
  }

  const firmada = neuronId !== undefined && firmaDePeticion(req, cuerpo) === neuronId;
  const cuenta = firmada ? null : await cuentaDeSesion(req);
  if (!firmada && !cuenta) return fallo("Necesitas iniciar sesión.", 401);

  try {
    let destinos: string[];
    if (neuronId !== undefined) {
      const duena = await duenaDeNeurona(neuronId);
      if (firmada && !duena) return fallo("La neurona no está registrada.", 404);
      if (!firmada && duena !== cuenta) return fallo("La neurona no pertenece a esta cuenta.", 403);
      destinos = [neuronId];
    } else {
      destinos = cuenta ? await neuronasConHermes(cuenta) : [];
    }
    const capacidades = gatherAuroraCapabilitiesForHermes();
    let updated = 0;
    for (const id of destinos) if (await installCapabilitiesOnNeuron(id, capacidades)) updated++;
    return NextResponse.json({ ok: neuronId === undefined || updated === 1, updated });
  } catch {
    return fallo("No se pudieron sincronizar las capacidades. Inténtalo de nuevo.", 503);
  }
}
