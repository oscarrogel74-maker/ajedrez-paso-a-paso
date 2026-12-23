import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as d from '../src/data/db.ts';
import { AJUSTES_INICIALES, type Perfil } from '../src/data/types.ts';
import { crearTarjeta } from '../src/domain/repaso.ts';

const perfil = (id: string, nombre: string): Perfil => ({
  id, nombre, avatar: { pieza: 'wN', color: 1 }, audience: 'adult', creado: Number(id), ajustes: AJUSTES_INICIALES,
});

beforeEach(async () => {
  for (const p of await d.listarPerfiles()) await d.borrarPerfil(p.id);
});

describe('perfiles y progreso', () => {
  it('cada perfil tiene su propio avance y sus sesiones', async () => {
    await d.guardarPerfil(perfil('1', 'Uno'));
    await d.guardarPerfil(perfil('2', 'Dos'));
    await d.registrarAvance('1', 'leccion:a', 0.5, false);
    await d.guardarSesion('1', 'leccion:b', { indice: 3 });
    expect(await d.listarAvances('2')).toEqual([]);
    expect(await d.leerSesion('2', 'leccion:b')).toBeUndefined();
    expect((await d.leerSesion('1', 'leccion:b'))?.datos).toEqual({ indice: 3 });
  });
  it('conserva el mejor resultado y nunca pierde un aprobado', async () => {
    await d.registrarAvance('1', 'examen:0', 0.9, true);
    expect(await d.registrarAvance('1', 'examen:0', 0.4, false)).toMatchObject({ veces: 2, mejor: 0.9, aprobado: true });
  });
  it('borrar un perfil no toca a los demás', async () => {
    for (const id of ['1', '2']) {
      await d.guardarPerfil(perfil(id, id));
      await d.registrarAvance(id, 'leccion:a', 1, true);
    }
    await d.borrarPerfil('1');
    expect((await d.listarPerfiles()).map((p) => p.id)).toEqual(['2']);
    expect(await d.listarAvances('1')).toEqual([]);
    expect(await d.listarAvances('2')).toHaveLength(1);
  });
});

describe('copia de seguridad', () => {
  it('exporta, revisa sin escribir y restaura', async () => {
    await d.guardarPerfil(perfil('1', 'Uno'));
    await d.registrarAvance('1', 'leccion:a', 1, true);
    await d.guardarSesion('1', 'leccion:b', { indice: 2 });
    const texto = JSON.stringify(await d.exportar());
    await d.registrarAvance('1', 'leccion:c', 1, true);
    await d.guardarPerfil(perfil('2', 'Otro'));

    const r = await d.revisarRespaldo(texto);
    expect(r?.resumen.perfiles).toEqual([{ nombre: 'Uno', lecciones: 1, reemplaza: true }]);
    expect(await d.listarAvances('1')).toHaveLength(2);

    await d.importar(r!.respaldo);
    expect((await d.listarAvances('1')).map((a) => a.clave)).toEqual(['leccion:a']);
    expect((await d.leerSesion('1', 'leccion:b'))?.datos).toEqual({ indice: 2 });
    expect((await d.listarPerfiles()).map((p) => p.nombre)).toEqual(['Uno', 'Otro']);
  });
  it.each([['no es JSON', '{'], ['otro archivo', '{"a":1}'], ['versión futura', '{"app":"ajedrez-paso-a-paso","version":4,"fecha":1,"perfiles":[],"avances":[],"intentos":[],"sesiones":[]}']])(
    'rechaza %s', async (_n, t) => expect(await d.revisarRespaldo(t)).toBeNull());
});

describe('de la fase 1 a la fase 2', () => {
  const avance = { perfilId: '7', clave: 'leccion:0-02-torre', veces: 1, mejor: 1, aprobado: true, fecha: 5 };
  it('actualiza la base de datos sin perder el avance guardado', async () => {
    vi.resetModules();
    const { IDBFactory } = await import('fake-indexeddb');
    vi.stubGlobal('indexedDB', new IDBFactory());
    const { openDB } = await import('idb');
    const v1 = await openDB('ajedrez-paso-a-paso', 1, {
      upgrade(b) {
        b.createObjectStore('perfiles', { keyPath: 'id' });
        b.createObjectStore('avances', { keyPath: ['perfilId', 'clave'] }).createIndex('perfil', 'perfilId');
        b.createObjectStore('intentos', { keyPath: 'id' }).createIndex('perfil', 'perfilId');
        b.createObjectStore('sesiones', { keyPath: ['perfilId', 'clave'] }).createIndex('perfil', 'perfilId');
        b.createObjectStore('meta');
      },
    });
    await v1.put('perfiles', perfil('7', 'Siete'));
    await v1.put('avances', avance);
    await v1.put('sesiones', { perfilId: '7', clave: 'leccion:0-03-alfil', datos: { indice: 4 }, fecha: 6 });
    v1.close();
    const nueva = await import('../src/data/db.ts');
    expect((await nueva.listarPerfiles()).map((p) => p.nombre)).toEqual(['Siete']);
    expect(await nueva.listarAvances('7')).toEqual([avance]);
    expect((await nueva.leerSesion('7', 'leccion:0-03-alfil'))?.datos).toEqual({ indice: 4 });
    expect(await nueva.listarRepasos('7')).toEqual([]);
    vi.unstubAllGlobals();
  });
  it('acepta una copia hecha en la fase 1', async () => {
    const texto = JSON.stringify({ app: 'ajedrez-paso-a-paso', version: 1, fecha: 9, perfiles: [perfil('7', 'Siete')], avances: [avance], intentos: [], sesiones: [] });
    const r = await d.revisarRespaldo(texto);
    await d.importar(r!.respaldo);
    expect(await d.listarAvances('7')).toEqual([avance]);
  });
  it('los repasos viajan en la copia y no pisan la memoria que ya existe', async () => {
    await d.guardarPerfil(perfil('1', 'Uno'));
    const t = crearTarjeta({ perfilId: '1', clave: 'ejercicio:a', grupo: 'leccion:a' }, { errores: 1, pistas: 0, revelado: false }, 1000);
    await d.agregarRepasos([t]);
    await d.agregarRepasos([{ ...t, veces: 99 }]);
    expect(await d.listarRepasos('1')).toEqual([t]);
    const r = await d.revisarRespaldo(JSON.stringify(await d.exportar()));
    await d.borrarPerfil('1');
    expect(await d.listarRepasos('1')).toEqual([]);
    await d.importar(r!.respaldo);
    expect(await d.listarRepasos('1')).toEqual([t]);
  });
});

describe('cierre en mitad de una escritura', () => {
  it('recupera la última acción y descarta lo dañado', async () => {
    const l: Record<string, string> = {};
    const metodos = {
      getItem: (k: string) => l[k] ?? null, setItem: (k: string, v: string) => { l[k] = v; }, removeItem: (k: string) => { delete l[k]; },
    };
    // Object.keys debe ver solo las claves guardadas, como en el navegador.
    vi.stubGlobal('localStorage', new Proxy(l, { get: (o, k) => metodos[k as keyof typeof metodos] ?? o[k as string] }));
    await d.guardarPerfil(perfil('1', 'Uno'));
    await d.guardarSesion('1', 'leccion:a', { indice: 1 });
    expect(Object.keys(l)).toEqual([]);
    l['pendiente:1|leccion:a'] = JSON.stringify({ perfilId: '1', clave: 'leccion:a', datos: { indice: 2 }, fecha: 5 });
    l['pendiente:1|leccion:b'] = '{roto';
    l['pendiente:9|leccion:a'] = JSON.stringify({ perfilId: '9', clave: 'leccion:a', datos: {}, fecha: 5 });
    await d.recuperarPendientes();
    expect((await d.leerSesion('1', 'leccion:a'))?.datos).toEqual({ indice: 2 });
    expect(await d.leerSesion('9', 'leccion:a')).toBeUndefined();
    expect(Object.keys(l)).toEqual([]);
    vi.unstubAllGlobals();
  });
});
