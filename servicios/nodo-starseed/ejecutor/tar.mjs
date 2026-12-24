// Lo justo de tar para meter y sacar UN archivo de un contenedor con la API de Docker.
export const nombreSeguro = (n) => typeof n === "string" && n.length > 0 && Buffer.byteLength(n) <= 99 && !/[/\0\n]/.test(n) && n !== "." && n !== "..";

export function tarDeArchivo(nombre, datos, usuario, ahora = Date.now()) {
  const c = Buffer.alloc(512);
  const octal = (n, largo) => `${n.toString(8).padStart(largo - 1, "0")}\0`;
  c.write(nombre, 0, 100);
  c.write(octal(0o644, 8), 100);
  c.write(octal(usuario, 8), 108);
  c.write(octal(usuario, 8), 116);
  c.write(octal(datos.length, 12), 124);
  c.write(octal(Math.floor(ahora / 1000), 12), 136);
  c.write("        0", 148);
  c.write("ustar\x0000", 257);
  c.write(`${c.reduce((s, b) => s + b, 0).toString(8).padStart(6, "0")}\0 `, 148);
  return Buffer.concat([c, datos, Buffer.alloc((512 - (datos.length % 512)) % 512 + 1024)]);
}

export function extraerDeTar(tar) {
  let i = 0;
  while (i + 512 <= tar.length && tar[i] !== 0) {
    const tipo = String.fromCharCode(tar[i + 156]);
    const largo = Number.parseInt(tar.toString("latin1", i + 124, i + 136).replace(/\0.*$/, "").trim(), 8) || 0;
    if (tipo === "0" || tipo === "\0") return tar.subarray(i + 512, i + 512 + largo);
    if (tipo !== "x" && tipo !== "g" && tipo !== "L") throw new Error("eso no es un archivo");
    i += 512 + Math.ceil(largo / 512) * 512;
  }
  throw new Error("no se encontró el archivo");
}
