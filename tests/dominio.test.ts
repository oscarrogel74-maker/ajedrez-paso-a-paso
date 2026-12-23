import { describe, expect, it } from 'vitest';
import { abrir, INICIAL, inicioDe, minimoRecorrido, problemasFen } from '../src/domain/board.ts';
import { explicarIlegal, metodoSalida } from '../src/domain/explain.ts';
import { alcanza, estadoDe, juzgarJugada, refutarOpcion } from '../src/domain/judge.ts';
import { formatSan, speakSan } from '../src/domain/notation.ts';
import { contarPalabras, parseTexto, textoPlano, textoVoz } from '../src/domain/richtext.ts';
import type { Ejercicio, Posicion } from '../src/domain/schema.ts';

describe('notación', () => {
  it('traduce sin confundir R (torre en inglés) con R (rey en español)', () => {
    expect(formatSan('Rxd8+', 'es')).toBe('Txd8+');
    expect(formatSan('Kd8', 'es')).toBe('Rd8');
    expect(formatSan('Nbd7', 'es')).toBe('Cbd7');
    expect(formatSan('exd8=Q#', 'es')).toBe('exd8=D#');
    expect(formatSan('Bb5', 'es')).toBe('Ab5');
    expect(formatSan('O-O-O', 'es')).toBe('O-O-O');
    expect(formatSan('Qh5', 'figurine')).toBe('♕h5');
    expect(formatSan('Rxd8+', 'en')).toBe('Rxd8+');
  });
  it('lee jugadas en voz alta', () => {
    expect(speakSan('Nf3')).toBe('caballo f 3');
    expect(speakSan('Rxd8+')).toBe('torre captura d 8, jaque');
    expect(speakSan('e8=Q#')).toBe('peón e 8 y corona dama, jaque mate');
    expect(speakSan('O-O')).toBe('enroque corto');
  });
  it('interpreta las marcas de texto', () => {
    const t = 'Juega {m:Nf3} en la {t:columna|columnas} f.';
    expect(parseTexto(t)).toHaveLength(5);
    expect(textoPlano(t, 'es')).toBe('Juega Cf3 en la columnas f.');
    expect(textoVoz('Ve a e4')).toBe('Ve a e 4');
    expect(contarPalabras(t)).toBe(6);
  });
});

describe('legalidad de posiciones', () => {
  it.each([
    ['falta un rey', '8/8/8/8/8/8/8/K7 w - - 0 1'],
    ['rey del otro bando en jaque', '4k3/8/8/8/8/8/8/K3R3 w - - 0 1'],
    ['enroque sin torre', '4k3/8/8/8/8/8/8/4K3 w K - 0 1'],
    ['peón en la última fila', 'P3k3/8/8/8/8/8/8/4K3 w - - 0 1'],
    ['al paso sin peón', '4k3/8/8/8/8/8/8/4K3 w - e6 0 1'],
    ['nueve peones', '4k3/8/8/8/8/P7/PPPPPPPP/4K3 w - - 0 1'],
  ])('rechaza: %s', (_n, fen) => expect(problemasFen(fen)).not.toEqual([]));
  it('acepta la posición inicial', () =>
    expect(problemasFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toEqual([]));
});

describe('explicación de jugadas ilegales', () => {
  const casos: [string, string, string, string, RegExp][] = [
    ['torre en diagonal', '4k3/8/8/8/3R4/8/8/4K3 w - - 0 1', 'd4', 'e5', /línea recta/],
    ['pieza en medio', '4k3/8/8/3P4/8/8/8/3RK3 w - - 0 1', 'd1', 'd8', /en el camino, en d5/],
    ['peón bloqueado', '4k3/8/8/8/4p3/4P3/8/4K3 w - - 0 1', 'e3', 'e4', /bloqueado/],
    ['peón en diagonal sin captura', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2', 'd3', /solo va en diagonal cuando captura/],
    ['peón hacia atrás', '4k3/8/8/4P3/8/8/8/4K3 w - - 0 1', 'e5', 'e4', /nunca retrocede/],
    ['rey a casilla atacada', '3rk3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1', 'd1', /torre de d8 vigila d1/],
    ['pieza clavada', '4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1', 'e2', 'd3', /torre de e8 daría jaque/],
    ['ignora el jaque', '4r1k1/8/8/8/8/8/8/R3K3 w - - 0 1', 'a1', 'a8', /en jaque por la torre de e8/],
    ['enroque con paso atacado', '4k3/8/b7/8/8/8/5PPP/4K2R w K - 0 1', 'e1', 'g1', /pasaría por f1/],
    ['enroque en jaque', '4k3/8/8/8/1b6/8/5PPP/4K2R w K - 0 1', 'e1', 'g1', /en jaque/],
    ['enroque con pieza en medio', '4k3/8/8/8/8/8/5PPP/4KB1R w K - 0 1', 'e1', 'g1', /en f1/],
    ['enroque sin derecho', '4k3/8/8/8/8/8/5PPP/4K2R w - - 0 1', 'e1', 'g1', /ya se movieron/],
  ];
  it.each(casos)('%s', (_n, fen, from, to, espera) => {
    expect(abrir(fen).moves({ verbose: true }).some((m) => m.from === from && m.to === to)).toBe(false);
    expect(explicarIlegal(fen, { from, to }).texto).toMatch(espera);
  });
});

const pos = (fen: string, extra: Partial<Posicion> = {}): Posicion => ({ id: 'p', fen, tipo: 'legal', fuente: { tipo: 'construida' }, ...extra });
const ej = (objetivo: Ejercicio['objetivo']): Ejercicio => ({ id: 'e', tema: 't', posicion: 'p', enunciado: '', objetivo, pistas: ['a', 'b'], exito: 'ok' });
const jugar = (o: Ejercicio['objetivo'], p: Posicion, from: string, to: string, promotion?: string) =>
  juzgarJugada(ej(o), p, { fen: inicioDe(p).fen, visitadas: [], jugadas: [] }, { from, to, ...(promotion ? { promotion } : {}) });

describe('juez de jugadas', () => {
  it('enroque corto y largo', () => {
    const p = pos('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(jugar({ tipo: 'enroque', lado: 'corto', soluciones: ['O-O'] }, p, 'e1', 'g1')).toMatchObject({ tipo: 'correcta', san: 'O-O' });
    const r = jugar({ tipo: 'enroque', lado: 'corto', soluciones: ['O-O'] }, p, 'e1', 'c1');
    expect(r).toMatchObject({ tipo: 'incorrecta', retro: { texto: expect.stringMatching(/enroque largo/) } });
  });
  it('captura al paso, y solo tras el avance doble', () => {
    const o = { tipo: 'al-paso', soluciones: ['exd6'] } as const;
    const si = pos('4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', { previa: 'd7d5' });
    const r = jugar({ ...o, soluciones: ['exd6'] }, si, 'e5', 'd6');
    expect(r).toMatchObject({ tipo: 'correcta' });
    if (r.tipo === 'correcta') expect(abrir(r.fen).get('d5')).toBeUndefined();
    const no = pos('4k3/8/3p4/4P3/8/8/8/4K3 b - - 0 1', { previa: 'd6d5' });
    expect(jugar({ ...o, soluciones: ['exd6'] }, no, 'e5', 'd6').tipo).toBe('ilegal');
  });
  it('coronación: exige la pieza pedida y detecta el ahogado', () => {
    const p = pos('8/1P6/k7/8/1K6/8/8/8 w - - 0 1');
    const o = { tipo: 'mejor-jugada' as const, soluciones: ['b8=R'] };
    expect(jugar(o, p, 'b7', 'b8', 'r').tipo).toBe('correcta');
    expect(jugar(o, p, 'b7', 'b8', 'q')).toMatchObject({ tipo: 'incorrecta', retro: { texto: expect.stringMatching(/^Ahogado/) } });
  });
  it('mate: enseña la respuesta que lo refuta', () => {
    const p = pos('6k1/pp1R1p2/6pK/1Pr5/6P1/8/8/8 b - - 7 45', { previa: 'c5b5' });
    const o = { tipo: 'mate' as const, en: 1 as const, soluciones: ['Rd8#'] };
    expect(jugar(o, p, 'd7', 'd8').tipo).toBe('correcta');
    expect(jugar(o, p, 'd7', 'b7')).toMatchObject({ tipo: 'incorrecta', retro: { texto: expect.stringMatching(/no está atacado/) } });
    const q = jugar({ tipo: 'mate', en: 1, soluciones: ['Ra8#'] }, pos('4k3/8/8/8/8/8/8/R5K1 w - - 0 1'), 'a1', 'a8');
    expect(q).toMatchObject({ tipo: 'incorrecta', retro: { texto: expect.stringMatching(/el rey escapa a/), fenError: expect.any(String) } });
  });
  it('en un recorrido solo se mueve la pieza que se practica', () => {
    const p = pos('8/8/8/8/8/8/PPPPPPPP/6N1 w - - 0 1', { tipo: 'sandbox' });
    const o = { tipo: 'recorrido' as const, desde: 'g1', metas: ['f3'], maxJugadas: 1 };
    expect(jugar(o, p, 'f2', 'f3')).toMatchObject({ tipo: 'ilegal', retro: { texto: 'En este ejercicio mueve solo el caballo.' } });
    expect(jugar(o, p, 'g1', 'f3')).toMatchObject({ tipo: 'correcta', completo: true });
  });
});

describe('cálculos sobre la posición', () => {
  it('distingue mate, ahogado, jaque y normal', () => {
    expect(estadoDe(abrir('k7/2Q5/2K5/8/8/8/8/8 b - - 0 1'))).toBe('ahogado');
    expect(estadoDe(abrir('k6R/8/K7/8/8/8/8/8 b - - 0 1'))).toBe('mate');
    expect(estadoDe(abrir('4r1k1/8/8/8/8/8/8/4K3 w - - 0 1'))).toBe('jaque');
    expect(estadoDe(abrir('k7/2Q4p/2K5/8/8/8/8/8 b - - 0 1'))).toBe('normal');
  });
  it('clasifica las salidas del jaque', () => {
    const fen = '7k/5R2/8/B7/8/8/8/4r1K1 w - - 0 1';
    const por = (san: string) => metodoSalida(fen, abrir(fen).moves({ verbose: true }).find((m) => m.san === san)!);
    expect([por('Bxe1'), por('Rf1'), por('Kg2')]).toEqual(['capturar', 'bloquear', 'mover']);
  });
  it('un alfil no cambia de color y un peón no vuelve', () => {
    expect(alcanza('8/8/8/8/8/8/8/2B5 w - - 0 1', 'c1', 'e4')).toBe(false);
    expect(alcanza('8/8/8/8/8/8/8/2B5 w - - 0 1', 'c1', 'e5')).toBe(true);
    expect(alcanza('8/8/8/4P3/8/8/8/8 w - - 0 1', 'e5', 'e4')).toBe(false);
  });
  it('calcula el recorrido mínimo del caballo', () =>
    expect(minimoRecorrido('8/8/8/8/3N4/8/8/8 w - - 0 1', 'd4', ['d5'], 5)).toHaveLength(3));
});

describe('respuestas equivocadas de opción', () => {
  const ahogado = 'k7/2Q5/2K5/8/8/8/8/8 b - - 0 1';
  const estado = { tipo: 'estado' as const, valores: ['mate' as const, 'ahogado' as const, 'jaque' as const] };
  it('dice por qué falla sin regalar la solución', () => {
    for (const elegido of ['mate', 'jaque']) {
      const { texto } = refutarOpcion(estado, ahogado, elegido);
      expect(texto).toContain('ninguna pieza ataca al rey');
      expect(texto).not.toMatch(/ahogado/i);
    }
  });
  it('distingue el orden invertido de otra casilla', () => {
    const regla = { tipo: 'casilla-de' as const, pieza: 'wR' as const, valores: ['3f', 'f3', 'c6'] };
    expect(refutarOpcion(regla, '8/8/8/8/8/5R2/8/8 w - - 0 1', '3f').texto).toContain('primero la letra');
    expect(refutarOpcion(regla, '8/8/8/8/8/5R2/8/8 w - - 0 1', 'c6').texto).not.toContain('f3');
  });
  it('explica la letra de la pieza en notación', () => {
    const regla = { tipo: 'notacion' as const, jugada: 'g1f3', valores: ['Nf3', 'Bf3', 'f3'] };
    expect(textoPlano(refutarOpcion(regla, INICIAL, 'Bf3').texto, 'es')).toContain('jugada de alfil');
    expect(refutarOpcion(regla, INICIAL, 'f3').texto).toContain('peón');
  });
});
