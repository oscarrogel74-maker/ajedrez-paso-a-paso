/**
 * Llena content/tactica.json con problemas de la base abierta de Lichess (CC0).
 * Lee el CSV por la entrada estándar y se detiene en cuanto completa los grupos, así que la descarga
 * se corta sola mucho antes del final (el archivo completo pesa cientos de MB):
 *
 *   curl -sL https://database.lichess.org/lichess_db_puzzle.csv.zst | zstd -dc | node scripts/importar-tactica.ts
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { abrir, deUci, intentar, problemasFen } from '../src/domain/board.ts';
import { otroColor } from '../src/domain/explain.ts';
import { atacadasPor, balance, clavadas, VALOR } from '../src/domain/material.ts';
import type { Problema, TemaTactica } from '../src/domain/schema.ts';
import { dificultadDe } from '../src/domain/tactica.ts';
import { primerasDeMateEnDos } from './validar/hechos.ts';
import { leerContenido } from './validar/leer.ts';

const POR_GRUPO = 45;
const MAX_JUGADAS = 5; // tres propias y dos del rival
const ETIQUETA: Record<string, TemaTactica> = {
  hangingPiece: 'colgada', fork: 'doble', pin: 'clavada', skewer: 'enfilada', discoveredAttack: 'descubierto', doubleCheck: 'jaque-doble',
  capturingDefender: 'quitar-defensor', deflection: 'desviacion', backRankMate: 'pasillo',
};

/** Un solo tema por problema. Si las etiquetas nombran varios, se descarta: practicar un tema exige que sea ese. */
function temaDe(etiquetas: string[]): TemaTactica | null {
  const mate = etiquetas.includes('mateIn1') ? 'mate-1' : etiquetas.includes('mateIn2') ? 'mate-2' : null;
  if (mate) return etiquetas.includes('backRankMate') ? 'pasillo' : mate;
  if (etiquetas.some((e) => e.startsWith('mate'))) return null;
  if (etiquetas.includes('doubleCheck')) return 'jaque-doble'; // siempre lleva también "discoveredAttack"
  const temas = [...new Set(etiquetas.flatMap((e) => ETIQUETA[e] ?? []))];
  return temas.length === 1 ? temas[0]! : null;
}

/** Las etiquetas de Lichess son automáticas. Aquí se exige que el motivo se vea en el tablero. */
function seVe(tema: TemaTactica, fen: string, jugadas: string[]): boolean {
  const c = abrir(fen);
  const yo = c.turn();
  const rival = otroColor(yo);
  for (const [i, u] of jugadas.entries()) {
    const antes = c.fen();
    const m = intentar(c, deUci(u));
    if (!m) return false;
    if (i % 2) continue;
    if (tema === 'colgada') return m.captured !== undefined && balance(m) >= 3;
    if (tema === 'doble' && atacadasPor(m.after, m.to).filter((s) => { const t = c.get(s as never)!.type; return t === 'k' || VALOR[t] >= 3; }).length >= 2) return true;
    if (tema === 'clavada' && (clavadas(m.after, rival).length > 0 || clavadas(antes, rival).length > 0)) return true;
    const rey = c.board().flat().find((p) => p?.type === 'k' && p.color === rival)!.square;
    const dan = c.attackers(rey, yo);
    if (tema === 'jaque-doble' && dan.length >= 2) return true;
    if (tema === 'enfilada' && /[brq]/.test(m.piece) && atacadasPor(m.after, m.to).length > 0) return true;
  }
  if (tema === 'mate-1' || tema === 'pasillo' || tema === 'mate-2') return c.isCheckmate() && (jugadas.length === 1 || primerasDeMateEnDos(fen).length === 1);
  return tema === 'descubierto' || tema === 'quitar-defensor' || tema === 'desviacion';
}

const dir = join(import.meta.dirname, '..', 'content');
const { contenido } = leerContenido(dir);
const enCurso = new Set([...contenido.posiciones.values()].flatMap((p) => (p.fuente.tipo === 'lichess' ? [p.fuente.id] : [])));
const TEMAS: TemaTactica[] = ['mate-1', 'colgada', 'doble', 'clavada', 'enfilada', 'descubierto', 'jaque-doble', 'quitar-defensor', 'desviacion', 'pasillo', 'mate-2'];
const cuenta = new Map(TEMAS.flatMap((t) => ['facil', 'media', 'dificil'].map((d) => [`${t} ${d}`, 0] as [string, number])));
const salida: Problema[] = [];
let leidas = 0;

for await (const l of createInterface({ input: process.stdin })) {
  leidas++;
  const [id = '', antes = '', movs = '', r, desviacion, popularidad, partidas, etiquetas = ''] = l.split(',');
  const rating = Number(r);
  if (!(rating >= 600 && rating <= 1800) || Number(desviacion) > 90 || Number(popularidad) < 90 || Number(partidas) < 500 || enCurso.has(id)) continue;
  const tema = temaDe(etiquetas.split(' '));
  const clave = `${tema} ${dificultadDe(rating)}`;
  if (!tema || cuenta.get(clave)! >= POR_GRUPO) continue;
  const [previa = '', ...jugadas] = movs.split(' ');
  if (jugadas.length > MAX_JUGADAS || jugadas.length % 2 === 0) continue;
  const c = abrir(antes);
  if (problemasFen(antes).length || !intentar(c, deUci(previa)) || !seVe(tema, c.fen(), jugadas)) continue;
  salida.push({ id, fen: antes, jugadas: movs, rating, tema });
  cuenta.set(clave, cuenta.get(clave)! + 1);
  if ([...cuenta.values()].every((n) => n >= POR_GRUPO)) break;
}
process.stdin.destroy();
salida.sort((a, b) => TEMAS.indexOf(a.tema) - TEMAS.indexOf(b.tema) || a.rating - b.rating || (a.id < b.id ? -1 : 1));
writeFileSync(join(dir, 'tactica.json'), '[\n' + salida.map((p) => JSON.stringify(p)).join(',\n') + '\n]\n');
console.log(`${salida.length} problemas tras leer ${leidas} líneas.`);
for (const [k, n] of cuenta) if (n < POR_GRUPO) console.log(`  incompleto: ${k} (${n})`);
process.exit(0);
