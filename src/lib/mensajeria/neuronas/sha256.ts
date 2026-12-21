/**
 * Cálculo puro de SHA-256 de un Blob.
 * Entrada: un Blob con el contenido del archivo recibido.
 * Salida: hash SHA-256 en hexadecencia de 64 caracteres.
 * Sin efectoslaterales: solo usa crypto.subtle.digest sobre el arrayBuffer del blob.
 */
export async function calcularSha256(blob: Blob): Promise<string> {
    const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}