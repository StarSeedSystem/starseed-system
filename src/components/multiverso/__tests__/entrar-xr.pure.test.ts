import { describe, it, expect, vi } from 'vitest';
import type { DatosNavegador } from '@/lib/xr/capacidades';
import { evaluarCapacidades, planificarEntrada } from '@/lib/xr/capacidades';
import { DATOS_SIN_SONDEO } from '@/components/xr/shell/sondeo-navegador';
import {
  decidirEntradaXR,
  etiquetaBotonUnico,
  debeMostrarFlotante,
  debeMostrarAvisoInsertado,
} from '../entrar-xr.pure';

const UA_QUEST = 'Mozilla/5.0 (X11; Linux x86_64) OculusBrowser/38.0 Chrome/134.0 VR Safari/537.36 Quest 3';
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1';

function aparato(ua: string, extra: Partial<DatosNavegador> = {}): { capacidades: ReturnType<typeof evaluarCapacidades>; plan: ReturnType<typeof planificarEntrada> } {
  const datos: DatosNavegador = { ...DATOS_SIN_SONDEO, ua, seguro: true, tieneXR: true, webgl2: true, ...extra };
  const capacidades = evaluarCapacidades(datos);
  const plan = planificarEntrada(capacidades, { instalada: datos.instalada });
  return { capacidades, plan };
}

describe('entrar-xr pure functions', () => {
  describe('decidirEntradaXR', () => {
    it('en Quest con VR y AR devuelve dos botones', () => {
      const { capacidades, plan } = aparato(UA_QUEST, { vr: true, ar: true });
      const resultado = decidirEntradaXR({ capacidades, plan });
      expect(resultado.hayModoInmersivo).toBe(true);
      expect(resultado.botones.length).toBe(2);
      expect(resultado.botones.map((b) => b.modo).sort()).toEqual(['ar-passthrough', 'vr-inmersivo']);
      expect(resultado.aviso).toBeNull();
    });

    it('en Quest solo con VR devuelve un botón VR', () => {
      const { capacidades, plan } = aparato(UA_QUEST, { vr: true, ar: false });
      const resultado = decidirEntradaXR({ capacidades, plan });
      expect(resultado.hayModoInmersivo).toBe(true);
      expect(resultado.botones.length).toBe(1);
      expect(resultado.botones[0].modo).toBe('vr-inmersivo');
    });

    it('en iPhone no devuelve botones y da aviso honesto', () => {
      const { capacidades, plan } = aparato(UA_IPHONE, { tieneXR: false, vr: false });
      const resultado = decidirEntradaXR({ capacidades, plan });
      expect(resultado.hayModoInmersivo).toBe(false);
      expect(resultado.botones.length).toBe(0);
      expect(resultado.aviso).toContain('Safari en iPhone no ofrece AR ni VR web');
    });

    it('sin https devuelve aviso de contexto inseguro', () => {
      const { capacidades, plan } = aparato(UA_QUEST, { seguro: false, tieneXR: false, vr: false });
      const resultado = decidirEntradaXR({ capacidades, plan, sinSeguro: true });
      expect(resultado.hayModoInmersivo).toBe(false);
      expect(resultado.aviso).toContain('https');
    });

    it('mientras sondea devuelve "Comprobando tu visor…"', () => {
      const { capacidades, plan } = aparato(UA_QUEST, { vr: true, ar: true });
      const resultado = decidirEntradaXR({ capacidades, plan, sondeando: true });
      expect(resultado.botones.length).toBe(0);
      expect(resultado.aviso).toBe('Comprobando tu visor…');
    });

    it('modo preferido filtra la lista', () => {
      const { capacidades, plan } = aparato(UA_QUEST, { vr: true, ar: true });
      const resultado = decidirEntradaXR({ capacidades, plan, modoPreferido: 'vr-inmersivo' });
      expect(resultado.botones.length).toBe(1);
      expect(resultado.botones[0].modo).toBe('vr-inmersivo');
    });

    it('modo preferido inválido no filtra', () => {
      const { capacidades, plan } = aparato(UA_QUEST, { vr: true, ar: true });
      const resultado = decidirEntradaXR({ capacidades, plan, modoPreferido: 'auto' });
      expect(resultado.botones.length).toBe(2);
    });
  });

  describe('etiquetaBotonUnico', () => {
    it('devuelve la etiqueta del único botón', () => {
      expect(etiquetaBotonUnico([{ modo: 'vr-inmersivo', etiqueta: 'Entrar en VR' }])).toBe('Entrar en VR');
      expect(etiquetaBotonUnico([{ modo: 'ar-passthrough', etiqueta: 'Entrar en AR' }])).toBe('Entrar en AR');
    });
    it('devuelve genérico si hay varios', () => {
      expect(etiquetaBotonUnico([
        { modo: 'vr-inmersivo', etiqueta: 'Entrar en VR' },
        { modo: 'ar-passthrough', etiqueta: 'Entrar en AR' },
      ])).toBe('Entrar en XR');
    });
    it('devuelve genérico si no hay botones', () => {
      expect(etiquetaBotonUnico([])).toBe('Entrar en XR');
    });
  });

  describe('debeMostrarFlotante', () => {
    it('muestra flotante si hay modo inmersivo', () => {
      expect(debeMostrarFlotante(true)).toBe(true);
    });
    it('no muestra flotante si no hay modo inmersivo', () => {
      expect(debeMostrarFlotante(false)).toBe(false);
    });
  });

  describe('debeMostrarAvisoInsertado', () => {
    it('muestra aviso si no hay modo inmersivo y hay aviso', () => {
      expect(debeMostrarAvisoInsertado('Sin VR', false)).toBe(true);
    });
    it('no muestra aviso si hay modo inmersivo', () => {
      expect(debeMostrarAvisoInsertado('Sin VR', true)).toBe(false);
    });
    it('no muestra aviso si no hay aviso', () => {
      expect(debeMostrarAvisoInsertado(null, false)).toBe(false);
    });
  });
});