import { abrir, deUci, inicioDe, intentar, problemasFen } from '../../src/domain/board.ts';
import type { Contenido, TemaTactica } from '../../src/domain/schema.ts';
import { DIFICULTADES } from '../../src/domain/tactica.ts';
import { primerasDeMateEnDos } from './hechos.ts';

/** Con menos problemas que esto, un filtro se repite demasiado pronto. */
export const MINIMO_POR_FILTRO = 30;

/** Los problemas del entrenador vienen de Lichess: se comprueba que sean legales y que los mates lo sean. */
export function validarTactica(c: Contenido): string[] {
  const errores: string[] = [];
  const ids = new Set<string>();
  const enCurso = new Set([...c.posiciones.values()].flatMap((p) => (p.fuente.tipo === 'lichess' ? [p.fuente.id] : [])));
  const cuenta = new Map<string, number>();
  for (const p of c.tactica) {
    const err = (m: string) => errores.push(`táctica ${p.id}: ${m}`);
    if (ids.has(p.id)) err('repetido');
    ids.add(p.id);
    if (enCurso.has(p.id)) err('ya se usa en una lección o en un examen');
    problemasFen(p.fen).forEach(err);
    const [previa, ...js] = p.jugadas.split(' ');
    if (js.length % 2 === 0) err('la última jugada debe ser de quien resuelve');
    let fen: string;
    try {
      fen = inicioDe({ id: p.id, fen: p.fen, tipo: 'legal', previa: previa!, fuente: { tipo: 'lichess', id: p.id, rating: p.rating } }).fen;
    } catch (e) {
      err((e as Error).message);
      continue;
    }
    const t = abrir(fen);
    const primera = t.moves({ verbose: true }).find((m) => m.from + m.to + (m.promotion ?? '') === js[0]);
    if (js.some((j) => !intentar(t, deUci(j)))) { err('jugada ilegal'); continue; }
    const mate = MATE[p.tema];
    if (mate?.includes(js.length) === false) err(`${p.tema} con ${js.length} jugadas`);
    if (mate && !t.isCheckmate()) err('no termina en jaque mate');
    if (!mate && t.isCheckmate()) err('termina en jaque mate y su tema no lo dice');
    if (mate && js.length === 3 && primerasDeMateEnDos(fen).join() !== primera?.san) err('mate en 2 con otra solución');
    const d = DIFICULTADES.find((x) => p.rating >= x.desde && p.rating <= x.hasta);
    if (!d) err(`dificultad ${p.rating} fuera de rango`);
    else cuenta.set(`${p.tema} ${d.id}`, (cuenta.get(`${p.tema} ${d.id}`) ?? 0) + 1);
  }
  for (const [k, n] of cuenta) if (n < MINIMO_POR_FILTRO) errores.push(`táctica: solo ${n} problemas en "${k}"`);
  return errores;
}
const MATE: Partial<Record<TemaTactica, number[]>> = { 'mate-1': [1], 'mate-2': [3], pasillo: [1, 3] };
