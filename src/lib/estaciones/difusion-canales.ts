export type Banda = "fm" | "am" | "tv-vhf-bajo" | "tv-vhf-alto" | "tv-uhf";

export const BANDAS: Record<Banda, { desdeKhz: number; hastaKhz: number; pasoKhz: number; anchoKhz: number; nombre: string }> = {
  fm: { desdeKhz: 87_500, hastaKhz: 108_000, pasoKhz: 100, anchoKhz: 200, nombre: "FM" },
  am: { desdeKhz: 530, hastaKhz: 1_700, pasoKhz: 10, anchoKhz: 10, nombre: "AM" },
  "tv-vhf-bajo": { desdeKhz: 54_000, hastaKhz: 88_000, pasoKhz: 6_000, anchoKhz: 6_000, nombre: "TV VHF bajo" },
  "tv-vhf-alto": { desdeKhz: 174_000, hastaKhz: 216_000, pasoKhz: 6_000, anchoKhz: 6_000, nombre: "TV VHF alto" },
  "tv-uhf": { desdeKhz: 470_000, hastaKhz: 608_000, pasoKhz: 6_000, anchoKhz: 6_000, nombre: "TV UHF" },
};

export function canalDeFrecuencia(banda: Banda, khz: number): { canal: number; centroKhz: number; etiqueta: string } | null {
  const def = BANDAS[banda];
  if (khz < def.desdeKhz || khz > def.hastaKhz) {
    return null;
  }

  let canal: number;
  let centroKhz: number;

  switch (banda) {
    case "fm": {
      const indice = Math.round((khz - def.desdeKhz) / def.pasoKhz);
      centroKhz = def.desdeKhz + indice * def.pasoKhz;
      if (centroKhz < def.desdeKhz || centroKhz > def.hastaKhz) return null;
      canal = indice;
      return { canal, centroKhz, etiqueta: etiquetaFrecuencia(centroKhz) };
    }
    case "am": {
      const indice = Math.round((khz - def.desdeKhz) / def.pasoKhz);
      centroKhz = def.desdeKhz + indice * def.pasoKhz;
      if (centroKhz < def.desdeKhz || centroKhz > def.hastaKhz) return null;
      canal = centroKhz;
      return { canal, centroKhz, etiqueta: etiquetaFrecuencia(centroKhz) };
    }
    case "tv-vhf-bajo": {
      const centrosVhfBajo = [57_000, 63_000, 69_000, 79_000, 85_000];
      const canalesVhfBajo = [2, 3, 4, 5, 6];
      let mejorIdx = -1;
      let mejorDist = Infinity;
      for (let i = 0; i < centrosVhfBajo.length; i++) {
        const dist = Math.abs(khz - centrosVhfBajo[i]);
        if (dist < mejorDist) {
          mejorDist = dist;
          mejorIdx = i;
        }
      }
      if (mejorIdx === -1) return null;
      centroKhz = centrosVhfBajo[mejorIdx];
      canal = canalesVhfBajo[mejorIdx];
      return { canal, centroKhz, etiqueta: `Canal ${canal}` };
    }
    case "tv-vhf-alto": {
      const canalesVhfAlto = [7, 8, 9, 10, 11, 12, 13];
      const centroBase = 177_000;
      const indice = Math.round((khz - centroBase) / def.pasoKhz);
      const canalNum = 7 + indice;
      if (canalNum < 7 || canalNum > 13) return null;
      centroKhz = centroBase + indice * def.pasoKhz;
      if (centroKhz < def.desdeKhz || centroKhz > def.hastaKhz) return null;
      canal = canalNum;
      return { canal, centroKhz, etiqueta: `Canal ${canal}` };
    }
    case "tv-uhf": {
      const centroBase = 473_000;
      const indice = Math.round((khz - centroBase) / def.pasoKhz);
      const canalNum = 14 + indice;
      if (canalNum < 14 || canalNum > 36) return null;
      centroKhz = centroBase + indice * def.pasoKhz;
      if (centroKhz < def.desdeKhz || centroKhz > def.hastaKhz) return null;
      canal = canalNum;
      return { canal, centroKhz, etiqueta: `Canal ${canal}` };
    }
  }
}

export function frecuenciaDeCanal(banda: Banda, canal: number): number | null {
  const def = BANDAS[banda];

  switch (banda) {
    case "fm": {
      if (canal < 0) return null;
      const centroKhz = def.desdeKhz + canal * def.pasoKhz;
      if (centroKhz > def.hastaKhz) return null;
      return centroKhz;
    }
    case "am": {
      if (canal < def.desdeKhz || canal > def.hastaKhz) return null;
      if ((canal - def.desdeKhz) % def.pasoKhz !== 0) return null;
      return canal;
    }
    case "tv-vhf-bajo": {
      const canalesVhfBajo = [2, 3, 4, 5, 6];
      const centrosVhfBajo = [57_000, 63_000, 69_000, 79_000, 85_000];
      const idx = canalesVhfBajo.indexOf(canal);
      if (idx === -1) return null;
      return centrosVhfBajo[idx];
    }
    case "tv-vhf-alto": {
      if (canal < 7 || canal > 13) return null;
      return 177_000 + (canal - 7) * def.pasoKhz;
    }
    case "tv-uhf": {
      if (canal < 14 || canal > 36) return null;
      return 473_000 + (canal - 14) * def.pasoKhz;
    }
  }
}

export function bandaDeFrecuencia(khz: number): Banda | null {
  for (const [banda, def] of Object.entries(BANDAS) as [Banda, typeof BANDAS[Banda]][]) {
    if (khz >= def.desdeKhz && khz <= def.hastaKhz) {
      return banda;
    }
  }
  return null;
}

export function canalesEnRango(banda: Banda, desdeKhz: number, hastaKhz: number, max = 200): number[] {
  const def = BANDAS[banda];
  const inicio = Math.max(desdeKhz, def.desdeKhz);
  const fin = Math.min(hastaKhz, def.hastaKhz);
  if (inicio > fin) return [];

  const resultados: number[] = [];

  switch (banda) {
    case "fm": {
      const primerIndice = Math.ceil((inicio - def.desdeKhz) / def.pasoKhz);
      for (let i = primerIndice; i < primerIndice + max; i++) {
        const centro = def.desdeKhz + i * def.pasoKhz;
        if (centro > fin) break;
        resultados.push(centro);
      }
      break;
    }
    case "am": {
      const primerIndice = Math.ceil((inicio - def.desdeKhz) / def.pasoKhz);
      for (let i = primerIndice; i < primerIndice + max; i++) {
        const centro = def.desdeKhz + i * def.pasoKhz;
        if (centro > fin) break;
        resultados.push(centro);
      }
      break;
    }
    case "tv-vhf-bajo": {
      const centrosVhfBajo = [57_000, 63_000, 69_000, 79_000, 85_000];
      for (const centro of centrosVhfBajo) {
        if (centro >= inicio && centro <= fin) {
          resultados.push(centro);
        }
      }
      break;
    }
    case "tv-vhf-alto": {
      for (let canal = 7; canal <= 13; canal++) {
        const centro = 177_000 + (canal - 7) * def.pasoKhz;
        if (centro >= inicio && centro <= fin) {
          resultados.push(centro);
        }
      }
      break;
    }
    case "tv-uhf": {
      for (let canal = 14; canal <= 36; canal++) {
        const centro = 473_000 + (canal - 14) * def.pasoKhz;
        if (centro >= inicio && centro <= fin) {
          resultados.push(centro);
        }
      }
      break;
    }
  }

  return resultados.slice(0, max);
}

export function etiquetaFrecuencia(khz: number): string {
  if (khz >= 10_000) {
    const mhz = khz / 1_000;
    return mhz.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " MHz";
  }
  return khz.toLocaleString("es-ES") + " kHz";
}