import { describe, it, expect } from "vitest";
import { plantillaRefine, type OpcionesPlantillaRefine } from "../plantilla-refine";
import { languageForPath } from "../appgen";

<<<<<<< HEAD
/** Datos de entrada de ejemplo: dos recursos con campos acordes al contrato. */
=======
>>>>>>> f943dbbad (salvavidas · DSN1025H-d1b: trabajo del agente antes de las puertas (tsc / vitest))
function datosEjemplo(): OpcionesPlantillaRefine {
  return {
    nombre: "Panel de Datos Áureo",
    recursos: [
      { nombre: "clientes", campos: ["nombre", "email", "total"] },
      { nombre: "pedidos", campos: ["fecha", "importe"] },
    ],
  };
}

<<<<<<< HEAD
const GENERADOS = plantillaRefine(datosEjemplo());

/** Devuelve el contenido del archivo pedido; falla si la plantilla no lo trae. */
function buscar(archivos: { path: string; content: string }[], ruta: string): string {
  const archivo = archivos.find((o) => o.path === ruta);
=======
function buscar(archivos: { path: string; content: string }[], ruta: string): string {
  const archivo = archivos.find((a) => a.path === ruta);
>>>>>>> f943dbbad (salvavidas · DSN1025H-d1b: trabajo del agente antes de las puertas (tsc / vitest))
  expect(archivo, `falta el archivo ${ruta}`).toBeTruthy();
  return archivo ? archivo.content : "";
}

describe("plantillaRefine", () => {
  it("genera el conjunto de archivos esperado", () => {
<<<<<<< HEAD
    const rutas = GENERADOS.map((o) => o.path);
    const esperadas = [
      "package.json",
      "index.html",
      "vite.config.ts",
      "tsconfig.json",
      ".gitignore",
      ".env.example",
      "src/main.tsx",
      "src/App.tsx",
      "LEEME.md",
    ];
    for (const ruta of esperadas) expect(rutas, ruta).toContain(ruta);
  });

  it("package.json se parsea con las versiones exactas de la ficha lib-refine", () => {
    const paquete = JSON.parse(buscar(GENERADOS, "package.json")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(paquete.dependencies).toEqual({
      "@refinedev/core": "5.0.12",
      "@refinedev/react-router": "2.0.4",
      "@refinedev/simple-rest": "6.0.1",
      react: "^19.3.1",
      "react-dom": "^19.3.1",
      "react-router": "^7.0.2",
    });
    expect(paquete.devDependencies).toEqual({
      "@vitejs/plugin-react": "^6.1.2",
      typescript: "^5.6.0",
      vite: "^8.3.5",
    });
  });

  it("App.tsx apaga la telemetría y monta el proveedor REST con recursos", () => {
    const app = buscar(GENERADOS, "src/App.tsx");
    expect(app).toContain("disableTelemetry: true");
    expect(app).toContain("@refinedev/simple-rest");
    expect(app).toContain("routerProvider");
  });

  it(".env.example apaga la telemetría y no trae ninguna clave", () => {
    const env = buscar(GENERADOS, ".env.example");
    expect(env).toContain("REFINE_NO_TELEMETRY=true");
    const valores = env
      .split("\n")
      .filter((linea) => linea.includes("=") && !linea.trim().startsWith("#"));
    // Solo hay dos variables y SIN valores: VITE_API_URL vacío y el freno a true.
    expect(valores).toEqual(["VITE_API_URL=", "REFINE_NO_TELEMETRY=true"]);
  });

  it("rechaza un recurso con «Mal Nombre» y un campo con comillas", () => {
    expect(() =>
      plantillaRefine({ ...datosEjemplo(), recursos: [{ nombre: "Mal Nombre", campos: ["a"] }] }),
    ).toThrow(/recurso/i);
    expect(() =>
      plantillaRefine({ ...datosEjemplo(), recursos: [{ nombre: "clientes", campos: ['no"puede'] }] }),
    ).toThrow(/campo/i);
  });

  it("ningún archivo generado contiene http://", () => {
    for (const archivo of GENERADOS) {
=======
    const archivos = plantillaRefine(datosEjemplo());
    const rutas = archivos.map((a) => a.path);
    expect(rutas).toContain("package.json");
    expect(rutas).toContain("index.html");
    expect(rutas).toContain("vite.config.ts");
    expect(rutas).toContain("tsconfig.json");
    expect(rutas).toContain(".gitignore");
    expect(rutas).toContain(".env.example");
    expect(rutas).toContain("src/main.tsx");
    expect(rutas).toContain("src/App.tsx");
    expect(rutas).toContain("LEEME.md");
  });

  it("package.json se parsea y lleva @refinedev/core exactamente 5.0.12", () => {
    const archivos = plantillaRefine(datosEjemplo());
    const paquete = JSON.parse(buscar(archivos, "package.json")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(paquete.dependencies["@refinedev/core"]).toBe("5.0.12");
    expect(paquete.dependencies["@refinedev/react-router"]).toBe("2.0.4");
    expect(paquete.dependencies["@refinedev/simple-rest"]).toBe("6.0.1");
    expect(paquete.dependencies.react).toBe("^19.3.1");
    expect(paquete.dependencies["react-dom"]).toBe("^19.3.1");
    expect(paquete.dependencies["react-router"]).toBe("^7.0.2");
    expect(paquete.devDependencies.vite).toBe("^8.3.5");
    expect(paquete.devDependencies["@vitejs/plugin-react"]).toBe("^6.1.2");
    expect(paquete.devDependencies.typescript).toBe("^5.6.0");
  });

  it("App.tsx monta Refine con la telemetría apagada y el proveedor REST", () => {
    const app = buscar(plantillaRefine(datosEjemplo()), "src/App.tsx");
    expect(app).toContain("disableTelemetry: true");
    expect(app).toContain("dataProvider");
    expect(app).toContain("routerProvider");
    expect(app).toContain("@refinedev/simple-rest");
  });

  it(".env.example lleva REFINE_NO_TELEMETRY=true, VITE_API_URL vacío y ninguna clave", () => {
    const env = buscar(plantillaRefine(datosEjemplo()), ".env.example");
    expect(env).toContain("REFINE_NO_TELEMETRY=true");
    expect(env).toContain("VITE_API_URL=");
    expect(env).toMatch(/VITE_API_URL=\s*$/m);
    expect(env.length).toBeLessThan(500);
  });

  it("rechaza un recurso con «Mal Nombre» y un campo con comillas", () => {
    const malRecurso = {
      ...datosEjemplo(),
      recursos: [{ nombre: "Mal Nombre", campos: ["a"] }],
    };
    expect(() => plantillaRefine(malRecurso)).toThrow(/recurso/i);

    const malCampo = {
      ...datosEjemplo(),
      recursos: [{ nombre: "clientes", campos: ['no"puede'] }],
    };
    expect(() => plantillaRefine(malCampo)).toThrow(/campo/i);
  });

  it("ningún archivo generado contiene http://", () => {
    for (const archivo of plantillaRefine(datosEjemplo())) {
>>>>>>> f943dbbad (salvavidas · DSN1025H-d1b: trabajo del agente antes de las puertas (tsc / vitest))
      expect(archivo.content, archivo.path).not.toContain("http://");
    }
  });

  it("genera una página por recurso con useList de Refine 5", () => {
<<<<<<< HEAD
    const paginas = GENERADOS.filter((o) => o.path.startsWith("src/paginas/listado-"));
    expect(paginas.length).toBe(datosEjemplo().recursos.length);
    for (const pagina of paginas) {
      expect(pagina.content).toContain("useList");
      expect(pagina.content).toContain("query.isLoading");
      expect(pagina.content).toContain("result");
    }
  });

  it("es pura: dos llamadas con los mismos datos devuelven lo mismo", () => {
=======
    const archivos = plantillaRefine(datosEjemplo());
    const clientes = buscar(archivos, "src/paginas/listado-clientes.tsx");
    expect(clientes).toContain("useList");
    expect(clientes).toContain("query.isLoading");
    expect(clientes).toContain("result?.data");
    expect(clientes).toContain("result?.total");
    expect(buscar(archivos, "src/paginas/listado-pedidos.tsx")).toContain("useList");
  });

  it("dos llamadas con los mismos datos devuelven lo mismo", () => {
>>>>>>> f943dbbad (salvavidas · DSN1025H-d1b: trabajo del agente antes de las puertas (tsc / vitest))
    expect(JSON.stringify(plantillaRefine(datosEjemplo()))).toBe(
      JSON.stringify(plantillaRefine(datosEjemplo())),
    );
  });

  it("cada language sale de languageForPath", () => {
<<<<<<< HEAD
    for (const archivo of GENERADOS) {
=======
    for (const archivo of plantillaRefine(datosEjemplo())) {
>>>>>>> f943dbbad (salvavidas · DSN1025H-d1b: trabajo del agente antes de las puertas (tsc / vitest))
      expect(archivo.language).toBe(languageForPath(archivo.path));
    }
  });

  it("reduce el nombre del proyecto a un slug ASCII", () => {
<<<<<<< HEAD
    const paquete = JSON.parse(buscar(GENERADOS, "package.json")) as { name: string };
    expect(paquete.name).toBe("panel-de-datos-aureo");
  });

  it("cada listado lleva las constantes CAMPOS con los campos del recurso", () => {
    for (const { nombre, campos } of [
      { nombre: "clientes", campos: ["nombre", "email", "total"] },
      { nombre: "pedidos", campos: ["fecha", "importe"] },
    ]) {
      const pagina = buscar(GENERADOS, `src/paginas/listado-${nombre}.tsx`);
      expect(pagina, nombre).toContain(`const CAMPOS: string[] = ${JSON.stringify(campos)};`);
    }
  });

  it("cada listado nombra su componente React con el recurso en PascalCase", () => {
    for (const [recurso, componente] of [
      ["clientes", "ListadoClientes"],
      ["pedidos", "ListadoPedidos"],
    ] as const) {
      const pagina = buscar(GENERADOS, `src/paginas/listado-${recurso}.tsx`);
      expect(pagina, recurso).toContain(`export function ${componente}()`);
    }
  });

  it("LEEME.md lista los recursos y trae la activación manual", () => {
    const leeme = buscar(GENERADOS, "LEEME.md");
    expect(leeme).toContain("clientes");
    expect(leeme).toContain("pedidos");
    expect(leeme).toContain("Node 20");
    expect(leeme).toContain("npm install");
    expect(leeme).toContain("VITE_API_URL");
=======
    const paquete = JSON.parse(
      buscar(plantillaRefine(datosEjemplo()), "package.json"),
    ) as { name: string };
    expect(paquete.name).toBe("panel-de-datos-aureo");
    expect(paquete.name).toMatch(/^[a-z0-9-]+$/);
>>>>>>> f943dbbad (salvavidas · DSN1025H-d1b: trabajo del agente antes de las puertas (tsc / vitest))
  });
});
