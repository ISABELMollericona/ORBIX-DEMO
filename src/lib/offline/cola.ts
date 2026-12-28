// Cola de envíos pendientes, guardada en este equipo (IndexedDB). Solo se usa en el navegador.
import type { Envio } from "./tipos";

const store = "envios";
export const cambioEvento = "orbix-pendientes";

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("orbix-sin-conexion", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(store, { keyPath: "id" }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (objects: IDBObjectStore) => IDBRequest<T>) {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(store, mode);
      const request = work(transaction.objectStore(store));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function listarEnvios() {
  const all = await run<Envio[]>("readonly", (objects) => objects.getAll());
  return all.sort((left, right) => left.creado.localeCompare(right.creado));
}

export async function guardarEnvio(envio: Envio) {
  await run("readwrite", (objects) => objects.put(envio));
  window.dispatchEvent(new Event(cambioEvento));
}

/** No se borra: queda como descartado. */
export async function descartarEnvio(envio: Envio) {
  await guardarEnvio({ ...envio, estado: "descartado" });
}

export const usuarioActual = () => Number(window.localStorage.getItem("orbix_usuario")) || 0;
export const recordarUsuario = (id: number) => window.localStorage.setItem("orbix_usuario", String(id));
