"use client";

// Abre la ventana del Linux integrado desde código (la usa `abrirConForma`), sin pasar por el layout raíz.

import { createRoot } from "react-dom/client";
import type { ArchivoCompat, ResultadoAbrir } from "@/lib/compat/tipos";
import { puenteNativo } from "@/lib/nativa/puente";
import { VentanaLinux } from "./ventana-linux";

/** Lee el archivo: del Blob o, en la app, de su ruta (si está en una carpeta que la app puede leer). */
async function datosDe(a: ArchivoCompat): Promise<Uint8Array | null> {
  if (a.blob) return new Uint8Array(await a.blob.arrayBuffer());
  if (!a.ruta) return null;
  const r = await puenteNativo().llamar<ArrayBuffer | number[]>("plugin:fs|read_file", { path: a.ruta });
  return r.ok ? new Uint8Array(r.valor) : null;
}

export async function abrirVentanaLinux(archivo: ArchivoCompat): Promise<ResultadoAbrir> {
  const datos = await datosDe(archivo);
  if (!datos) return { ok: false, motivo: "StarSeed OS no pudo leer el archivo. Elígelo desde la página «Programas de otros sistemas»." };
  return new Promise((resolver) => {
    const caja = document.createElement("div");
    document.body.appendChild(caja);
    const raiz = createRoot(caja);
    raiz.render(
      <VentanaLinux
        nombre={archivo.nombre}
        datos={datos}
        alCerrar={(r) => {
          raiz.unmount();
          caja.remove();
          resolver(r);
        }}
      />,
    );
  });
}
