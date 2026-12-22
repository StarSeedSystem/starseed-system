"use client";

import { useState, useEffect } from "react";

const TIEMPO_LECTURA = 3000;

export function AvisoCompania() {
  const [mostrar, setMostrar] = useState(true);
  const [aceptado, setAceptado] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setMostrar(false), TIEMPO_LECTURA);
    return () => clearTimeout(id);
  }, [mostrar]);

  if (!mostrar) return null;

  return (
    <section
      aria-label="Aviso de compartir conexión"
      className="rounded-xl border border-amber-400/25 bg-amber-500/[0.06] p-4 shadow-lg"
    >
      <h3 className="text-[13px] font-semibold text-amber-400 mb-2">
        ⚠️ Aviso de compartir conexión
      </h3>
      <p className="text-[11px] text-amber-300 mb-4">
        Al compartir tu conexión con la malla pública, ten en cuenta que tu proveedor de
        internet puede prohibir o restringir el compartir o revender la conexión. Revisa
        tu contrato con la compañía.
      </p>
      <p className="text-[11px] text-amber-300 mb-4">
        StarSeed no cobra ni revende tu conexión; solo permite compartir el acceso excedente
        con dispositivos vecinos en la malla, de forma gratuita y voluntaria.
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => {
            setAceptado(true);
            setMostrar(false);
          }}
          className="rounded-xl border border-amber-400 px-4 py-2 text-[11px] font-medium text-amber-200 transition-colors duration-200 cursor-pointer hover:border-amber-300"
        >
          Acepto y continuo
        </button>
        <button
          type="button"
          onClick={() => setMostrar(false)}
          className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-[11px] text-white/60 transition-colors duration-200 cursor-pointer hover:border-white/20"
        >
          No compartir
        </button>
      </div>
    </section>
  );
}