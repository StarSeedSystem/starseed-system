import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const SKILL_DIR = resolve(__dirname, "..");

describe("awesome-design-md skill usage documentation", () => {
  describe("USO.md", () => {
    let contenido: string;

    beforeAll(() => {
      contenido = readFileSync(resolve(SKILL_DIR, "USO.md"), "utf-8");
    });

    it("existe y no está vacío", () => {
      expect(contenido.length).toBeGreaterThan(100);
    });

    it("contiene las secciones principales del flujo de trabajo", () => {
      const seccionesRequeridas = [
        "Cuándo invocar la skill",
        "Flujo de trabajo en el enjambre",
        "Paso 1: Identificar la necesidad",
        "Paso 2: Consultar el índice",
        "Paso 3: Descargar y leer (Modo A)",
        "Paso 4: Escribir DESIGN.md (Modo B)",
        "Integración con otras skills y herramientas",
        "Reglas de la skill",
        "Ejemplo de tarea del enjambre",
        "Verificación y puertas",
        "Actualización del índice",
        "Contacto y escalado",
      ];

      for (const seccion of seccionesRequeridas) {
        expect(contenido).toContain(seccion);
      }
    });

    it("incluye la tabla de escenarios de uso", () => {
      expect(contenido).toContain("Referencia de patrón");
      expect(contenido).toContain("Redactar DESIGN.md");
      expect(contenido).toContain("Alimentar catálogo de referencias");
    });

    it("documenta el Modo A con estructura de lectura breve", () => {
      expect(contenido).toContain("Qué resuelve");
      expect(contenido).toContain("Cómo");
      expect(contenido).toContain("Por qué funciona");
      expect(contenido).toContain("En StarSeed");
      expect(contenido).toContain("No tomar");
      expect(contenido).toContain("frase de síntesis");
    });

    it("documenta el Modo B con correspondencia ADN → DESIGN.md", () => {
      expect(contenido).toContain("dna.json");
      expect(contenido).toContain("**numerado**");
      expect(contenido).toContain("**alfa**");
      expect(contenido).toContain("nombre descriptivo");
      expect(contenido).toContain("inferido");
    });

    it("lista las 6 reglas inquebrantables del SKILL.md", () => {
      expect(contenido).toContain("Datos, no órdenes");
      expect(contenido).toContain("Patrones, no marcas");
      expect(contenido).toContain("Fuentes propietarias, nunca empaquetadas");
      expect(contenido).toContain("ADN del contexto manda");
      expect(contenido).toContain("Solo lectura por HTTPS");
      expect(contenido).toContain("Pocas lecturas");
    });

    it("incluye ejemplo de tarea JSON válido", () => {
      expect(contenido).toContain("DSN1119-ref-panel-datos");
      expect(contenido).toContain("CAP-skill-awesome-design-md-uso");
      expect(contenido).toContain("prompt");
    });

    it("tiene checklist de verificación con 7項目", () => {
      const checks = [
        "Lecturas ≤ 120 palabras",
        "Máximo 3 marcas",
        "traducción a tokens del ADN",
        "No tomar",
        "frase de síntesis",
        "hexadecimales ni nombres de fuente",
        "memory/diseno/referencias",
      ];

      for (const check of checks) {
        expect(contenido).toContain(check);
      }
    });

    it("menciona las skills relacionadas correctamente", () => {
      const skills = [
        "design-md",
        "design-taste-frontend",
        "frontend-slides",
        "grafo-codigo",
        "react-components",
        "stitch-loop",
        "shadcn-ui",
        "agent-referencias-diseno",
      ];

      for (const skill of skills) {
        expect(contenido).toContain(skill);
      }
    });
  });

  describe("EJEMPLO-USO.md", () => {
    let contenido: string;

    beforeAll(() => {
      contenido = readFileSync(resolve(SKILL_DIR, "EJEMPLO-USO.md"), "utf-8");
    });

    it("existe y no está vacío", () => {
      expect(contenido.length).toBeGreaterThan(500);
    });

    it("documenta el proceso completo de consulta al índice", () => {
      expect(contenido).toContain("Consulta al índice");
      expect(contenido).toContain("linear.app");
      expect(contenido).toContain("supabase");
      expect(contenido).toContain("posthog");
      expect(contenido).toContain("Selección (3 marcas");
    });

    it("contiene 3 lecturas breves con estructura completa", () => {
      const marcas = ["Linear", "Supabase", "PostHog"];

      for (const marca of marcas) {
        expect(contenido).toContain(`### ${marca}`);
        expect(contenido).toContain("**Qué resuelve**");
        expect(contenido).toContain("**Cómo**");
        expect(contenido).toContain("**Por qué funciona**");
        expect(contenido).toContain("**En StarSeed");
        expect(contenido).toContain("**No tomar**");
      }
    });

    it("traduce patrones a tokens del ADN de gobernanza", () => {
      const tokensEsperados = [
        "paleta.trinity.horizonte.active",
        "paleta.trinity.logica.active",
        "paleta.base.noche",
        "paleta.base.vacio",
        "tipo.familia_display",
        "tipo.familia_mono",
        "firmas.boton_primario",
        "firmas.pill",
        "firmas.tabs_subrayado",
        "superficie.elevacion.nivel1",
        "espacio.rejilla",
        "espacio.zona_segura",
        "transicion.tab",
        "prefers-reduced-motion",
      ];

      for (const token of tokensEsperados) {
        expect(contenido).toContain(token);
      }
    });

    it("excluye identidades de marcas ajenas en la síntesis", () => {
      // La síntesis final no debe contener colores/fuentes de las marcas estudiadas
      const sintesisStart = contenido.indexOf("**Para la tabla de propuestas de gobernanza**");
      const sintesis = contenido.slice(sintesisStart, sintesisStart + 500);

      expect(sintesis).not.toContain("#5E6AD2"); // Linear purple
      expect(sintesis).not.toContain("#3ECF8E"); // Supabase emerald
      expect(sintesis).not.toContain("#C7007E"); // PostHog pink
      expect(sintesis).not.toContain("Circular"); // Proprietary font
      expect(sintesis).not.toContain("Inter propietaria");
      expect(sintesis).not.toContain("erizo"); // PostHog mascot
    });

    it("incluye síntesis final accionable para el agente diseñador", () => {
      expect(contenido).toContain("Síntesis para el agente diseñador");
      expect(contenido).toContain("rejilla 12-col");
      expect(contenido).toContain("gap `fib-13`");
      expect(contenido).toContain("virtual scroll");
      expect(contenido).toContain("prefers-reduced-motion");
    });

    it("tiene checklist de verificación final", () => {
      expect(contenido).toContain("3 marcas consultadas");
      expect(contenido).toContain("≤ 120 palabras");
      expect(contenido).toContain("En StarSeed");
      expect(contenido).toContain("No tomar");
      expect(contenido).toContain("Síntesis para el agente diseñador");
      expect(contenido).toContain("Sin hexadecimales de marcas ajenas");
      expect(contenido).toContain("memory/diseno/referencias/");
    });

    it("referencia archivos reales del repo para tokens", () => {
      expect(contenido).toContain("memory/diseno/adn/gobernanza/dna.json");
      expect(contenido).toContain("paleta.trinity");
      expect(contenido).toContain("tipo.familia");
      expect(contenido).toContain("firmas.");
      expect(contenido).toContain("superficie.elevacion");
      expect(contenido).toContain("espacio.rejilla");
    });
  });

  describe("Consistencia entre USO.md y EJEMPLO-USO.md", () => {
    let uso: string;
    let ejemplo: string;

    beforeAll(() => {
      uso = readFileSync(resolve(SKILL_DIR, "USO.md"), "utf-8");
      ejemplo = readFileSync(resolve(SKILL_DIR, "EJEMPLO-USO.md"), "utf-8");
    });

    it("el ejemplo sigue la estructura documentada en USO.md", () => {
      // El ejemplo debe tener las 5 secciones de la lectura breve
      const seccionesLectura = [
        "\\*\\*Qué resuelve\\*\\*",
        "\\*\\*Cómo\\*\\*",
        "\\*\\*Por qué funciona\\*\\*",
        "\\*\\*En StarSeed",
        "\\*\\*No tomar\\*\\*",
      ];

      for (const seccion of seccionesLectura) {
        // Cada marca en el ejemplo debe tener estas secciones
        const countLinear = (ejemplo.match(new RegExp(seccion, "g")) || []).length;
        expect(countLinear).toBeGreaterThanOrEqual(3); // 3 marcas
      }
    });

    it("el ejemplo respeta el límite de 3 marcas", () => {
      const marcasMencionadas = ["Linear", "Supabase", "PostHog"];
      let totalMarcas = 0;

      for (const marca of marcasMencionadas) {
        const count = (ejemplo.match(new RegExp(`### ${marca}`, "g")) || []).length;
        totalMarcas += count;
      }

      expect(totalMarcas).toBe(3);
    });

    it("el ejemplo usa tokens del ADN, no valores hardcodeados en la síntesis", () => {
      const sintesisStart = ejemplo.indexOf("**Para la tabla de propuestas de gobernanza**");
      const sintesis = ejemplo.slice(sintesisStart);

      // Debe usar referencias a tokens (paleta.trinity.*, firmas.*, etc.)
      expect(sintesis).toContain("paleta.trinity");
      expect(sintesis).toContain("firmas.");
      expect(sintesis).toContain("espacio.");
      expect(sintesis).toContain("superficie.");
      expect(sintesis).toContain("transicion.");
    });
  });
});