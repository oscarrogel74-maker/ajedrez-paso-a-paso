import { abrir, aUci, INICIAL } from './board.ts';
import type { Leccion, Partida, Paso, Posicion } from './schema.ts';

export interface JugadaPartida {
  san: string;
  uci: string;
  antes: string;
  despues: string;
}

/** Reproduce la partida. Lanza un error si alguna jugada es ilegal. */
export function reproducir(p: Pick<Partida, 'jugadas'>): JugadaPartida[] {
  const c = abrir(INICIAL);
  return p.jugadas.split(' ').map((san) => {
    const m = c.move(san);
    return { san: m.san, uci: aUci(m), antes: m.before, despues: m.after };
  });
}

/** "12. {m:Nf3} {m:Nc6} 13. {m:O-O}": las jugadas de `desde` a `hasta`, contando medias jugadas desde 1. */
export function tramo(js: JugadaPartida[], desde: number, hasta: number): string {
  const partes: string[] = [];
  for (let n = desde; n <= hasta; n++) {
    const numero = Math.ceil(n / 2);
    if (n % 2 === 1) partes.push(`${numero}.`);
    else if (n === desde) partes.push(`${numero}…`);
    partes.push(`{m:${js[n - 1]!.san}}`);
  }
  return partes.join(' ');
}

export const idPosicion = (p: Pick<Partida, 'id'>, media: number) => `partida-${p.id}-${media}`;

/**
 * Convierte una partida en una lección: así usa el mismo motor, se guarda después de cada jugada y se retoma
 * en el mismo punto. Cada parada muestra antes, una por una, las jugadas que la separan de la anterior.
 */
export function comoLeccion(p: Partida): { leccion: Leccion; posiciones: Map<string, Posicion>; tramos: Map<string, string> } {
  const js = reproducir(p);
  const posiciones = new Map<string, Posicion>();
  const tramos = new Map<string, string>();
  const fuente = { tipo: 'partida' as const, blancas: p.blancas, negras: p.negras, anio: p.anio, jugada: '', origen: p.fuentes[0]!.nombre };
  /** Posición tras la media jugada n; llega con la última jugada hecha sola. */
  const pon = (n: number, desde: number): string => {
    const id = idPosicion(p, n);
    const u = js[n - 1];
    posiciones.set(id, {
      id, tipo: 'legal', fen: u ? u.antes : INICIAL, ...(u ? { previa: u.uci } : {}),
      fuente: u ? { ...fuente, jugada: tramo(js, n, n).replace(/\{m:(.+)\}/, '$1') } : { tipo: 'reglas' },
      antes: js.slice(desde, Math.max(desde, n - 1)).map((j) => j.antes),
    });
    return id;
  };
  let hecha = 0;
  let adivinadas = 0;
  const pasos: Paso[] = [{ tipo: 'explicacion', id: 'inicio', titulo: p.titulo, texto: p.intro, posicion: pon(0, 0) }];
  p.paradas.forEach((s, i) => {
    const hasta = s.tipo === 'nota' ? s.tras : s.jugada - 1;
    const id = `${s.tipo === 'nota' ? 'n' : 'a'}${i + 1}`;
    const posicion = pon(hasta, hecha);
    if (hasta > hecha) tramos.set(id, tramo(js, hecha + 1, hasta));
    if (s.tipo === 'nota') {
      pasos.push({ tipo: 'explicacion', id, titulo: s.titulo, texto: s.texto, posicion, ...(s.flechas ? { flechas: s.flechas } : {}), ...(s.marcas ? { marcas: s.marcas } : {}) });
      hecha = s.tras;
    } else {
      adivinadas++;
      pasos.push({
        tipo: 'ejercicio', id,
        ejercicio: {
          id: `partida-${p.id}-a${adivinadas}`, tema: `partida-${p.id}`, posicion, enunciado: s.pregunta,
          objetivo: { tipo: 'partida', soluciones: [js[s.jugada - 1]!.san], tambien: s.tambien },
          pistas: s.pistas, exito: s.exito,
        },
      });
      hecha = s.jugada;
    }
  });
  pasos.push({ tipo: 'conclusion', id: 'fin', texto: p.conclusion });
  return {
    leccion: { id: `partida-${p.id}`, concepto: `partida-${p.id}`, audience: 'adult', nivel: 0, orden: p.orden, titulo: p.titulo, corto: '', pieza: p.bando === 'w' ? 'wK' : 'bK', minutos: 8, bando: p.bando, pasos },
    posiciones, tramos,
  };
}
