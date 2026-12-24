// Une las piezas del nodo. Aparte de `bin/` para poder probarlo entero con un ejecutor y una cartera de mentira.
import { crearVerificador } from "../../puerta-datos/src/jwt.mjs";
import { crearArchivos } from "./archivos.mjs";
import { asegurarCaddy } from "./caddy.mjs";
import { crearCartera } from "./cartera.mjs";
import { crearClienteEjecutor } from "./ejecutor.mjs";
import { abrirEstado } from "./estado.mjs";
import { crearIa } from "./ia.mjs";
import { TARIFA_INICIAL, crearMedidor } from "./medidor.mjs";
import { crearRecursos } from "./recursos.mjs";
import { crearServidor } from "./servidor.mjs";

export function montar(config, piezas = {}) {
  const estado = piezas.estado ?? abrirEstado(`${config.dirEstado}/nodo.sqlite`);
  const cartera = piezas.cartera ?? crearCartera({ supabaseUrl: config.supabaseUrl, supabaseAnon: config.supabaseAnon, id: config.id, llave: config.llave });
  const ejecutor = piezas.ejecutor ?? crearClienteEjecutor(config.socketEjecutor);
  const verificador = piezas.verificador ?? crearVerificador({ supabaseUrl: config.supabaseUrl });
  let precios = { ...TARIFA_INICIAL };
  const tarifa = () => precios;
  let publicado = Promise.resolve();
  const publicar = () => {
    publicado = publicado.then(() => piezas.sinCaddy || asegurarCaddy({ admin: config.caddyAdmin, nombres: [config.host, ...recursos.webs()].filter(Boolean), puerto: config.puerto }))
      .catch((e) => process.stderr.write(`caddy: ${e.message}\n`));
  };
  const recursos = crearRecursos({ config, estado, cartera, ejecutor, tarifa, crearMedidor, ram: piezas.ram, ahora: piezas.ahora, alPublicar: publicar });
  const archivos = crearArchivos({ dir: config.dirAlmacen, estado, ahora: piezas.ahora });
  const ia = crearIa({ ...config.ia, medidor: recursos.medidor, tarifa, fetch: piezas.fetchIa });
  const servidor = crearServidor({ config, estado, recursos, archivos, ia, ejecutor, verificador, tarifa, ahora: piezas.ahora });

  let vuelta = 0;
  async function latir() {
    try {
      // La tarifa cambia con el tiempo: cada latido trae la vigente, y vale solo de ahora en adelante.
      const t = await cartera.latido({ version: 1, oferta: config.oferta, libre: await recursos.libre(), ia: ia.modelos, pais: config.pais });
      const nueva = Object.fromEntries(Object.keys(TARIFA_INICIAL).filter((k) => Number.isFinite(t?.[k]) && t[k] >= 0).map((k) => [k, t[k]]));
      const cambia = Object.keys(nueva).some((k) => nueva[k] !== precios[k]);
      if (cambia) {
        for (const r of estado.recursos()) recursos.medidor.medir(r.id); // lo ya usado, al precio de antes
        precios = { ...precios, ...nueva };
      }
      if (vuelta++ % 30 === 0) await recursos.medidor.conciliar();
    } catch (e) {
      process.stderr.write(`${new Date().toISOString()} cartera: ${e.message}\n`);
    }
    await recursos.latir();
  }
  return { estado, recursos, archivos, servidor, latir, publicar };
}
