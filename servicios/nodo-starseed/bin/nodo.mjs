#!/usr/bin/env node
// Arranca el servicio público del nodo (systemd: starseed-nodo). `llave` crea una llave nueva y enseña solo su huella.
import { createHash, randomBytes } from "node:crypto";
import { leerConfig } from "../src/config.mjs";
import { montar } from "../src/montar.mjs";

const huella = (l) => createHash("sha256").update(l).digest("hex");
const config = leerConfig();
if (process.argv[2] === "huella") {
  process.stdout.write(`${huella(config.llave)}\n`);
} else if (process.argv[2] === "llave") {
  process.stdout.write(`${randomBytes(32).toString("hex")}\n`);
} else {
  if (!config.id || !config.llave || !config.supabaseUrl) throw new Error("faltan NODO_ID, NODO_LLAVE o SUPABASE_URL");
  const nodo = montar(config);
  await nodo.archivos.limpiar();
  nodo.servidor.listen(config.puerto, config.escucha);
  let vivo = true;
  const bucle = async () => {
    await nodo.latir().catch((e) => process.stderr.write(`latido: ${e.message}\n`));
    if (vivo) setTimeout(bucle, 60_000);
  };
  bucle();
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => {
    vivo = false;
    // Los contenedores siguen encendidos: al volver, el nodo mide lo que estuvieron en marcha.
    nodo.servidor.close(() => { nodo.estado.cerrar(); process.exit(0); });
    nodo.servidor.closeAllConnections();
  });
}
