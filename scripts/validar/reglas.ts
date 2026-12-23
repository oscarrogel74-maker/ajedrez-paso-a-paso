import { Chess } from 'chess.js';
import { abrir, aUci, deUci, INICIAL, inicioDe, intentar, minimoRecorrido, problemasFen, turnoDe } from '../../src/domain/board.ts';
import { casillasCorrectas, cumple, esDeJugada, valorOpcion } from '../../src/domain/judge.ts';
import { contarPalabras, parseTexto } from '../../src/domain/richtext.ts';
import { San, type Contenido, type Ejercicio, type Posicion } from '../../src/domain/schema.ts';
import { sortear } from '../../src/domain/exam.ts';
import type { Analizar } from './motor.ts';

export const MAX_PALABRAS = 60;
/** Ventaja mínima, en centipeones, de la solución sobre la siguiente jugada. */
export const VENTAJA_MINIMA = 150;

function seguro(pos: Posicion): { fen: string } | null {
  try {
    return inicioDe(pos);
  } catch {
    return null;
  }
}

const iguales = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
const NOTACION_CRUDA = /(?<![\p{L}\d])(?:[KQRBNDTAC][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|O-O(?:-O)?)(?![\p{L}\d])/u;

export async function validar(c: Contenido, analizar: Analizar): Promise<{ errores: string[]; resumen: Record<string, number> }> {
  const errores: string[] = [];
  const resumen = { posiciones: c.posiciones.size, lecciones: c.lecciones.length, ejercicios: 0, mates: 0, motor: 0, calculadas: 0 };
  const ids = new Set<string>();
  const terminos = new Map(c.glosario.map((t) => [t.id, t]));

  /* ---------- posiciones ---------- */
  for (const p of c.posiciones.values()) {
    const err = (m: string) => errores.push(`posición ${p.id}: ${m}`);
    if (p.tipo === 'legal') problemasFen(p.fen).forEach(err);
    else {
      try {
        if (abrir(p.fen).fen().split(' ')[0] !== p.fen.split(' ')[0]) err('FEN de práctica mal formado');
      } catch (e) {
        err((e as Error).message);
      }
    }
    if (p.previa) {
      const t = abrir(p.fen);
      if (!intentar(t, deUci(p.previa))) err(`jugada previa ilegal ${p.previa}`);
      else if (p.tipo === 'legal') problemasFen(t.fen()).forEach(err);
    }
    const f = p.fuente;
    if (f.tipo === 'reglas' && p.fen !== INICIAL) err('no es la posición inicial');
    if (f.tipo === 'lichess' && !p.previa) err('un problema de Lichess necesita la jugada previa del rival');
    if (f.tipo === 'apertura') {
      const g = new Chess();
      try {
        g.loadPgn(f.pgn);
        if (g.fen() !== p.fen) err(`el PGN de la apertura llega a otra posición: ${g.fen()}`);
      } catch (e) {
        err(`PGN ilegal: ${(e as Error).message}`);
      }
    }
  }

  /* ---------- textos ---------- */
  const texto = (donde: string, t: string) => {
    for (const s of parseTexto(t)) {
      if (s.tipo === 'jugada' && !San.safeParse(s.san).success) errores.push(`${donde}: jugada mal escrita {m:${s.san}}`);
      if (s.tipo === 'termino' && !terminos.has(s.id)) errores.push(`${donde}: término sin definir "${s.id}"`);
      if (s.tipo === 'texto') {
        const cruda = NOTACION_CRUDA.exec(s.texto);
        if (cruda) errores.push(`${donde}: "${cruda[0]}" debe ir como {m:…} para respetar la notación del perfil`);
        if (/[{}]/.test(s.texto)) errores.push(`${donde}: marca de texto sin cerrar`);
      }
    }
  };
  const pantalla = (donde: string, ...partes: string[]) => {
    const n = partes.reduce((a, t) => a + contarPalabras(t), 0);
    if (n > MAX_PALABRAS) errores.push(`${donde}: ${n} palabras en pantalla (máximo ${MAX_PALABRAS})`);
  };

  /* ---------- ejercicios ---------- */
  async function ejercicio(donde: string, ej: Ejercicio, conPistas: boolean) {
    const err = (m: string) => errores.push(`${donde} [${ej.id}]: ${m}`);
    resumen.ejercicios++;
    if (ids.has(ej.id)) err('id repetido');
    ids.add(ej.id);
    const pos: Posicion | undefined = c.posiciones.get(ej.posicion);
    if (!pos) return err(`posición inexistente ${ej.posicion}`);
    for (const t of [ej.enunciado, ej.exito, ...ej.pistas, ...(ej.refutaciones ?? []).map((r) => r.texto)]) texto(`${donde} [${ej.id}]`, t);
    pantalla(`${donde} [${ej.id}] acierto`, ej.enunciado, ej.exito);
    if (conPistas && ej.pistas.some((p) => !p.trim())) err('faltan las dos pistas');
    if (!ej.exito.trim()) err('falta el texto de acierto');

    const inicio = seguro(pos);
    if (!inicio) return; // La jugada previa ilegal ya se reportó con la posición.
    const { fen } = inicio;
    const o = ej.objetivo;
    if (o.tipo === 'recorrido') {
      if (abrir(fen).get(o.desde as never)?.color !== turnoDe(fen)) return err(`no hay una pieza propia en ${o.desde}`);
      const camino = minimoRecorrido(fen, o.desde, o.metas, o.maxJugadas);
      if (!camino) return err(`no se puede completar en ${o.maxJugadas} jugadas`);
      if (camino.length !== o.maxJugadas) err(`se puede en ${camino.length}, pero dice ${o.maxJugadas}`);
      resumen.calculadas++;
      return;
    }
    if (o.tipo === 'casillas') {
      const real = casillasCorrectas(o.regla, fen);
      if (real && !iguales(real, o.correctas)) err(`casillas ${o.correctas.join(' ')}; las reglas dan ${real.join(' ')}`);
      if (!real && !(o.correctas.length === 1 && new RegExp(`\\b${o.correctas[0]}\\b`).test(ej.enunciado))) err('el enunciado no nombra la casilla correcta');
      resumen.calculadas++;
      return;
    }
    if (o.tipo === 'opcion') {
      const v = o.regla.valores as (string | boolean)[];
      if (v.length !== o.opciones.length) return err('cada opción necesita su valor');
      if (new Set(v).size !== v.length) err('hay opciones con el mismo valor');
      const real = valorOpcion(o.regla, fen);
      if (v[o.correcta] !== real) err(`marca como correcta "${v[o.correcta]}"; las reglas dan "${real}"`);
      if (o.regla.tipo === 'notacion' && !ej.flechas?.includes(o.regla.jugada.slice(0, 4))) err('la pregunta de notación debe dibujar su jugada');
      o.opciones.forEach((t) => texto(`${donde} [${ej.id}]`, t));
      resumen.calculadas++;
      return;
    }
    if (!esDeJugada(o)) return;

    if (pos.tipo !== 'legal') err('este objetivo exige una posición legal');
    const legales = abrir(fen).moves({ verbose: true });
    for (const s of o.soluciones) if (!legales.some((m) => m.san === s)) err(`solución ilegal o mal escrita: ${s}`);
    const cumplen = legales.filter((m) => cumple(o, fen, m)).map((m) => m.san);
    if (!iguales(cumplen, o.soluciones)) err(`soluciones ${o.soluciones.join(' ')}; las reglas dan ${cumplen.join(' ') || 'ninguna'}`);
    if (o.tipo === 'salir-de-jaque' && !abrir(fen).isCheck()) err('no hay jaque del que salir');
    if (o.tipo === 'mate') resumen.mates++;
    if (o.tipo === 'jugada' && !parseTexto(ej.enunciado).some((s) => s.tipo === 'jugada' && s.san === o.soluciones[0])) {
      const m = legales.find((x) => x.san === o.soluciones[0]);
      if (!m || !(ej.enunciado.includes(m.from) && ej.enunciado.includes(m.to))) err('el enunciado no dice qué jugada hacer');
    }
    for (const r of ej.refutaciones ?? []) {
      const m = legales.find((x) => x.san === r.jugada);
      if (!m) err(`refutación de una jugada ilegal: ${r.jugada}`);
      else if (o.soluciones.includes(r.jugada)) err(`refuta su propia solución: ${r.jugada}`);
      else if (r.respuesta && !abrir(m.after).moves().includes(r.respuesta)) err(`respuesta ilegal ${r.respuesta} tras ${r.jugada}`);
    }
    if (o.tipo === 'mejor-jugada' && pos.fuente.tipo !== 'lichess') {
      const lineas = await analizar(fen);
      const buenas = o.soluciones.map((s) => legales.find((m) => m.san === s)).filter((m) => m !== undefined).map(aUci);
      const peor = Math.min(...buenas.map((u) => lineas.find((l) => l.uci === u)?.valor ?? -Infinity));
      const resto = lineas.filter((l) => !buenas.includes(l.uci)).map((l) => l.valor);
      const ventaja = resto.length ? peor - Math.max(...resto) : Infinity;
      if (!(ventaja >= VENTAJA_MINIMA)) err(`Stockfish no prefiere claramente ${o.soluciones.join('/')}: ventaja ${ventaja} (mínimo ${VENTAJA_MINIMA})`);
      resumen.motor++;
    } else resumen.calculadas++;
  }

  /* ---------- lecciones ---------- */
  const enLecciones = new Set<string>();
  const lecciones = [...c.lecciones].sort((a, b) => a.nivel - b.nivel || a.orden - b.orden);
  const lectura = new Map<string, { donde: string; texto: string }[]>();
  for (const l of lecciones) {
    const err = (m: string) => errores.push(`lección ${l.id}: ${m}`);
    const concepto = c.conceptos.find((x) => x.id === l.concepto);
    if (!concepto) err(`concepto inexistente ${l.concepto}`);
    const n = l.pasos.filter((p) => p.tipo === 'ejercicio').length;
    if (n < 3 || n > 5) err(`tiene ${n} ejercicios; deben ser de 3 a 5`);
    if (l.pasos.findIndex((p) => p.tipo === 'conclusion') !== l.pasos.length - 1) err('debe terminar con una sola conclusión');
    if (l.pasos[0]?.tipo !== 'practica') err('la primera pantalla debe tener interacción');
    if (new Set(l.pasos.map((p) => p.id)).size !== l.pasos.length) err('ids de paso repetidos');
    const textos = lectura.get(l.audience) ?? [];
    lectura.set(l.audience, textos);
    for (const p of l.pasos) {
      const donde = `${l.id}/${p.id}`;
      if (p.tipo === 'explicacion' || p.tipo === 'practica') {
        texto(donde, p.texto);
        pantalla(donde, p.texto, p.tipo === 'practica' ? p.ejercicio.enunciado : '');
        textos.push({ donde, texto: p.texto });
      }
      if (p.tipo === 'conclusion') {
        texto(donde, p.texto);
        if (contarPalabras(p.texto) > 20) errores.push(`${donde}: la conclusión debe caber en una línea (máximo 20 palabras)`);
        textos.push({ donde, texto: p.texto });
      }
      if (p.tipo === 'practica' || p.tipo === 'ejercicio') {
        await ejercicio(donde, p.ejercicio, true);
        const e = p.ejercicio;
        textos.push({ donde, texto: [e.enunciado, ...e.pistas, e.exito].join(' ') });
      }
      const idPos = p.tipo === 'explicacion' ? p.posicion : p.tipo === 'conclusion' ? null : p.ejercicio.posicion;
      if (idPos) {
        enLecciones.add(idPos);
        if (concepto && !concepto.posiciones.includes(idPos)) errores.push(`${donde}: ${idPos} no está en el concepto ${concepto.id}`);
      }
      if (p.tipo === 'explicacion') {
        const pos = c.posiciones.get(p.posicion);
        if (!pos) { errores.push(`${donde}: posición inexistente ${p.posicion}`); continue; }
        const t = abrir(seguro(pos)?.fen ?? pos.fen);
        for (const f of p.flechas ?? []) {
          const { from, to } = deUci(f);
          const pieza = t.get(from as never);
          const posible = pieza && (t.attackers(to as never, pieza.color).includes(from as never) || t.moves({ verbose: true }).some((m) => m.from === from && m.to === to));
          if (!posible) errores.push(`${donde}: la flecha ${f} no es una jugada ni un ataque real`);
        }
      }
    }
  }

  /* ---------- glosario: cada término se marca en su primer uso ---------- */
  for (const t of c.glosario) {
    if (!lecciones.some((l) => l.id === t.leccion)) errores.push(`glosario ${t.id}: lección inexistente ${t.leccion}`);
    const palabra = new RegExp(`(?<!\\p{L})${t.termino.toLowerCase()}(?:s|es)?(?!\\p{L})`, 'iu');
    for (const textos of lectura.values()) {
      const primero = textos.find((x) => palabra.test(parseTexto(x.texto).map((s) => (s.tipo === 'jugada' ? '' : s.texto)).join('')));
      if (!primero) errores.push(`glosario ${t.id}: el término no aparece en ninguna lección`);
      else if (!parseTexto(primero.texto).some((s) => s.tipo === 'termino' && s.id === t.id)) errores.push(`${primero.donde}: primer uso de "${t.termino}" sin su definición {t:${t.id}}`);
      else if (!primero.donde.startsWith(t.leccion)) errores.push(`glosario ${t.id}: se define en ${primero.donde}, no en ${t.leccion}`);
    }
  }

  /* ---------- exámenes ---------- */
  for (const x of c.examenes) {
    const donde = `examen ${x.audience} ${x.nivel}`;
    const n = sortear(x, 1).length;
    if (n !== 20) errores.push(`${donde}: ${n} preguntas; deben ser 20`);
    for (const s of x.secciones) {
      if (s.ejercicios.length < s.tomar) errores.push(`${donde}: faltan preguntas de ${s.tema}`);
      if (!lecciones.some((l) => l.id === s.leccion)) errores.push(`${donde}: lección inexistente ${s.leccion}`);
      for (const e of s.ejercicios) {
        await ejercicio(donde, e, false);
        const pos = c.posiciones.get(e.posicion);
        const vacio = pos?.fen.startsWith('8/8/8/8/8/8/8/8 ');
        const repetida = [...enLecciones].some((id) => c.posiciones.get(id)?.fen.split(' ')[0] === pos?.fen.split(' ')[0]);
        if (!vacio && repetida) errores.push(`${donde} [${e.id}]: la posición ya se vio en una lección`);
      }
    }
  }
  const usadas = new Set([...enLecciones, ...c.examenes.flatMap((x) => x.secciones.flatMap((s) => s.ejercicios.map((e) => e.posicion)))]);
  for (const id of c.posiciones.keys()) if (!usadas.has(id)) errores.push(`posición ${id}: no se usa`);
  return { errores, resumen };
}
