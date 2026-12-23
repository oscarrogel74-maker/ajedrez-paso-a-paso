/**
 * Hace jugar entre sí a los niveles de la máquina para comprobar que cada uno le gana al anterior.
 *   node scripts/torneo.ts <a> <b> [partidas] [semilla]
 * El nivel 0 es un principiante cuidadoso simulado: da el mate en una, toma lo que está regalado, no deja piezas
 * colgadas a una jugada de distancia y en lo demás juega al azar. El -1 es un recién llegado: conoce las reglas y
 * ve lo mismo solo la mitad de las veces. No sustituyen a una persona.
 */
import { abrir, aUci } from '../src/domain/board.ts';
import { finDe, tableroDe } from '../src/domain/juego.ts';
import { elegirJugada, NIVELES_MAQUINA, pedidoDe } from '../src/domain/maquina.ts';
import { causaDelError, mateEnUna, mejorCaptura } from '../src/domain/material.ts';
import { abrirMotor } from './torneo/proceso.ts';

const [a = 1, b = 2, partidas = 10, semilla = 1] = process.argv.slice(2).map(Number);
const MAXIMO = 160;

/** Azar con semilla, para poder repetir un torneo. */
let s = semilla * 7919;
const azar = () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function principiante(fen: string): string {
  const mate = mateEnUna(fen);
  if (mate) return aUci(mate);
  const gana = mejorCaptura(fen);
  if (gana) return aUci(gana.jugada);
  const todas = abrir(fen).moves({ verbose: true });
  const orden = todas.map((m) => ({ m, x: azar() })).sort((p, q) => p.x - q.x).map((o) => o.m);
  return aUci(orden.find((m) => !causaDelError(m)) ?? orden[0]!);
}

const motor = abrirMotor();
const jugar = async (n: number, fen: string): Promise<string> => {
  if (n === -1 && azar() < 0.5) {
    const todas = abrir(fen).moves({ verbose: true });
    return aUci(todas[Math.floor(azar() * todas.length)]!);
  }
  if (n <= 0) return principiante(fen);
  const nivel = NIVELES_MAQUINA[n - 1]!;
  return elegirJugada(nivel, await motor.pedir(pedidoDe(nivel, fen)), azar)!;
};

const cuenta = { a: 0, tablas: 0, b: 0, jugadas: 0 };
const inicio = Date.now();
for (let i = 0; i < partidas; i++) {
  const blancas = i % 2 === 0 ? a : b;
  const jugadas: string[] = [];
  let fen = tableroDe([]).fen();
  let gana: number | null = null;
  for (;;) {
    const c = tableroDe(jugadas);
    fen = c.fen();
    const fin = finDe(c, 'w');
    if (fin) { gana = fin.resultado === 'tablas' ? null : fin.resultado === 'gana' ? blancas : blancas === a ? b : a; break; }
    if (jugadas.length >= MAXIMO) {
      const v = (await motor.pedir({ fen, nodos: 100_000 })).lineas[0]?.valor ?? 0;
      const quien = Math.abs(v) < 300 ? null : (v > 0) === (c.turn() === 'w') ? 'w' : 'b';
      gana = quien === null ? null : quien === 'w' ? blancas : blancas === a ? b : a;
      break;
    }
    jugadas.push(await jugar((c.turn() === 'w') === (blancas === a) ? a : b, fen));
  }
  if (gana === null) cuenta.tablas++; else if (gana === a) cuenta.a++; else cuenta.b++;
  cuenta.jugadas += jugadas.length;
}
motor.cerrar();
console.log(JSON.stringify({ a, b, ganaA: cuenta.a, tablas: cuenta.tablas, ganaB: cuenta.b, puntosB: Number(((cuenta.b + cuenta.tablas / 2) / partidas).toFixed(2)), media: Math.round(cuenta.jugadas / partidas), segundos: Math.round((Date.now() - inicio) / 1000) }));
