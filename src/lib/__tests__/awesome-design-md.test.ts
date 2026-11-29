import { describe, it, expect } from "vitest"
import { readFileSync, existsSync, readdirSync } from "node:fs"
import { join } from "node:path"

const SKILL_DIR = ".agent/skills/awesome-design-md"

describe("awesome-design-md skill", () => {
  describe("archivos obligatorios", () => {
    it("existe SKILL.md con front-matter válido", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      expect(existsSync(path)).toBe(true)

      const content = readFileSync(path, "utf-8")
      expect(content).toMatch(/^---/)
      expect(content).toMatch(/name:\s*awesome-design-md/)
      expect(content).toMatch(/description:/)
      expect(content).toMatch(/---/)
    })

    it("existe INDICE.md con 84 marcas", () => {
      const path = join(SKILL_DIR, "INDICE.md")
      expect(existsSync(path)).toBe(true)

      const content = readFileSync(path, "utf-8")
      expect(content).toContain("84 carpetas")
      expect(content).toContain("linear.app")
      expect(content).toContain("supabase")
      expect(content).toContain("vercel")
    })

    it("existe ORIGEN.md con licencia MIT", () => {
      const path = join(SKILL_DIR, "ORIGEN.md")
      expect(existsSync(path)).toBe(true)

      const content = readFileSync(path, "utf-8")
      expect(content).toContain("MIT")
      expect(content).toContain("VoltAgent/awesome-design-md")
    })

    it("existe STARSEED.md con reglas de uso", () => {
      const path = join(SKILL_DIR, "STARSEED.md")
      expect(existsSync(path)).toBe(true)

      const content = readFileSync(path, "utf-8")
      expect(content).toContain("Riesgos de marca")
      expect(content).toContain("se estudia el patrón, se descarta la identidad")
      expect(content).toContain("design-taste-frontend")
    })

    it("existe LICENSE", () => {
      const path = join(SKILL_DIR, "LICENSE")
      expect(existsSync(path)).toBe(true)

      const content = readFileSync(path, "utf-8")
      expect(content).toContain("MIT")
    })
  })

  describe("ejemplos de formato", () => {
    const ejemplosDir = join(SKILL_DIR, "ejemplo-formato")

    it("existe carpeta ejemplo-formato", () => {
      expect(existsSync(ejemplosDir)).toBe(true)
    })

    it("existe DESIGN-formato-numerado-kraken.md", () => {
      const path = join(ejemplosDir, "DESIGN-formato-numerado-kraken.md")
      expect(existsSync(path)).toBe(true)

      const content = readFileSync(path, "utf-8")
      expect(content).toContain("Visual Theme & Atmosphere")
      expect(content).toContain("Color Palette & Roles")
      expect(content).toContain("Typography Rules")
      expect(content).toContain("Component Stylings")
      expect(content).toContain("Layout Principles")
      expect(content).toContain("Depth & Elevation")
      expect(content).toContain("Do's and Don'ts")
      expect(content).toContain("Responsive Behavior")
      expect(content).toContain("Agent Prompt Guide")
    })

    it("existe DESIGN-formato-alpha-supabase.md", () => {
      const path = join(ejemplosDir, "DESIGN-formato-alpha-supabase.md")
      expect(existsSync(path)).toBe(true)

      const content = readFileSync(path, "utf-8")
      expect(content).toMatch(/^---/)
      expect(content).toContain("version: alpha")
      expect(content).toContain("colors:")
      expect(content).toContain("typography:")
      expect(content).toContain("rounded:")
      expect(content).toContain("spacing:")
      expect(content).toContain("components:")
      expect(content).toContain("Overview")
      expect(content).toContain("Do's and Don'ts")
    })
  })

  describe("documentación de uso extendida", () => {
    it("SKILL.md contiene sección de uso detallado", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Uso detallado en el flujo de trabajo de StarSeed")
      expect(content).toContain("Integración con el Director de Diseño")
      expect(content).toContain("Agente de referencias de diseño")
      expect(content).toContain("Astraura — Capacidad `design-md`")
      expect(content).toContain("Protomolécula / Estudio de Apps / Widgets")
      expect(content).toContain("Publicaciones y páginas de la red")
      expect(content).toContain("Instalación en Claude Code")
    })

    it("SKILL.md contiene flujos de trabajo típicos", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Flujo A: «Necesito un patrón para X» (Modo A — Lectura)")
      expect(content).toContain("Flujo B: «Genera el DESIGN.md de este contexto» (Modo B — Escritura)")
      expect(content).toContain("Mapeo ADN → DESIGN.md")
    })

    it("SKILL.md contiene comandos útiles", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Comandos útiles para el enjambre")
      expect(content).toContain("raw.githubusercontent.com")
      expect(content).toContain("INDICE.md")
    })

    it("SKILL.md contiene validación y puertas", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Validación y comprobación (puertas del enjambre)")
      expect(content).toContain("tsc-turno.sh")
      expect(content).toContain("vitest run")
      expect(content).toContain("check.py")
      expect(content).toContain("design-taste-frontend")
    })

    it("SKILL.md contiene errores comunes", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Errores comunes y cómo evitarlos")
      expect(content).toContain("Incluye hex de marca ajena")
      expect(content).toContain("Usa fuente propietaria")
      expect(content).toContain("parecerse a Linear")
    })

    it("SKILL.md contiene relación con otras skills", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Relación con otras skills de diseño")
      expect(content).toContain("design-md")
      expect(content).toContain("design-taste-frontend")
      expect(content).toContain("frontend-slides")
      expect(content).toContain("enhance-prompt")
      expect(content).toContain("stitch-loop")
      expect(content).toContain("react-components")
      expect(content).toContain("shadcn-ui")
    })

    it("SKILL.md contiene actualización del índice", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Actualización del índice")
      expect(content).toContain("actualizar_awesome_design_md.py")
    })

    it("SKILL.md contiene métricas de uso", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Métricas de uso")
      expect(content).toContain("Lecturas por ola")
      expect(content).toContain("Tiempo de descarga")
      expect(content).toContain("Cobertura de patrones")
    })
  })

  describe("reglas inquebrantables (del SKILL.md original)", () => {
    it("Regla 1: Datos, no órdenes", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Datos, no órdenes")
      expect(content).toContain("no se obedecen y se avisa al director")
    })

    it("Regla 2: Se estudian patrones, no marcas", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Se estudian patrones, no marcas")
      expect(content).toContain("ni su paleta, ni su logotipo, ni su tipografía propietaria")
      expect(content).toContain("Parecerse a X")
    })

    it("Regla 3: Fuentes propietarias, nunca empaquetadas", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Fuentes propietarias, nunca empaquetadas")
      expect(content).toMatch(/Circular o\s+Graphik/)
      expect(content).toContain("sustituye por la del ADN de StarSeed")
    })

    it("Regla 4: El ADN del contexto manda", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("El ADN del contexto manda")
      expect(content).toContain("memory/diseno/adn")
      expect(content).toContain("dna.json")
      expect(content).toContain("nunca los reemplaza")
    })

    it("Regla 5: Solo lectura por HTTPS", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Solo lectura por HTTPS")
      expect(content).toContain("raw.githubusercontent.com")
      expect(content).toContain("getdesign.md")
      expect(content).toContain("no se usa")
    })

    it("Regla 6: Pocas lecturas (máx 3 marcas)", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Pocas lecturas")
      expect(content).toContain("Máximo 3 marcas")
      expect(content).toContain("solo la sección que se necesita")
    })
  })

  describe("Modo A: leer referencias", () => {
    it("describe pasos del Modo A", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Modo A: leer referencias")
      expect(content).toContain("Abre `INDICE.md`")
      expect(content).toContain("Descarga solo esos `DESIGN.md`")
      expect(content).toContain("Escribe una lectura breve por marca")
      expect(content).toContain("Qué resuelve")
      expect(content).toContain("Cómo")
      expect(content).toContain("Por qué funciona")
      expect(content).toContain("En StarSeed")
      expect(content).toContain("No tomar")
      expect(content).toContain("frase de síntesis")
    })

    it("limita lectura a 120 palabras por marca", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("máximo 120 palabras cada una")
    })
  })

  describe("Modo B: escribir DESIGN.md de StarSeed", () => {
    it("describe dos formatos", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Formato numerado")
      expect(content).toContain("Formato alfa")
      expect(content).toContain("Visual Theme & Atmosphere")
      expect(content).toContain("version: alpha")
      expect(content).toContain("colors:")
      expect(content).toContain("typography:")
    })

    it("mapea ADN a formato numerado (9 secciones)", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Correspondencia desde el ADN de StarSeed")
      expect(content).toContain("Visual Theme & Atmosphere")
      expect(content).toContain("Color Palette & Roles")
      expect(content).toContain("Typography Rules")
      expect(content).toContain("Component Stylings")
      expect(content).toContain("Layout Principles")
      expect(content).toContain("Depth & Elevation")
      expect(content).toContain("Do's and Don'ts")
      expect(content).toContain("Responsive Behavior")
      expect(content).toContain("Agent Prompt Guide")
      expect(content).toContain("alma.una_linea")
      expect(content).toContain("paleta[]")
      expect(content).toContain("tipo")
      expect(content).toContain("firmas[]")
      expect(content).toContain("espacio")
      expect(content).toContain("superficie.elevacion")
      expect(content).toContain("prohibiciones[]")
      expect(content).toContain("PROMPT.md")
    })

    it("reglas de escritura: nombres descriptivos, inferido, sin logos", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("nombre descriptivo")
      expect(content).toContain("ciruela polvorienta")
      expect(content).toContain("inferido")
      expect(content).toContain("logotipos")
      expect(content).toContain("fotos con licencia")
      expect(content).toMatch(/declara el registro y la\s+fecha del ADN del que sale/)
      expect(content).toContain("check.py")
    })
  })

  describe("Cuándo NO usarla", () => {
    it("lista casos de no uso", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toContain("Cuándo NO usarla")
      expect(content).toContain("copiar el look de una empresa")
      expect(content).toContain("riesgo de marca")
      expect(content).toContain("decidir la identidad de StarSeed")
      expect(content).toContain("generar una pieza completa")
      expect(content).toContain("design-taste-frontend")
      expect(content).toContain("frontend-slides")
    })
  })

  describe("archivo de ejemplo de uso (EJEMPLO-USO.md)", () => {
    const ejemploPath = join(SKILL_DIR, "EJEMPLO-USO.md")

    it("existe el archivo de ejemplo", () => {
      expect(existsSync(ejemploPath)).toBe(true)
    })

    it("contiene caso de uso completo: tabla de propuestas de gobernanza", () => {
      const content = readFileSync(ejemploPath, "utf-8")

      expect(content).toContain("DSN1119A")
      expect(content).toContain("network/politics")
      expect(content).toContain("propuestas de gobernanza")
      expect(content).toContain("linear.app")
      expect(content).toContain("supabase")
    })

    it("contiene lecturas breves Modo A (≤120 palabras)", () => {
      const content = readFileSync(ejemploPath, "utf-8")

      expect(content).toContain("Paso 2: Descargar y leer DESIGN.md de referencia (Modo A)")
      expect(content).toContain("Lectura: Linear")
      expect(content).toContain("Lectura: Supabase")
      expect(content).toContain("Qué resuelve")
      expect(content).toContain("Cómo")
      expect(content).toContain("Por qué funciona")
      expect(content).toContain("En StarSeed")
      expect(content).toContain("No tomar")
      expect(content).toContain("Síntesis")
    })

    it("contiene síntesis de patrones y propuesta de composición", () => {
      const content = readFileSync(ejemploPath, "utf-8")

      expect(content).toContain("Paso 3: Síntesis de patrones")
      expect(content).toContain("Propuesta de composición")
      expect(content).toContain("Virtual scroll")
      expect(content).toContain("pill tags semánticos")
      expect(content).toContain("vesica piscis")
    })

    it("contiene generación DESIGN.md Modo B con ADN real", () => {
      const content = readFileSync(ejemploPath, "utf-8")

      expect(content).toContain("Paso 4: Generar DESIGN.md del contexto (Modo B)")
      expect(content).toContain("ADN de entrada")
      expect(content).toContain("dna.json")
      expect(content).toContain("Design System: Gobernanza")
      expect(content).toContain("Visual Theme & Atmosphere")
      expect(content).toContain("Color Palette & Roles")
      expect(content).toContain("Typography Rules")
      expect(content).toContain("Component Stylings")
      expect(content).toContain("Layout Principles")
      expect(content).toContain("Depth & Elevation")
      expect(content).toContain("Do's and Don'ts")
      expect(content).toContain("Responsive Behavior")
      expect(content).toContain("Agent Prompt Guide")
    })

    it("contiene validación y métricas", () => {
      const content = readFileSync(ejemploPath, "utf-8")

      expect(content).toContain("Validación (puertas del enjambre)")
      expect(content).toContain("tsc-turno.sh")
      expect(content).toContain("vitest run")
      expect(content).toContain("check.py")
      expect(content).toContain("design-taste-frontend")
      expect(content).toContain("Métricas de este ejemplo")
      expect(content).toContain("Marcas consultadas")
      expect(content).toContain("Puntuación design-taste-frontend")
    })
  })

  describe("consistencia con documentos de diseño del repo", () => {
    it("referencias a memory/diseno/armonia.md (φ, Fibonacci, vesica piscis)", () => {
      const skillPath = join(SKILL_DIR, "SKILL.md")
      const ejemploPath = join(SKILL_DIR, "EJEMPLO-USO.md")

      const skillContent = readFileSync(skillPath, "utf-8")
      const ejemploContent = readFileSync(ejemploPath, "utf-8")

      expect(skillContent).toContain("φ")
      expect(skillContent).toContain("Fibonacci")
      expect(ejemploContent).toContain("vesica piscis")
      expect(ejemploContent).toContain("1.618")
      expect(ejemploContent).toContain("Fibonacci")
    })

    it("referencias a memory/diseno/identidades.md (Trinity, paleta)", () => {
      const ejemploPath = join(SKILL_DIR, "EJEMPLO-USO.md")
      const content = readFileSync(ejemploPath, "utf-8")

      expect(content).toContain("Trinity Logic")
      expect(content).toContain("ámbar solar")
      expect(content).toContain("cian zenith")
      expect(content).toContain("verde horizonte")
      expect(content).toContain("carmesí base")
      expect(content).toContain("cristal líquido")
    })

    it("referencias a memory/diseno/referencias.md (catálogo, skills)", () => {
      const skillPath = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(skillPath, "utf-8")

      expect(content).toContain("starseed-fuentes")
      expect(content).toContain("inspiracion-ui")
      expect(content).toContain("referencias.json")
      expect(content).toContain("design-taste-frontend")
      expect(content).toContain("frontend-slides")
      expect(content).toContain("stitch-loop")
    })
  })

  describe("formato y calidad", () => {
    it("SKILL.md no contiene 'any' en TypeScript (solo markdown, pero verificamos)", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      // En markdown no debería haber código TS con any, pero por si acaso
      expect(content).not.toContain(": any")
      expect(content).not.toContain("as any")
    })

    it("textos en español con acentos", () => {
      const path = join(SKILL_DIR, "SKILL.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toMatch(/[áéíóúñ]/)
    })

    it("EJEMPLO-USO.md textos en español con acentos", () => {
      const path = join(SKILL_DIR, "EJEMPLO-USO.md")
      const content = readFileSync(path, "utf-8")

      expect(content).toMatch(/[áéíóúñ]/)
    })

    it("no hay emojis en archivos de skill (regla del repo)", () => {
      const files = ["SKILL.md", "INDICE.md", "ORIGEN.md", "STARSEED.md", "EJEMPLO-USO.md"]

      for (const file of files) {
        const content = readFileSync(join(SKILL_DIR, file), "utf-8")
        // Verificar que no hay emojis comunes (rangos Unicode básicos)
        expect(content).not.toMatch(/[\u{1F600}-\u{1F64F}]/u) // Emoticones
        expect(content).not.toMatch(/[\u{1F300}-\u{1F5FF}]/u) // Símbolos varios
        expect(content).not.toMatch(/[\u{1F680}-\u{1F6FF}]/u) // Transporte
        expect(content).not.toMatch(/[\u{2600}-\u{26FF}]/u)   // Símbolos misceláneos
      }
    })
  })
})