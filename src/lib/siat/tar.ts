import { gzip } from "./soap";

/** TAR (ustar) mínimo en memoria + gzip: reemplaza PharData + gzencode del original. */
function cabecera(nombre: string, size: number, mtime: number): Buffer {
  const h = Buffer.alloc(512);
  const nb = Buffer.from(nombre, "utf8");
  if (nb.length > 100) throw new Error("Nombre de archivo demasiado largo para tar: " + nombre);
  nb.copy(h, 0);
  const oct = (v: number, len: number) => v.toString(8).padStart(len - 1, "0") + "\0";
  h.write(oct(0o644, 8), 100, "ascii"); h.write(oct(0, 8), 108, "ascii"); h.write(oct(0, 8), 116, "ascii");
  h.write(oct(size, 12), 124, "ascii"); h.write(oct(mtime, 12), 136, "ascii");
  h.write("        ", 148, "ascii"); // checksum con espacios
  h.write("0", 156, "ascii"); h.write("ustar\0", 257, "ascii"); h.write("00", 263, "ascii");
  let sum = 0; for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, "ascii");
  return h;
}

export function crearTar(archivos: { nombre: string; contenido: string | Buffer }[]): Buffer {
  const partes: Buffer[] = [];
  const mtime = Math.floor(Date.now() / 1000);
  for (const a of archivos) {
    const data = Buffer.isBuffer(a.contenido) ? a.contenido : Buffer.from(a.contenido, "utf8");
    partes.push(cabecera(a.nombre, data.length, mtime), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  partes.push(Buffer.alloc(1024));
  return Buffer.concat(partes);
}
export const crearTarGz = (archivos: { nombre: string; contenido: string | Buffer }[]) => gzip(crearTar(archivos));
