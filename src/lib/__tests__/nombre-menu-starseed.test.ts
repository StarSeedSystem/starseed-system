import { describe, it, expect } from "vitest";
import * as fs from "node:fs/promises";
import * as path from "node:path";

// Archivos o carpetas que NO deben contener los términos prohibidos
const directorios = ["src"];
const terminosProhibidos = [
  /menú trinity/i,
  /menú trinidad/i,
  /botón trinity/i,
  /dock trinity/i,
  /trinity táctil/i
];

async function buscarArchivos(dir: string): Promise<string[]> {
  let resultados: string[] = [];
  const items = await fs.readdir(dir, { withFileTypes: true });
  for (const item of items) {
    const fullPath = path.join(dir, item.name);
    if (item.isDirectory()) {
      if (item.name !== "node_modules" && item.name !== ".git" && item.name !== "__tests__") {
        resultados = resultados.concat(await buscarArchivos(fullPath));
      }
    } else if (item.name.endsWith(".ts") || item.name.endsWith(".tsx") || item.name.endsWith(".json") || item.name.endsWith(".css")) {
      resultados.push(fullPath);
    }
  }
  return resultados;
}

describe("nombre del menú StarSeed", () => {
  it("no debe contener nombres obsoletos del menú", async () => {
    const archivos = await buscarArchivos("src");
    for (const archivo of archivos) {
      const contenido = await fs.readFile(archivo, "utf-8");
      for (const termino of terminosProhibidos) {
        expect(contenido, `Archivo ${archivo} contiene término prohibido: ${termino}`).not.toMatch(termino);
      }
    }
  });
});
