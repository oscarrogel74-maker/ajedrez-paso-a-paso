import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Tarjeta } from '../domain/repaso.ts';
import { AJUSTES_INICIALES, Respaldo, Sesion, type Avance, type Intento, type Juego, type Perfil } from './types.ts';

interface Esquema extends DBSchema {
  perfiles: { key: string; value: Perfil };
  avances: { key: [string, string]; value: Avance; indexes: { perfil: string } };
  intentos: { key: string; value: Intento; indexes: { perfil: string } };
  sesiones: { key: [string, string]; value: Sesion; indexes: { perfil: string } };
  repasos: { key: [string, string]; value: Tarjeta; indexes: { perfil: string } };
  juegos: { key: string; value: Juego; indexes: { perfil: string } };
  meta: { key: string; value: string };
}

const DEL_PERFIL = ['avances', 'intentos', 'sesiones', 'repasos', 'juegos'] as const;

let conexion: Promise<IDBPDatabase<Esquema>> | null = null;

export function db(): Promise<IDBPDatabase<Esquema>> {
  conexion ??= openDB<Esquema>('ajedrez-paso-a-paso', 3, {
    // Cada fase agrega almacenes subiendo la versión, sin tocar lo guardado.
    upgrade(d, anterior) {
      if (anterior < 1) {
        d.createObjectStore('perfiles', { keyPath: 'id' });
        d.createObjectStore('avances', { keyPath: ['perfilId', 'clave'] }).createIndex('perfil', 'perfilId');
        d.createObjectStore('intentos', { keyPath: 'id' }).createIndex('perfil', 'perfilId');
        d.createObjectStore('sesiones', { keyPath: ['perfilId', 'clave'] }).createIndex('perfil', 'perfilId');
        d.createObjectStore('meta');
      }
      if (anterior < 2) d.createObjectStore('repasos', { keyPath: ['perfilId', 'clave'] }).createIndex('perfil', 'perfilId');
      if (anterior < 3) d.createObjectStore('juegos', { keyPath: 'id' }).createIndex('perfil', 'perfilId');
    },
    // Otra ventana con la versión vieja impide actualizar: se avisa en pantalla en vez de quedar en blanco.
    blocked: () => void globalThis.dispatchEvent?.(new Event('datos-bloqueados')),
    // Y esta ventana no estorba a una versión futura.
    blocking: (_a, _b, e) => { (e.target as IDBDatabase).close(); conexion = null; },
  });
  return conexion;
}

/** Un perfil guardado por una versión anterior recibe los ajustes que todavía no existían. */
export const listarPerfiles = async (): Promise<Perfil[]> =>
  (await (await db()).getAll('perfiles')).map((p) => ({ ...p, ajustes: { ...AJUSTES_INICIALES, ...p.ajustes } })).sort((a, b) => a.creado - b.creado);
export const guardarPerfil = async (p: Perfil) => void (await (await db()).put('perfiles', p));

export async function borrarPerfil(id: string): Promise<void> {
  const tx = (await db()).transaction(['perfiles', ...DEL_PERFIL], 'readwrite');
  await tx.objectStore('perfiles').delete(id);
  for (const nombre of DEL_PERFIL) {
    const almacen = tx.objectStore(nombre);
    for (const clave of await almacen.index('perfil').getAllKeys(id)) await almacen.delete(clave as never);
  }
  await tx.done;
}

export const leerActivo = async () => (await db()).get('meta', 'perfil-activo');
export async function fijarActivo(id: string | null): Promise<void> {
  const d = await db();
  if (id) await d.put('meta', id, 'perfil-activo');
  else await d.delete('meta', 'perfil-activo');
}

export const listarAvances = async (perfilId: string) => (await db()).getAllFromIndex('avances', 'perfil', perfilId);

export async function registrarAvance(perfilId: string, clave: string, proporcion: number, aprobado: boolean): Promise<Avance> {
  const tx = (await db()).transaction('avances', 'readwrite');
  const previo = await tx.store.get([perfilId, clave]);
  const nuevo: Avance = {
    perfilId, clave, veces: (previo?.veces ?? 0) + 1, mejor: Math.max(previo?.mejor ?? 0, proporcion),
    aprobado: (previo?.aprobado ?? false) || aprobado, fecha: Date.now(),
  };
  await tx.store.put(nuevo);
  await tx.done;
  return nuevo;
}

export const registrarIntento = async (i: Omit<Intento, 'id' | 'fecha'>) =>
  void (await (await db()).put('intentos', { ...i, id: crypto.randomUUID(), fecha: Date.now() }));
export const listarIntentos = async (perfilId: string) => (await db()).getAllFromIndex('intentos', 'perfil', perfilId);

export const listarRepasos = async (perfilId: string) => (await db()).getAllFromIndex('repasos', 'perfil', perfilId);
export async function guardarRepasos(tarjetas: Tarjeta[]): Promise<void> {
  if (!tarjetas.length) return;
  const tx = (await db()).transaction('repasos', 'readwrite');
  await Promise.all([...tarjetas.map((t) => tx.store.put(t)), tx.done]);
}
/** Agrega tarjetas nuevas sin pisar la memoria de las que ya existen. */
export async function agregarRepasos(tarjetas: Tarjeta[]): Promise<void> {
  if (!tarjetas.length) return;
  const tx = (await db()).transaction('repasos', 'readwrite');
  for (const t of tarjetas) if (!(await tx.store.get([t.perfilId, t.clave]))) await tx.store.put(t);
  await tx.done;
}

/** Partidas contra la máquina, de la más reciente a la más antigua. */
export const listarJuegos = async (perfilId: string) => (await (await db()).getAllFromIndex('juegos', 'perfil', perfilId)).sort((a, b) => b.fecha - a.fecha);
export const leerJuego = async (id: string) => (await db()).get('juegos', id);
/** Guarda una partida terminada. Si ya estaba, no pisa su revisión. */
export async function guardarJuego(j: Juego): Promise<void> {
  const tx = (await db()).transaction('juegos', 'readwrite');
  const previo = await tx.store.get(j.id);
  await tx.store.put(previo?.momentos && !j.momentos ? previo : j);
  await tx.done;
}

export const leerSesion = async (perfilId: string, clave: string) => (await db()).get('sesiones', [perfilId, clave]);
export const listarSesiones = async (perfilId: string) => (await db()).getAllFromIndex('sesiones', 'perfil', perfilId);

/*
 * IndexedDB escribe de forma asíncrona: si la página se cierra en ese instante, la última jugada se perdería.
 * Por eso cada estado pasa antes por localStorage, que es síncrono, y se quita al confirmarse la escritura.
 */
const DIARIO = 'pendiente:';
const almacen = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export async function guardarSesion(perfilId: string, clave: string, datos: unknown): Promise<void> {
  const sesion: Sesion = { perfilId, clave, datos, fecha: Date.now() };
  const texto = JSON.stringify(sesion);
  const k = `${DIARIO}${perfilId}|${clave}`;
  try {
    almacen()?.setItem(k, texto);
  } catch {
    // Sin espacio en localStorage: queda la escritura normal.
  }
  await (await db()).put('sesiones', sesion);
  if (almacen()?.getItem(k) === texto) almacen()?.removeItem(k);
}

export async function borrarSesion(perfilId: string, clave: string): Promise<void> {
  almacen()?.removeItem(`${DIARIO}${perfilId}|${clave}`);
  await (await db()).delete('sesiones', [perfilId, clave]);
}

/** Al abrir la app: pasa a IndexedDB lo que quedó a medio escribir. */
export async function recuperarPendientes(): Promise<void> {
  const l = almacen();
  if (!l) return;
  for (const k of Object.keys(l).filter((x) => x.startsWith(DIARIO))) {
    let crudo: unknown;
    try {
      crudo = JSON.parse(l.getItem(k) ?? '');
    } catch {
      crudo = null;
    }
    const s = Sesion.safeParse(crudo);
    if (s.success && (await (await db()).get('perfiles', s.data.perfilId))) await (await db()).put('sesiones', s.data);
    l.removeItem(k);
  }
}

/* ---------- copia de seguridad ---------- */

export async function exportar(): Promise<Respaldo> {
  const d = await db();
  const [perfiles, avances, intentos, sesiones, repasos, juegos] = await Promise.all([
    d.getAll('perfiles'), d.getAll('avances'), d.getAll('intentos'), d.getAll('sesiones'), d.getAll('repasos'), d.getAll('juegos'),
  ]);
  return { app: 'ajedrez-paso-a-paso', version: 3, fecha: Date.now(), perfiles, avances, intentos, sesiones, repasos, juegos };
}

export interface ResumenRespaldo {
  fecha: number;
  perfiles: { nombre: string; lecciones: number; reemplaza: boolean }[];
}

/** Valida el archivo y describe qué cambiaría, sin escribir nada. */
export async function revisarRespaldo(texto: string): Promise<{ respaldo: Respaldo; resumen: ResumenRespaldo } | null> {
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return null;
  }
  const r = Respaldo.safeParse(crudo);
  if (!r.success || r.data.perfiles.length === 0) return null;
  const actuales = new Set((await listarPerfiles()).map((p) => p.id));
  return {
    respaldo: r.data,
    resumen: {
      fecha: r.data.fecha,
      perfiles: r.data.perfiles.map((p) => ({
        nombre: p.nombre,
        lecciones: r.data.avances.filter((a) => a.perfilId === p.id && a.clave.startsWith('leccion:')).length,
        reemplaza: actuales.has(p.id),
      })),
    },
  };
}

/** Restaura los perfiles del archivo. Los que no están en él no se tocan. Todo o nada. */
export async function importar(r: Respaldo): Promise<void> {
  const tx = (await db()).transaction(['perfiles', ...DEL_PERFIL], 'readwrite');
  const ids = new Set(r.perfiles.map((p) => p.id));
  for (const id of ids)
    for (const nombre of DEL_PERFIL) {
      const almacen = tx.objectStore(nombre);
      for (const clave of await almacen.index('perfil').getAllKeys(id)) await almacen.delete(clave as never);
    }
  const mios = <T extends { perfilId: string }>(xs: T[]) => xs.filter((x) => ids.has(x.perfilId));
  await Promise.all([
    ...r.perfiles.map((p) => tx.objectStore('perfiles').put(p)),
    ...mios(r.avances).map((a) => tx.objectStore('avances').put(a)),
    ...mios(r.intentos).map((i) => tx.objectStore('intentos').put(i)),
    ...mios(r.sesiones).map((s) => tx.objectStore('sesiones').put(s)),
    ...mios(r.repasos).map((t) => tx.objectStore('repasos').put(t)),
    ...mios(r.juegos).map((j) => tx.objectStore('juegos').put(j)),
    tx.done,
  ]);
}

/** Pide al navegador que no borre los datos si falta espacio. */
export async function pedirPersistencia(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
export async function esPersistente(): Promise<boolean> {
  return (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
}
