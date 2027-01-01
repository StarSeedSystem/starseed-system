/**
 * Orquestación de «reclamar perfil» (SP12317).
 *
 * Reclamar un perfil escribe en varias tablas y el navegador no tiene una
 * transacción que las abarque. Este módulo ejecuta los pasos en orden, anota
 * qué se aplicó y qué no, y deshace lo que dejaría dos tablas contradiciéndose.
 * Es puro: no conoce Supabase; los pasos los pone `onboarding.ts`.
 *
 * Reintento seguro: los pasos deben ser idempotentes (upsert/update con el
 * valor final), de modo que repetir el claim entero no duplica nada.
 */

/** `omitido`: el paso no procede (p. ej. la dirección es de otra persona); repetir no lo cambia. */
export type ResultadoPaso = { estado: "aplicado" } | { estado: "omitido"; motivo: string };

export interface PasoClaim {
  id: string;
  /** Lanza si falla. */
  ejecutar: () => Promise<ResultadoPaso>;
  /** Si falla, no se ejecuta nada más y el claim no es válido. */
  critico?: boolean;
  /** Solo corre si ese paso quedó aplicado. */
  requiere?: string;
  /** Vuelve al valor anterior. Lanza si no puede. */
  deshacer?: () => Promise<void>;
  /** Pasos ya aplicados que se deshacen si ESTE falla (en orden inverso). */
  siFallaDeshacer?: string[];
}

export interface FalloPaso {
  paso: string;
  error: string;
}

export interface EstadoClaim {
  /** Ningún paso crítico falló. */
  ok: boolean;
  /** No quedó nada pendiente. */
  completo: boolean;
  aplicados: string[];
  omitidos: { paso: string; motivo: string }[];
  /** Fallidos, deshechos o no intentados: lo que arregla un reintento. */
  pendientes: string[];
  deshechos: string[];
  fallos: FalloPaso[];
}

function textoDe(e: unknown): string {
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && m ? m : "Error desconocido";
}

/** Supabase no lanza: devuelve `{ error }`. Esto lo convierte en un fallo del paso. */
export function exigirSinError(r: { error?: unknown } | null | undefined): void {
  if (r?.error) throw new Error(textoDe(r.error));
}

export async function ejecutarClaim(pasos: PasoClaim[]): Promise<EstadoClaim> {
  const aplicados = new Set<string>();
  const omitidos: EstadoClaim["omitidos"] = [];
  const deshechos: string[] = [];
  const fallos: FalloPaso[] = [];
  let ok = true;

  for (const paso of pasos) {
    if (paso.requiere && !aplicados.has(paso.requiere)) {
      // Si lo que requiere se omitió, este tampoco procede; si falló, queda pendiente.
      const previo = omitidos.find((o) => o.paso === paso.requiere);
      if (previo) omitidos.push({ paso: paso.id, motivo: previo.motivo });
      continue;
    }
    try {
      const r = await paso.ejecutar();
      if (r.estado === "aplicado") aplicados.add(paso.id);
      else omitidos.push({ paso: paso.id, motivo: r.motivo });
    } catch (e) {
      fallos.push({ paso: paso.id, error: textoDe(e) });
      for (const id of [...(paso.siFallaDeshacer ?? [])].reverse()) {
        const previo = pasos.find((p) => p.id === id);
        if (!previo?.deshacer || !aplicados.has(id)) continue;
        try {
          await previo.deshacer();
          aplicados.delete(id);
          deshechos.push(id);
        } catch (e2) {
          // Sigue aplicado de verdad: se dice, no se disimula.
          fallos.push({ paso: id, error: `No se pudo deshacer: ${textoDe(e2)}` });
        }
      }
      if (paso.critico) {
        ok = false;
        break;
      }
    }
  }

  const pendientes = pasos
    .map((p) => p.id)
    .filter((id) => !aplicados.has(id) && !omitidos.some((o) => o.paso === id));
  return {
    ok,
    completo: pendientes.length === 0,
    aplicados: [...aplicados],
    omitidos,
    pendientes,
    deshechos,
    fallos,
  };
}
