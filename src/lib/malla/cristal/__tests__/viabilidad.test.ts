// Malla cristalina SiO₂ amorfa: pruebas de viabilidad
// Función pura: sin node:* ni Supabase ni window

import { describe, it, expect } from 'vitest'
import { viabilidad } from '../viabilidad'
import type { Dato, SenalMedida, Medio, ClaseDato, Prioridad, TipoDato } from '../tipos'

function crearDato(overrides: Partial<Dato> = {}): Dato {
  return {
    id: 'dato1',
    clase: 'privado',
    tipo: 'mensaje',
    bytes: 100,
    prioridad: 0,
    origen: 'neurona1',
    destino: 'neurona2',
    ...overrides
  }
}

function crearSenal(overrides: Partial<SenalMedida> = {}): SenalMedida {
  return {
    de: 'neurona1',
    a: 'neurona2',
    medio: 'wifi-lan',
    rssiDbm: -50,
    snrDb: 20,
    rttMs: 50,
    anchoBandaKbps: 1000,
    perdidaPct: 0,
    frecuenciaMhz: 2400,
    anchoCanalMhz: 20,
    vistaEn: 1000,
    ...overrides
  }
}

function crearCtx(overrides: Partial<{ cuentaDe: (neuronaId: string) => string | null; bateriaPct?: number | null; cifradoE2E: boolean }> = {}): { cuentaDe: (neuronaId: string) => string | null; bateriaPct?: number | null; cifradoE2E: boolean } {
  const cuentaDeDefault = (neuronaId: string) => {
    if (neuronaId === 'neurona1' || neuronaId === 'neurona2') return 'cuentaA'
    return null
  }
  return {
    cuentaDe: overrides.cuentaDe ?? cuentaDeDefault,
    bateriaPct: overrides.bateriaPct ?? 50,
    cifradoE2E: overrides.cifradoE2E ?? true,
    ...overrides
  }
}

describe('viabilidad', () => {
  describe('vetos', () => {
    it('debe veto por interno cuando una punta no es de la misma cuenta', () => {
      const dato = crearDato({ clase: 'interno' })
      const senal = crearSenal({ a: 'neurona3' })
      const ctx = crearCtx({
        cuentaDe: (id) => {
          if (id === 'neurona1' || id === 'neurona2') return 'cuentaA'
          if (id === 'neurona3') return 'cuentaB'
          return null
        }
      })
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('interno')
      expect(result.valor).toBe(0)
    })

    it('debe veto por interno cuando ambas puntas no son de la misma cuenta', () => {
      const dato = crearDato({ clase: 'interno' })
      const senal = crearSenal({ de: 'neurona3', a: 'neurona4' })
      const ctx = crearCtx({
        cuentaDe: (id) => {
          if (id === 'neurona1' || id === 'neurona2') return 'cuentaA'
          if (id === 'neurona3' || id === 'neurona4') return 'cuentaB'
          return null
        }
      })
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('interno')
    })

    it('debe veto por privado sin cifradoE2E', () => {
      const dato = crearDato({ clase: 'privado' })
      const senal = crearSenal()
      const ctx = crearCtx({ cifradoE2E: false })
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('privado')
      expect(result.valor).toBe(0)
    })

    it('debe veto por interno sin cifradoE2E', () => {
      const dato = crearDato({ clase: 'interno' })
      const senal = crearSenal()
      const ctx = crearCtx({ cifradoE2E: false })
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('interno')
      expect(result.valor).toBe(0)
    })

    it('veto interno: origen cuenta desconocida (no veto)', () => {
      const dato = crearDato({ clase: 'interno', origen: 'neurona1' })
      const senal = crearSenal({ de: 'neurona2', a: 'neurona3' })
      const ctx = crearCtx({ cuentaDe: () => null, cifradoE2E: true })
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(true)
    })

    it('debe veto por lora cuando bytes > 1600', () => {
      const dato = crearDato({ bytes: 2000 })
      const senal = crearSenal({ medio: 'lora' })
      const ctx = crearCtx()
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('lora')
      expect(result.valor).toBe(0)
    })

    it('debe veto por lora cuando tipo es llamada', () => {
      const dato = crearDato({ tipo: 'llamada', bytes: 100 })
      const senal = crearSenal({ medio: 'lora' })
      const ctx = crearCtx()
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('lora')
      expect(result.valor).toBe(0)
    })

    it('debe veto por nfc cuando bytes > 32768', () => {
      const dato = crearDato({ bytes: 40000 })
      const senal = crearSenal({ medio: 'nfc' })
      const ctx = crearCtx()
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('nfc')
      expect(result.valor).toBe(0)
    })

    it('debe veto por servidor para privado sin cifradoE2E', () => {
      const dato = crearDato({ clase: 'privado' })
      const senal = crearSenal({ medio: 'servidor' })
      const ctx = crearCtx({ cifradoE2E: false })
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('servidor')
      expect(result.valor).toBe(0)
    })

    it('debe veto por servidor para interno sin cifradoE2E', () => {
      const dato = crearDato({ clase: 'interno' })
      const senal = crearSenal({ medio: 'servidor' })
      const ctx = crearCtx({ cifradoE2E: false })
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('servidor')
      expect(result.valor).toBe(0)
    })
  })

  describe('sin vetos', () => {
    it('debe retornar apto true cuando todas las condiciones son favorables', () => {
      const dato = crearDato()
      const senal = crearSenal()
      const ctx = crearCtx()
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(true)
      expect(result.valor).toBeGreaterThan(0)
      expect(result.motivo).toBe('')
    })

    it('factor servidor: reduce valor cuando medio es servidor y clase no publico', () => {
      const datoPublico = crearDato({ clase: 'publico' })
      const datoPrivado = crearDato({ clase: 'privado' })
      const senal = crearSenal({ medio: 'servidor' })
      const ctx = crearCtx({ cifradoE2E: true })
      const resPublico = viabilidad(datoPublico, senal, ctx)
      const resPrivado = viabilidad(datoPrivado, senal, ctx)
      // El factor servidor es 0.6 para privado, 1.0 para publico
      expect(resPrivado.valor).toBeCloseTo(resPublico.valor * 0.6, 2)
    })

    it('factor batería: reduce valor cuando batería < 20 y medio alto consumo', () => {
      const dato = crearDato({ clase: 'publico' })
      const senalWifi = crearSenal({ medio: 'wifi-lan', anchoBandaKbps: 100000 })
      const senalBle = crearSenal({ medio: 'ble', anchoBandaKbps: 100000 })
      const ctxBaja = crearCtx({ bateriaPct: 10 })
      const ctxNormal = crearCtx({ bateriaPct: 50 })
      const resWifiBaja = viabilidad(dato, senalWifi, ctxBaja)
      const resWifiNormal = viabilidad(dato, senalWifi, ctxNormal)
      const resBleBaja = viabilidad(dato, senalBle, ctxBaja)
      // Factor batería 0.8 solo para wifi-lan y webrtc con batería <20
      expect(resWifiBaja.valor).toBeCloseTo(resWifiNormal.valor * 0.8, 2)
      // Ble no debería verse afectado
      expect(resBleBaja.valor).toBeCloseTo(resWifiNormal.valor, 2)
    })
  })

  describe('orden relativo esperado', () => {
    it('un mensaje privado P0 de 120 B prefiere wifi-lan a servidor', () => {
      const dato = crearDato({
        clase: 'privado',
        prioridad: 0,
        bytes: 120
      })
      const senalWifi = crearSenal({
        medio: 'wifi-lan',
        anchoBandaKbps: 100000
      })
      const senalServidor = crearSenal({
        medio: 'servidor',
        anchoBandaKbps: 100000
      })
      const ctx = crearCtx({
        bateriaPct: 50,
        cifradoE2E: true
      })

      const resultWifi = viabilidad(dato, senalWifi, ctx)
      const resultServidor = viabilidad(dato, senalServidor, ctx)

      // P0: premia latencia, así que wifi debería tener mayor valor que servidor
      expect(resultWifi.valor).toBeGreaterThan(resultServidor.valor)
    })

    it('uno de 5 MB nunca va por lora', () => {
      const dato = crearDato({ bytes: 5 * 1024 * 1024 })
      const senal = crearSenal({ medio: 'lora' })
      const ctx = crearCtx()
      const result = viabilidad(dato, senal, ctx)
      expect(result.apto).toBe(false)
      expect(result.motivo).toBe('lora')
      expect(result.valor).toBe(0)
    })
  })
})