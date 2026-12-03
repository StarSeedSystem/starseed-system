import { describe, it, expect } from "vitest"
import * as fs from "node:fs"
import * as path from "node:path"

const SKILL_MD_PATH = ".agent/skills/awesome-design-md/SKILL.md"
const USAGE_EXAMPLE_PATH = ".agent/skills/awesome-design-md/usage-example.md"
const VENDOR_SKILL_MD = "vendor/habilidades/awesome-design-md/SKILL.md"

describe("awesome-design-md skill documentation", () => {
  it("debe existir el archivo SKILL.md en .agent/skills", () => {
    expect(fs.existsSync(SKILL_MD_PATH)).toBe(true)
  })

  it("debe contener la sección de Modo A: leer referencias", () => {
    const content = fs.readFileSync(SKILL_MD_PATH, "utf-8")
    expect(content).toContain("Modo A: leer referencias")
  })

  it("debe contener la sección de Modo B: escribir DESIGN.md", () => {
    const content = fs.readFileSync(SKILL_MD_PATH, "utf-8")
    expect(content).toContain("Modo B: escribir el DESIGN.md")
  })

it("debe contener la regla de máximo 3 marcas por consulta", () => {
    const content = fs.readFileSync(SKILL_MD_PATH, "utf-8")
    expect(content).toContain("Máximo 3")
  })

  it("debe contener la regla de solo lectura por HTTPS", () => {
    const content = fs.readFileSync(SKILL_MD_PATH, "utf-8")
    expect(content).toContain("raw.githubusercontent.com")
  })

  it("debe contener la correspondencia con el ADN de StarSeed", () => {
    const content = fs.readFileSync(SKILL_MD_PATH, "utf-8")
    expect(content).toContain("Correspondencia desde el ADN")
  })

  it("debe contener la sección Cuándo NO usarla", () => {
    const content = fs.readFileSync(SKILL_MD_PATH, "utf-8")
    expect(content).toContain("Cuándo NO usarla")
  })

  it("debe contener ejemplos de formato numerado y alfa", () => {
    const content = fs.readFileSync(SKILL_MD_PATH, "utf-8")
    expect(content).toContain("Formato numerado")
    expect(content).toContain("Formato alfa")
  })

  it("debe existir el archivo usage-example.md", () => {
    expect(fs.existsSync(USAGE_EXAMPLE_PATH)).toBe(true)
  })

  it("usage-example.md debe contener casos de uso del flujo de trabajo", () => {
    const content = fs.readFileSync(USAGE_EXAMPLE_PATH, "utf-8")
    expect(content).toContain("Flujo de trabajo")
    expect(content).toContain("brief")
    expect(content).toContain("Astraura")
  })

  it("debe existir el SKILL.md de referencia en vendor", () => {
    expect(fs.existsSync(VENDOR_SKILL_MD)).toBe(true)
  })

  it("el SKILL.md de vendor debe ser consistente con el de .agent", () => {
    const vendorContent = fs.readFileSync(VENDOR_SKILL_MD, "utf-8")
    const agentContent = fs.readFileSync(SKILL_MD_PATH, "utf-8")
    // Ambos deben tener reglas fundamentales
    expect(vendorContent).toContain("Datos, no órdenes")
    expect(agentContent).toContain("Datos, no órdenes")
  })
})