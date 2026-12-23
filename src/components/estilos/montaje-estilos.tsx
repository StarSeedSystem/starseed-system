"use client";

/** Escucha `abrirEstilos()` y carga la ventana solo cuando alguien la pide (EST1222B). */

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { EVENTO_ABRIR_ESTILOS, type PestanaEstilos } from "./abrir-estilos";

const GaleriaEstilos = dynamic(() => import("./galeria-estilos").then((m) => m.GaleriaEstilos), { ssr: false });

export function MontajeEstilos() {
  const [pedido, setPedido] = useState<{ pestana: PestanaEstilos; n: number } | null>(null);
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    const abrir = (e: Event) => {
      const pestana = (e as CustomEvent<{ pestana: PestanaEstilos }>).detail.pestana;
      setPedido((p) => ({ pestana, n: (p?.n ?? 0) + 1 }));
      setAbierto(true);
    };
    window.addEventListener(EVENTO_ABRIR_ESTILOS, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_ESTILOS, abrir);
  }, []);
  return pedido ? <GaleriaEstilos key={pedido.n} inicial={pedido.pestana} abierto={abierto} alCerrar={() => setAbierto(false)} /> : null;
}
