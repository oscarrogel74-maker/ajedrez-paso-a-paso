import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as d from '../src/data/db.ts';
import { AJUSTES_INICIALES, type Perfil } from '../src/data/types.ts';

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
  it.each([['no es JSON', '{'], ['otro archivo', '{"a":1}'], ['versión futura', '{"app":"ajedrez-paso-a-paso","version":2}']])(
    'rechaza %s', async (_n, t) => expect(await d.revisarRespaldo(t)).toBeNull());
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
