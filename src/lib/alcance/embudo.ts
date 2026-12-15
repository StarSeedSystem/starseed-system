export interface Etapa {
  id: string;
  nombre: string;
}

export interface EtapaConCantidad extends Etapa {
  cantidad: number;
  porcentajeDelTotal: number;
  conversionDesdeAnterior: number | null;
}

export interface LaterConCantidad {
  id: string;
  nombre: string;
  cantidad: number;
}

export interface ResultadoEmbudo {
  etapas: EtapaConCantidad[];
  laterales: LaterConCantidad[];
  total: number;
  texto: string;
}

export interface ProximosEntrada {
  id: string;
  estado: string;
  fechaToca?: string;
}

const ETAPAS: Etapa[] = [
  { id: "descubierto", nombre: "descubridor" },
  { id: "investigado", nombre: "investigador" },
  { id: "prospecto", nombre: "prospectante" },
  { id: "borrador", nombre: "borrador" },
  { id: "aprobado", nombre: "aprobador" },
  { id: "enviado", nombre: "enviador" },
  { id: "respondio", nombre: "receptor" },
  { id: "en conversacion", nombre: "conversador" },
  { id: "colabora", nombre: "colaboran" },
];

const LATERALES: Etapa[] = [
  { id: "en pausa", nombre: "En pausa" },
  { id: "no interesa", nombre: "No interesa" },
  { id: "baja", nombre: "Baja" },
];

function esNumeroValido(v: unknown): v is number {
  return typeof v === "number" && !isNaN(v) && v >= 0;
}

export function construirEmbudo(
  resumen: { total?: number; por_estado?: Record<string, number> } | null | undefined
): ResultadoEmbudo {
  const totalBruto = esNumeroValido(resumen?.total) ? resumen.total : 0;
  const porEstado = resumen?.por_estado ?? {};
  
  const etapas: EtapaConCantidad[] = [];
  let anterior: number | null = null;
  
  for (const etapa of ETAPAS) {
    const raw = porEstado[etapa.id];
    const cantidad = esNumeroValido(raw) ? raw : 0;
    const porcentajeDelTotal = totalBruto > 0 ? Math.floor((cantidad / totalBruto) * 100) : 0;
    const conversion = anterior !== null && anterior > 0 ? Math.floor((cantidad / anterior) * 100) : null;
    
    etapas.push({
      id: etapa.id,
      nombre: etapa.nombre,
      cantidad,
      porcentajeDelTotal,
      conversionDesdeAnterior: conversion,
    });
    anterior = cantidad;
  }
  
  const laterales: LaterConCantidad[] = LATERALES.map(lat => {
    const raw = porEstado[lat.id];
    return {
      id: lat.id,
      nombre: lat.nombre,
      cantidad: esNumeroValido(raw) ? raw : 0,
    };
  });
  
  const total = totalBruto;
  const ultimaEtapa = etapas[etapas.length - 1];
  const texto = total === 0
    ? "Todavía no hay contactos en seguimiento."
    : `${total} personas en seguimiento; ${ultimaEtapa.cantidad} ya ${ultimaEtapa.nombre}.`;
  
  return { etapas, laterales, total, texto };
}

export function hoyToca(
  proximos: ProximosEntrada[],
  hoy: string,
  limite = 5
): ProximosEntrada[] {
  const vencidos = proximos.filter(p => p.fechaToca && p.fechaToca <= hoy);
  vencidos.sort((a, b) => {
    if (a.fechaToca !== b.fechaToca) {
      return (a.fechaToca || "").localeCompare(b.fechaToca || "");
    }
    return a.id.localeCompare(b.id);
  });
  return vencidos.slice(0, limite);
}