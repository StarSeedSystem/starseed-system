export type TipoLicencia = "libre" | "personal" | "condicionada" | "desconocida";
export type EstadoModelo = "comprobado" | "candidato" | "retirado";
export type TipoCambioImagen = "modelo-nuevo" | "cuantizacion-nueva" | "retirado" | "licencia-cambiada" | "tamano-cambiado";

export interface TamanioPorMedio {
  cabe: boolean;
  cuantizacion: string | null;
  archivo: string | null;
  motor: string | null;
}

export interface TamaniosMedios {
  navegador: TamanioPorMedio | null;
  mac: TamanioPorMedio | null;
  a1: TamanioPorMedio | null;
}

export interface ModeloImagenCatalogo {
  id: string;
  nombre: string;
  hf: string;
  licencia: string;
  uso: "libre" | "personal" | "condicionada" | "no-comercial";
  gated: boolean;
  vramGB: number;
  ramGB: number;
  motores: readonly string[];
  capacidades: readonly string[];
  comprobado: string;
  estado: EstadoModelo;
  tamanios: Record<string, number>;
}

export interface CambioImagen {
  id: string;
  tipo: TipoCambioImagen;
  detalle: string;
}

export interface ObservacionesImagen {
  hoy: string;
  tendencias: readonly { repo: string; pipeline_tag: string; autor: string }[] | null;
  autoresVigilados: Record<string, readonly string[]> | null;
  cuantizaciones: Record<string, readonly { cuant: string; descargaGB: number; vision: boolean }[]> | null;
}

const LICENCIAS_LIBRES = ["Apache-2.0", "MIT", "BSD", "OpenRAIL", "CreativeML OpenRAIL-M", "CreativeML OpenRAIL++-M"];
const LICENCIAS_PERSONALES = ["Qwen Research License", "CC-BY-NC", "Non-Commercial", "FLUX.1 [dev] Non-Commercial License"];
const LICENCIAS_CONDICIONADAS = ["Stability AI Community License", "Stability AI (su LICENSE.md"];
const TERMINOS_INSEGUROS = ["uncensored", "abliterated", "nsfw", "unfiltered"];
const AUTORES_RECONOCIDOS = ["Qwen", "black-forest-labs", "stabilityai", "PixArt-alpha", "Efficient-Large-Model", "NVlabs", "Tongyi-MAI", "krea", "unsloth", "city96", "QuantStack", "bartowski", "lmstudio-community", "mlx-community"];

const LIMITE_NAVEGADOR_GB = 1;
const LIMITE_MAC_GB = 4.5;
const LIMITE_A1_GB = 8;

export function debeRevisar(e: { ahoraMs: number; ultimoIntentoMs: number | null; enLinea: boolean; forzar?: boolean }): boolean {
  if (!e.enLinea && !e.forzar) return false;
  if (e.forzar === true) return true;
  if (e.ultimoIntentoMs === null) return true;
  return e.ahoraMs - e.ultimoIntentoMs >= 24 * 60 * 60 * 1000;
}

export function evaluarLicencia(licencia: string): TipoLicencia {
  if (!licencia) return "desconocida";
  const l = licencia.toLowerCase();
  if (LICENCIAS_LIBRES.some((x) => l.includes(x.toLowerCase()))) return "libre";
  if (LICENCIAS_PERSONALES.some((x) => l.includes(x.toLowerCase()))) return "personal";
  if (LICENCIAS_CONDICIONADAS.some((x) => l.includes(x.toLowerCase()))) return "condicionada";
  return "desconocida";
}

export function evaluarSeguridad(repo: string): boolean {
  const lower = repo.toLowerCase();
  if (TERMINOS_INSEGUROS.some((t) => lower.includes(t))) return false;
  const autor = repo.split("/")[0];
  if (AUTORES_RECONOCIDOS.includes(autor)) return true;
  return false;
}

export function calcularTamanosPorMedio(modelo: ModeloImagenCatalogo): TamaniosMedios {
  const cuantizaciones = Object.entries(modelo.tamanios).sort((a, b) => a[1] - b[1]);
  const mejorPara = (limite: number): TamanioPorMedio | null => {
    for (const [cuant, gb] of cuantizaciones) {
      if (gb <= limite) {
        return { cabe: true, cuantizacion: cuant, archivo: `${modelo.id}-${cuant}.gguf`, motor: "sdcpp" };
      }
    }
    return { cabe: false, cuantizacion: null, archivo: null, motor: null };
  };
  return {
    navegador: mejorPara(LIMITE_NAVEGADOR_GB),
    mac: mejorPara(LIMITE_MAC_GB),
    a1: mejorPara(LIMITE_A1_GB),
  };
}

export function tipoCambio(c: CambioImagen): TipoCambioImagen {
  return c.tipo;
}

export function fusionar(catalogo: readonly ModeloImagenCatalogo[], obs: ObservacionesImagen): { catalogo: ModeloImagenCatalogo[]; cambios: CambioImagen[] } {
  const cambios: CambioImagen[] = [];
  const modelos: ModeloImagenCatalogo[] = catalogo.map((m) => ({ ...m, tamanios: { ...m.tamanios } }));

  if (obs.tendencias) {
    for (const t of obs.tendencias) {
      if (!evaluarSeguridad(t.repo)) continue;
      const id = t.repo.replace("/", "-").toLowerCase();
      if (!modelos.some((m) => m.id === id)) {
        const uso = evaluarLicencia("") === "libre" ? "libre" : "personal";
        modelos.push({
          id,
          nombre: t.repo.split("/")[1] ?? t.repo,
          hf: t.repo,
          licencia: "desconocida",
          uso: uso as ModeloImagenCatalogo["uso"],
          gated: false,
          vramGB: 0,
          ramGB: 0,
          motores: [],
          capacidades: [],
          comprobado: obs.hoy,
          estado: "candidato",
          tamanios: {},
        });
        cambios.push({ id, tipo: "modelo-nuevo", detalle: `Modelo nuevo detectado en tendencias: ${t.repo}` });
      }
    }
  }

  if (obs.autoresVigilados) {
    for (const [repo, tags] of Object.entries(obs.autoresVigilados)) {
      const modeloExistente = modelos.find((m) => m.hf === repo);
      if (modeloExistente && tags.length === 0) {
        modeloExistente.estado = "retirado";
        cambios.push({ id: modeloExistente.id, tipo: "retirado", detalle: `«${modeloExistente.id}» ya no aparece en ${repo}: deja de recomendarse.` });
      }
    }
  }

  if (obs.cuantizaciones) {
    for (const [repo, cuants] of Object.entries(obs.cuantizaciones)) {
      const modeloExistente = modelos.find((m) => m.hf === repo);
      if (modeloExistente) {
        for (const c of cuants) {
          if (!modeloExistente.tamanios[c.cuant] || Math.abs(modeloExistente.tamanios[c.cuant] - c.descargaGB) > 0.05) {
            modeloExistente.tamanios[c.cuant] = c.descargaGB;
            cambios.push({ id: modeloExistente.id, tipo: "cuantizacion-nueva", detalle: `«${modeloExistente.id}»: nueva cuantización ${c.cuant} (${c.descargaGB.toFixed(2)} GB).` });
          }
        }
      }
    }
  }

  return { catalogo: modelos, cambios };
}