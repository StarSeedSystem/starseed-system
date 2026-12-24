// La cartera vive en la base de StarSeed. El nodo se identifica con su propia llave: nunca lleva la clave de servicio.
export class ErrorCartera extends Error {
  /** `definitivo`: la base dijo que no (saldo, límite, permiso). Si es false, no se supo: hay que repetir la MISMA petición. */
  constructor(mensaje, definitivo) {
    super(mensaje);
    this.definitivo = definitivo;
  }
}

export function crearCartera({ supabaseUrl, supabaseAnon, id, llave, fetch: pedir = globalThis.fetch }) {
  async function rpc(nombre, datos = {}) {
    let r, cuerpo;
    try {
      r = await pedir(`${supabaseUrl}/rest/v1/rpc/${nombre}`, {
        method: "POST",
        headers: { apikey: supabaseAnon, "content-type": "application/json" },
        body: JSON.stringify({ p_nodo: id, p_llave: llave, ...datos }),
        signal: AbortSignal.timeout(12_000),
      });
      cuerpo = r.status === 204 ? null : await r.json();
    } catch {
      throw new ErrorCartera("no se pudo hablar con la cartera", false);
    }
    if (r.ok) return cuerpo;
    // P0001 = `raise exception` de las funciones: una respuesta clara. Lo demás (5xx, 429, permisos) no decide nada.
    if (cuerpo?.code === "P0001") throw new ErrorCartera(String(cuerpo.message || "la cartera dijo que no"), true);
    throw new ErrorCartera(cuerpo?.code === "28000" ? "la cartera no reconoce este nodo" : `la cartera respondió ${r.status}`, false);
  }
  return {
    latido: (capacidad) => rpc("nodo_latido", { p_capacidad: capacidad }),
    cuenta: (cuenta) => rpc("nodo_cuenta", { p_cuenta: cuenta }),
    reservar: (cuenta, servicio, cantidad, clave) => rpc("nodo_reservar", { p_cuenta: cuenta, p_servicio: servicio, p_cantidad: cantidad, p_clave: clave }),
    liquidar: (reserva, real) => rpc("nodo_liquidar", { p_reserva: reserva, p_real: real }),
    abiertas: () => rpc("nodo_abiertas"),
  };
}
