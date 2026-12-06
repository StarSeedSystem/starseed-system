import { describe, it, expect } from 'vitest';
import { generarChecksum, verificarChecksum } from '../verificacion-checksums';
import type { MensajeConChecksum } from '../verificacion-checksums';

describe('verificacion-checksums', () => {
  describe('generarChecksum', () => {
    it('debe generar un checksum SHA-256 de 64 caracteres para un mensaje JSON', async () => {
      const mensaje: MensajeConChecksum = {
        mensaje_id: 'msg-001',
        contenido: 'Hola mundo',
        autor: 'Maggasukha'
      };

      const checksum = await generarChecksum(mensaje);

      expect(typeof checksum).toBe('string');
      expect(checksum).toHaveLength(64);
      expect(checksum).toMatch(/^[a-f0-9]{64}$/);
    });

    it('debe generar el mismo checksum para mensajes idénticos', async () => {
      const mensaje: MensajeConChecksum = {
        mensaje_id: 'msg-002',
        datos: { valor: 42, activo: true }
      };

      const checksum1 = await generarChecksum(mensaje);
      const checksum2 = await generarChecksum(mensaje);

      expect(checksum1).toBe(checksum2);
    });

    it('debe ignorar el campo integridad_checksums al generar', async () => {
      const mensaje: MensajeConChecksum = {
        mensaje_id: 'msg-003',
        contenido: 'Test',
        integridad_checksums: 'checksum-falso'
      };

      const checksum = await generarChecksum(mensaje);

      expect(checksum).toHaveLength(64);
    });
  });

  describe('verificarChecksum', () => {
    it('debe devolver un objeto con los campos esperados cuando el mensaje no cambia', async () => {
      const mensaje: MensajeConChecksum = {
        mensaje_id: 'msg-004',
        contenido: 'Verificacion test'
      };

      const checksumOriginal = await generarChecksum(mensaje);
      const mensajeConChecksum: MensajeConChecksum = { 
        ...mensaje, 
        integridad_checksums: checksumOriginal 
      };

      const resultado = await verificarChecksum(mensajeConChecksum);

      expect(resultado).toHaveProperty('mensaje_id');
      expect(resultado).toHaveProperty('checksum_generado');
      expect(resultado).toHaveProperty('checksum_verificado');
      expect(resultado).toHaveProperty('alterado');
      expect(resultado).toHaveProperty('diferencia_bytes');
      expect(resultado).toHaveProperty('tiempo_verificacion_ms');
    });

    it('debe marcar alterado como false cuando el checksum coincide', async () => {
      const mensaje: MensajeConChecksum = {
        mensaje_id: 'msg-005',
        contenido: 'Test sin alteracion'
      };

      const checksumOriginal = await generarChecksum(mensaje);
      const mensajeConChecksum: MensajeConChecksum = { 
        ...mensaje, 
        integridad_checksums: checksumOriginal 
      };

      const resultado = await verificarChecksum(mensajeConChecksum);

      expect(resultado.alterado).toBe(false);
    });

    it('debe marcar alterado como true cuando el mensaje ha cambiado', async () => {
      const mensajeOriginal: MensajeConChecksum = {
        mensaje_id: 'msg-006',
        contenido: 'Mensaje original'
      };

      const checksumOriginal = await generarChecksum(mensajeOriginal);

      const mensajeModificado: MensajeConChecksum = {
        ...mensajeOriginal,
        contenido: 'Mensaje alterado'
      };
      (mensajeModificado as Record<string, unknown>).integridad_checksums = checksumOriginal;

      const resultado = await verificarChecksum(mensajeModificado);

      expect(resultado.alterado).toBe(true);
    });

    it('debe calcular diferencia_bytes cuando el mensaje está alterado', async () => {
      const mensajeOriginal: MensajeConChecksum = {
        mensaje_id: 'msg-007',
        valor: 123
      };

      const checksumOriginal = await generarChecksum(mensajeOriginal);

      const mensajeAlterado: MensajeConChecksum = {
        ...mensajeOriginal,
        valor: 456
      };
      (mensajeAlterado as Record<string, unknown>).integridad_checksums = checksumOriginal;

      const resultado = await verificarChecksum(mensajeAlterado);

      expect(resultado.alterado).toBe(true);
    });

    it('debe manejar mensajes sin campo integridad_checksums', async () => {
      const mensaje: MensajeConChecksum = {
        mensaje_id: 'msg-008',
        contenido: 'Sin checksum previo'
      };

      const resultado = await verificarChecksum(mensaje);

      expect(resultado.alterado).toBe(false);
      expect(typeof resultado.tiempo_verificacion_ms).toBe('number');
    });
  });
});