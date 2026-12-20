/**
 * video-datos/hash-fragmento · detección de alteración de bytes dentro de un fragmento (SIM1217D).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Puro. Hash CRC-32 de 4 bytes para detectar alteraciones en los bytes de un fragmento.
 * El hash se envía en un campo `hash` opcional del JSON del fragmento (campo nuevo, compatible con receptores antiguos).
 * El receptor valida el hash y si falla, descarta el fragmento alterado.
 */

const CRC32_TABLE: number[] = new Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) !== 0 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c;
}

export const HASH_LENGTH = 4;

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function hashCrc32(data: Uint8Array): Uint8Array {
  const hash = crc32(data);
  return new Uint8Array([(hash >> 24) & 0xff, (hash >> 16) & 0xff, (hash >> 8) & 0xff, hash & 0xff]);
}

export function addHashFragmento(datos: Uint8Array): Uint8Array {
  const result = new Uint8Array(datos.length + HASH_LENGTH);
  result.set(datos, 0);
  result.set(hashCrc32(datos), datos.length);
  return result;
}

export function validarHashFragmento(datosConHash: Uint8Array): boolean {
  if (datosConHash.length < HASH_LENGTH) return false;
  const datos = datosConHash.slice(0, -HASH_LENGTH);
  const hashEsperado = crc32(datos);
  const hashLeido =
    ((datosConHash[datosConHash.length - HASH_LENGTH] << 24) |
      (datosConHash[datosConHash.length - HASH_LENGTH + 1] << 16) |
      (datosConHash[datosConHash.length - HASH_LENGTH + 2] << 8) |
      datosConHash[datosConHash.length - HASH_LENGTH + 3]) >>> 0;
  return hashLeido === hashEsperado && datos.length > 0;
}