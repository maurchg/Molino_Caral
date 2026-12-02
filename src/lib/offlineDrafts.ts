export interface BorradorLocal<T> {
  clave: string;
  etiqueta: string;
  datos: T;
  guardado_en: string;
}

const PREFIJO_BORRADOR = 'caral_erp_borrador_v1';
const PREFIJO_PENDIENTE = 'caral_erp_envio_pendiente_v1';
const PREFIJO_OPERACION = 'caral_erp_operacion_pendiente_v1';

export interface OperacionPendiente {
  id: string;
  metodo: string;
  url: string;
  cabeceras: Record<string, string>;
  cuerpo: string | null;
  contenido: ArrayBuffer | null;
  content_type: string | null;
  creado_en: string;
  usuario_id: string | null;
  requiere_confirmacion: boolean;
  ultimo_error?: string;
  legacyKey?: string;
}

const DB_NAME = 'caral-erp-offline';
const DB_VERSION = 1;
const STORE_OPERACIONES = 'operaciones';
let sincronizacionActiva: Promise<number> | null = null;

function claveFinal(prefijo: string, clave: string): string {
  return `${prefijo}:${clave}`;
}

function notificarCambioOffline(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('caral-offline-queue-change'));
  }
}

function abrirBaseOffline(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_OPERACIONES)) {
        database.createObjectStore(STORE_OPERACIONES, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir la cola offline.'));
  });
}

async function guardarEnBase(operacion: OperacionPendiente): Promise<void> {
  const database = await abrirBaseOffline();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_OPERACIONES, 'readwrite');
    transaction.objectStore(STORE_OPERACIONES).put(operacion);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('No se pudo guardar la operación offline.'));
    transaction.onabort = () => reject(transaction.error || new Error('Se canceló el guardado offline.'));
  });
  database.close();
}

function decodificarUsuario(token: string | undefined): string | null {
  if (!token) return null;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    return (JSON.parse(atob(padded)) as { sub?: string }).sub || null;
  } catch {
    return null;
  }
}

export function leerBorradorLocal<T>(clave: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(claveFinal(PREFIJO_BORRADOR, clave));
    if (!raw) return fallback;
    const borrador = JSON.parse(raw) as BorradorLocal<T>;
    return borrador.datos ?? fallback;
  } catch {
    return fallback;
  }
}

export function guardarBorradorLocal<T>(clave: string, etiqueta: string, datos: T): void {
  try {
    const borrador: BorradorLocal<T> = {
      clave,
      etiqueta,
      datos,
      guardado_en: new Date().toISOString(),
    };
    localStorage.setItem(claveFinal(PREFIJO_BORRADOR, clave), JSON.stringify(borrador));
  } catch {
    // El formulario sigue disponible aunque el navegador restrinja el almacenamiento.
  }
}

export function eliminarBorradorLocal(clave: string): void {
  try {
    localStorage.removeItem(claveFinal(PREFIJO_BORRADOR, clave));
  } catch {
    // No es necesario bloquear el flujo si el borrador ya no puede eliminarse.
  }
}

export function guardarEnvioPendiente<T>(clave: string, etiqueta: string, datos: T): void {
  try {
    const envio: BorradorLocal<T> = {
      clave,
      etiqueta,
      datos,
      guardado_en: new Date().toISOString(),
    };
    localStorage.setItem(claveFinal(PREFIJO_PENDIENTE, clave), JSON.stringify(envio));
    notificarCambioOffline();
  } catch {
    // El borrador normal conserva los datos aun si falla la cola de reintentos.
  }
}

export function leerEnvioPendiente<T>(clave: string): BorradorLocal<T> | null {
  try {
    const raw = localStorage.getItem(claveFinal(PREFIJO_PENDIENTE, clave));
    return raw ? JSON.parse(raw) as BorradorLocal<T> : null;
  } catch {
    return null;
  }
}

export function eliminarEnvioPendiente(clave: string): void {
  try {
    localStorage.removeItem(claveFinal(PREFIJO_PENDIENTE, clave));
    notificarCambioOffline();
  } catch {
    // No es necesario bloquear el flujo si el borrado falla.
  }
}

export async function contarEnviosPendientes(): Promise<number> {
  let cantidad = 0;
  try {
    const database = await abrirBaseOffline();
    cantidad = await new Promise<number>((resolve, reject) => {
      const transaction = database.transaction(STORE_OPERACIONES, 'readonly');
      const request = transaction.objectStore(STORE_OPERACIONES).count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
  } catch {
    // Contar también la cola antigua si IndexedDB está temporalmente indisponible.
  }
  try {
    for (let indice = 0; indice < localStorage.length; indice += 1) {
      const clave = localStorage.key(indice);
      if (clave?.startsWith(`${PREFIJO_OPERACION}:`)) cantidad += 1;
    }
  } catch {
    // La cola IndexedDB sigue siendo la fuente principal.
  }
  return cantidad;
}

export async function guardarOperacionPendiente(
  metodo: string,
  url: string,
  cabeceras: Record<string, string>,
  cuerpo: string | null,
  contenido: ArrayBuffer | null = null,
  contentType: string | null = null
): Promise<void> {
  const usuarioId = decodificarUsuario(cabeceras.authorization?.replace(/^Bearer\s+/i, ''));
  const cabecerasSinToken = { ...cabeceras };
  delete cabecerasSinToken.authorization;
  const operacion: OperacionPendiente = {
    id: typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    metodo,
    url,
    cabeceras: cabecerasSinToken,
    cuerpo,
    contenido,
    content_type: contentType,
    creado_en: new Date().toISOString(),
    usuario_id: usuarioId,
    requiere_confirmacion: typeof navigator !== 'undefined' && navigator.onLine,
  };
  await guardarEnBase(operacion);
  notificarCambioOffline();
}

export async function listarOperacionesPendientes(): Promise<OperacionPendiente[]> {
  const operaciones: OperacionPendiente[] = [];
  try {
    const database = await abrirBaseOffline();
    const guardadas = await new Promise<OperacionPendiente[]>((resolve, reject) => {
      const transaction = database.transaction(STORE_OPERACIONES, 'readonly');
      const request = transaction.objectStore(STORE_OPERACIONES).getAll();
      request.onsuccess = () => resolve(request.result as OperacionPendiente[]);
      request.onerror = () => reject(request.error);
    });
    operaciones.push(...guardadas);
    database.close();
  } catch {
    // Intentar recuperar elementos antiguos de localStorage.
  }
  try {
    for (let indice = 0; indice < localStorage.length; indice += 1) {
      const clave = localStorage.key(indice);
      if (!clave?.startsWith(`${PREFIJO_OPERACION}:`)) continue;
      const raw = localStorage.getItem(clave);
      if (!raw) continue;
      const anterior = JSON.parse(raw) as {
        id: string; metodo: string; url: string; cabeceras: Record<string, string>;
        cuerpo: string | null; contenido_base64?: string | null; content_type: string | null; creado_en: string;
      };
      const token = anterior.cabeceras.authorization?.replace(/^Bearer\s+/i, '');
      const bytes = anterior.contenido_base64
        ? Uint8Array.from(atob(anterior.contenido_base64), (caracter) => caracter.charCodeAt(0)).buffer
        : null;
      const cabecerasSinToken = { ...anterior.cabeceras };
      delete cabecerasSinToken.authorization;
      const operacion: OperacionPendiente = {
        ...anterior,
        cabeceras: cabecerasSinToken,
        contenido: bytes,
        usuario_id: decodificarUsuario(token),
        requiere_confirmacion: true,
        legacyKey: clave,
      };
      await guardarEnBase({ ...operacion, legacyKey: undefined });
      localStorage.removeItem(clave);
      operaciones.push({ ...operacion, legacyKey: undefined });
    }
  } catch {
    // Los elementos válidos de IndexedDB permanecen disponibles.
  }
  return operaciones.sort((a, b) => a.creado_en.localeCompare(b.creado_en));
}

export async function eliminarOperacionPendiente(operacion: OperacionPendiente): Promise<void> {
  if (operacion.legacyKey) {
    localStorage.removeItem(operacion.legacyKey);
  } else {
    const database = await abrirBaseOffline();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_OPERACIONES, 'readwrite');
      transaction.objectStore(STORE_OPERACIONES).delete(operacion.id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }
  notificarCambioOffline();
}

export async function reenviarOperacionesPendientes(
  usuarioId: string,
  accessToken: string,
  incluirRequierenConfirmacion = false
): Promise<number> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  if (sincronizacionActiva) return sincronizacionActiva;
  sincronizacionActiva = ejecutarSincronizacion(usuarioId, accessToken, incluirRequierenConfirmacion);
  try {
    return await sincronizacionActiva;
  } finally {
    sincronizacionActiva = null;
  }
}

async function ejecutarSincronizacion(
  usuarioId: string,
  accessToken: string,
  incluirRequierenConfirmacion: boolean
): Promise<number> {
  let reenviadas = 0;
  for (const operacion of await listarOperacionesPendientes()) {
    if (operacion.usuario_id !== usuarioId) continue;
    if (operacion.requiere_confirmacion && !incluirRequierenConfirmacion) break;
    try {
      const cuerpo: BodyInit | null = operacion.contenido || operacion.cuerpo;
      const cabeceras = { ...operacion.cabeceras };
      cabeceras.authorization = `Bearer ${accessToken}`;
      if (operacion.content_type && !cabeceras['content-type']) {
        cabeceras['content-type'] = operacion.content_type;
      }
      const response = await fetch(operacion.url, {
        method: operacion.metodo,
        headers: cabeceras,
        body: cuerpo,
      });
      if (!response.ok) {
        operacion.ultimo_error = `${response.status} ${response.statusText}`;
        operacion.requiere_confirmacion = true;
        if (!operacion.legacyKey) await guardarEnBase(operacion);
        break;
      }
      await eliminarOperacionPendiente(operacion);
      reenviadas += 1;
    } catch {
      operacion.ultimo_error = 'No se pudo conectar para sincronizar.';
      operacion.requiere_confirmacion = true;
      if (!operacion.legacyKey) await guardarEnBase(operacion);
      break;
    }
  }
  return reenviadas;
}

export function esFalloDeConexion(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!(err instanceof Error)) return false;
  const mensaje = err.message.toLowerCase();
  return /network|fetch|conexión|conexion|internet|timeout|failed to fetch|load failed|offline/.test(mensaje);
}
