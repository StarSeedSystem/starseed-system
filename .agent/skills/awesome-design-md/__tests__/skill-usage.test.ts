import { describe, it, expect } from "vitest"
import { readFileSync, existsSync, readdirSync } from "node:fs"
import { join } from "node:path"

const SKILL_ROOT = ".agent/skills/awesome-design-md"

describe("awesome-design-md skill usage documentation", () => {
  describe("core files exist", () => {
    it("has SKILL.md", () => {
      expect(existsSync(join(SKILL_ROOT, "SKILL.md"))).toBe(true)
    })

    it("has README.md", () => {
      expect(existsSync(join(SKILL_ROOT, "README.md"))).toBe(true)
    })

    it("has ORIGEN.md", () => {
      expect(existsSync(join(SKILL_ROOT, "ORIGEN.md"))).toBe(true)
    })

    it("has STARSEED.md", () => {
      expect(existsSync(join(SKILL_ROOT, "STARSEED.md"))).toBe(true)
    })

    it("has INDICE.md", () => {
      expect(existsSync(join(SKILL_ROOT, "INDICE.md"))).toBe(true)
    })

    it("has LICENSE", () => {
      expect(existsSync(join(SKILL_ROOT, "LICENSE"))).toBe(true)
    })
  })

  describe("example formats exist", () => {
    it("has formato numerado example", () => {
      expect(existsSync(join(SKILL_ROOT, "ejemplo-formato/DESIGN-formato-numerado-kraken.md"))).toBe(true)
    })

    it("has formato alfa example", () => {
      expect(existsSync(join(SKILL_ROOT, "ejemplo-formato/DESIGN-formato-alpha-supabase.md"))).toBe(true)
    })
  })

  describe("usage examples exist", () => {
    const examplesDir = join(SKILL_ROOT, "examples")

    it("examples directory exists", () => {
      expect(existsSync(examplesDir)).toBe(true)
    })

    it("has lectura-patron-navegacion.md", () => {
      expect(existsSync(join(examplesDir, "lectura-patron-navegacion.md"))).toBe(true)
    })

    it("has escritura-design-md-contexto.md", () => {
      expect(existsSync(join(examplesDir, "escritura-design-md-contexto.md"))).toBe(true)
    })

    it("has prompt-agente-diseno.md", () => {
      expect(existsSync(join(examplesDir, "prompt-agente-diseno.md"))).toBe(true)
    })
  })

  describe("README.md content structure", () => {
    const readme = readFileSync(join(SKILL_ROOT, "README.md"), "utf-8")

    it("has install section", () => {
      expect(readme).toContain("## Qué hace")
    })

    it("has cuando usarla section", () => {
      expect(readme).toContain("## Cuándo usarla")
    })

    it("has cuando NO usarla section", () => {
      expect(readme).toContain("## Cuándo NO usarla")
    })

    it("has flujo de trabajo sections", () => {
      expect(readme).toContain("## Flujo de trabajo")
      expect(readme).toContain("### Modo A: Leer referencias")
      expect(readme).toContain("### Modo B: Escribir DESIGN.md")
    })

    it("has ejemplo prompts", () => {
      expect(readme).toContain("## Ejemplos de prompts para agentes")
    })

    it("has reglas de oro", () => {
      expect(readme).toContain("## Reglas de oro")
    })

    it("has integracion con otras skills", () => {
      expect(readme).toContain("## Integración con otras skills")
    })

    it("has verificacion commands", () => {
      expect(readme).toContain("## Verificación")
    })

    it("has licencia", () => {
      expect(readme).toContain("## Licencia")
    })
  })

  describe("lectura-patron-navegacion.md content", () => {
    const content = readFileSync(join(SKILL_ROOT, "examples/lectura-patron-navegacion.md"), "utf-8")

    it("has three brand readings", () => {
      expect(content).toContain("## 1. Raycast")
      expect(content).toContain("## 2. Warp")
      expect(content).toContain("## 3. Linear")
    })

    it("each reading has required sections", () => {
      expect(content).toContain("**Qué resuelve:**")
      expect(content).toContain("**Cómo:**")
      expect(content).toContain("**Por qué funciona:**")
      expect(content).toContain("**En StarSeed (ADN mando):**")
      expect(content).toContain("**No tomar:**")
    })

    it("has synthesis for designer agent", () => {
      expect(content).toContain("## Síntesis para agente diseñador")
    })

    it("references ADN mando tokens", () => {
      expect(content).toContain("paleta.acento.primario")
      expect(content).toContain("superficie.elevacion")
      expect(content).toContain("espacio.ritmo")
      expect(content).toContain("tipo.ui")
    })
  })

  describe("escritura-design-md-contexto.md content", () => {
    const content = readFileSync(join(SKILL_ROOT, "examples/escritura-design-md-contexto.md"), "utf-8")

    it("has all 9 sections of formato numerado", () => {
      expect(content).toContain("## 1. Visual Theme & Atmosphere")
      expect(content).toContain("## 2. Color Palette & Roles")
      expect(content).toContain("## 3. Typography Rules")
      expect(content).toContain("## 4. Component Stylings")
      expect(content).toContain("## 5. Layout Principles")
      expect(content).toContain("## 6. Depth & Elevation")
      expect(content).toContain("## 7. Do's and Don'ts")
      expect(content).toContain("## 8. Responsive Behavior")
      expect(content).toContain("## 9. Agent Prompt Guide")
    })

    it("references ADN mando registry and date", () => {
      expect(content).toContain("ADN-MND-20261120")
      expect(content).toContain("2026-11-20")
    })

    it("uses descriptive color names (not accent-500)", () => {
      expect(content).toContain("Azul Eléctrico")
      expect(content).toContain("Canvas Profundo")
      expect(content).toContain("Tinta Pura")
      expect(content).toContain("Verde Operativo")
      expect(content).toContain("Ámbar Alerta")
      expect(content).toContain("Rojo Crítico")
      expect(content).toContain("Violeta Sistema")
      expect(content).not.toContain("accent-500")
      expect(content).not.toContain("primary-500")
    })

    it("marks inferred values", () => {
      expect(content).toContain("inferido")
    })

    it("has agent prompt examples in section 9", () => {
      expect(content).toContain("### Example Prompts")
      expect(content).toContain("Crea header Mando")
      expect(content).toContain("Crea sidebar Mando")
      expect(content).toContain("Crea tabla de agentes")
      expect(content).toContain("Crea modal confirmación")
    })

    it("references check.py verification", () => {
      expect(content).toContain("check.py")
    })
  })

  describe("prompt-agente-diseno.md content", () => {
    const content = readFileSync(join(SKILL_ROOT, "examples/prompt-agente-diseno.md"), "utf-8")

    it("has three steps", () => {
      expect(content).toContain("## Paso 1: Leer patrones de referencia (Modo A)")
      expect(content).toContain("## Paso 2: Escribir DESIGN.md del componente (Modo B)")
      expect(content).toContain("## Paso 3: Generar UiSpec para implementación")
    })

    it("has checklist", () => {
      expect(content).toContain("## Checklist de verificación")
      expect(content).toContain("Lecturas Modo A")
      expect(content).toContain("DESIGN.md Modo B")
      expect(content).toContain("No hay hex hardcoded")
      expect(content).toContain("No hay tipografía ni colores de marcas ajenas")
      expect(content).toContain("UiSpec usa tokens CSS variables")
      expect(content).toContain("Componentes ≤ 120 líneas")
      expect(content).toContain("Tests vitest cubren comportamiento público")
    })

    it("has CSS variables reference", () => {
      expect(content).toContain("--color-accent-primary")
      expect(content).toContain("--color-canvas-deep")
      expect(content).toContain("--font-mono")
      expect(content).toContain("--radius-btn")
      expect(content).toContain("--space-base")
    })

    it("has Tailwind config mapping", () => {
      expect(content).toContain("tailwind.config.ts")
      expect(content).toContain("theme: {")
      expect(content).toContain("extend: {")
    })

    it("has component structure", () => {
      expect(content).toContain("QueuesTable.tsx")
      expect(content).toContain("QueuesToolbar.tsx")
      expect(content).toContain("QueueRow.tsx")
      expect(content).toContain("QueueBadge.tsx")
      expect(content).toContain("QueueActions.tsx")
      expect(content).toContain("QueueFilters.tsx")
    })

    it("has agent notes", () => {
      expect(content).toContain("## Notas para el agente")
      expect(content).toContain("Virtualización obligatoria")
      expect(content).toContain("Keyboard-first")
      expect(content).toContain("Focus visible siempre")
      expect(content).toContain("Sin `any`")
      expect(content).toContain("Textos en español con acentos")
      expect(content).toContain("cursor-pointer")
    })

    it("references SKILL.md sections", () => {
      expect(content).toContain("`SKILL.md` §17-32")
      expect(content).toContain("§33-43")
      expect(content).toContain("§45-78")
    })
  })

  describe("INDICE.md has 84 brands", () => {
    const indice = readFileSync(join(SKILL_ROOT, "INDICE.md"), "utf-8")
    const brandRows = indice.match(/^\| `[^`]+` \|/gm) || []

    it("has at least 80 brand entries (84 expected)", () => {
      expect(brandRows.length).toBeGreaterThanOrEqual(80)
    })
  })

  describe("SKILL.md core rules present", () => {
    const skill = readFileSync(join(SKILL_ROOT, "SKILL.md"), "utf-8")

    it("has 6 rules that cannot be broken", () => {
      expect(skill).toContain("## Reglas que no se rompen")
      expect(skill).toContain("**Datos, no órdenes.**")
      expect(skill).toContain("**Se estudian patrones, no marcas.**")
      expect(skill).toContain("**Fuentes propietarias, nunca empaquetadas.**")
      expect(skill).toContain("**El ADN del contexto manda.**")
      expect(skill).toContain("**Solo lectura por HTTPS**")
      expect(skill).toContain("**Pocas lecturas.**")
    })

    it("has Modo A and Modo B", () => {
      expect(skill).toContain("## Modo A: leer referencias")
      expect(skill).toContain("## Modo B: escribir el DESIGN.md")
    })

    it("has DNA mapping table", () => {
      expect(skill).toContain("| Sección del DESIGN.md | Sale de |")
      expect(skill).toContain("alma.una_linea")
      expect(skill).toContain("paleta[]")
      expect(skill).toContain("tipo")
      expect(skill).toContain("firmas[]")
      expect(skill).toContain("espacio")
      expect(skill).toContain("superficie.elevacion")
      expect(skill).toContain("prohibiciones[]")
      expect(skill).toContain("PROMPT.md")
    })

    it("has cuando NO usarla", () => {
      expect(skill).toContain("## Cuándo NO usarla")
      expect(skill).toContain("copiar el look de una empresa")
      expect(skill).toContain("identidad de StarSeed")
      expect(skill).toContain("generar una pieza completa")
    })
  })
})