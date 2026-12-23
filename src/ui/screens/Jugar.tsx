import { useEffect, useRef, useState } from 'react';
import type { Color } from 'chess.js';
import { guardarJuego, listarJuegos } from '../../data/db.ts';
import type { Juego } from '../../data/types.ts';
import { abrir, deUci, INICIAL, intentar } from '../../domain/board.ts';
import { avanzarJuego, contarFin, pasosDe, tocaMaquina, type AccionJuego, type JuegoRun, type JugarRun } from '../../domain/juego.ts';
import { elegirJugada, NIVELES_MAQUINA, pedidoDe } from '../../domain/maquina.ts';
import { lineaTexto } from '../../domain/revision.ts';
import { Sello, Tablero } from '../board/Tablero.tsx';
import { Cerrar, Marco } from '../components/Marco.tsx';
import { Texto } from '../components/Texto.tsx';
import { useEstado, useMotor, usePerfil } from '../estado.tsx';
import { analizar } from '../motor.ts';
import { ir } from '../ruta.ts';
import { callar, narrar } from '../voz.ts';

/** La máquina responde al menos con esta pausa, para que se vea qué movió. */
const PAUSA = 700;

const aRegistro = (r: JuegoRun, perfilId: string): Juego => ({ id: r.id, perfilId, fecha: r.inicio, nivel: r.nivel, color: r.color, jugadas: r.jugadas, fin: r.fin! });
/** Una partida abandonada antes de mover no tiene nada que revisar. */
const jugo = (r: JuegoRun) => r.jugadas.length > (r.color === 'w' ? 0 : 1);

export function Jugar() {
  const perfil = usePerfil();
  const { run, despachar } = useMotor<JugarRun, AccionJuego>({
    clave: 'juego',
    iniciar: (g) => g ?? { juego: null },
    reducir: avanzarJuego,
    // La partida terminada se queda hasta empezar otra: así el resultado no se pierde si se cierra la app.
    alCambiar: (_, despues) => despues.juego !== null,
  });
  const juego = run?.juego ?? null;
  const terminada = juego?.fin ? juego : null;
  useEffect(() => { if (terminada && jugo(terminada)) void guardarJuego(aRegistro(terminada, perfil.id)); }, [terminada, perfil.id]);
  if (!run) return <main className="contenido" aria-busy="true" />;
  return juego ? <Mesa juego={juego} despachar={despachar} /> : <Preparar despachar={despachar} />;
}

function Preparar({ despachar }: { despachar: (a: AccionJuego) => void }) {
  const perfil = usePerfil();
  const { guardar } = useEstado();
  const [color, setColor] = useState<Color | 'azar'>('w');
  const [previas, setPrevias] = useState<Juego[]>([]);
  const { nivelMaquina, chequeo } = perfil.ajustes;
  const fijar = (cambio: Partial<typeof perfil.ajustes>) => void guardar({ ...perfil, ajustes: { ...perfil.ajustes, ...cambio } });
  useEffect(() => {
    let vivo = true;
    void listarJuegos(perfil.id).then((x) => { if (vivo) setPrevias(x); });
    return () => { vivo = false; };
  }, [perfil.id]);
  const empezar = () => despachar({
    tipo: 'empezar', id: crypto.randomUUID(), nivel: nivelMaquina, inicio: Date.now(),
    color: color === 'azar' ? (Math.random() < 0.5 ? 'w' : 'b') : color,
  });
  return (
    <Marco titulo="Jugar contra la máquina">
      <div className="ajustes">
        <fieldset className="grupo niveles">
          <legend>Nivel</legend>
          {NIVELES_MAQUINA.map((n) => (
            <label key={n.n}>
              <input type="radio" name="nivel" checked={nivelMaquina === n.n} onChange={() => fijar({ nivelMaquina: n.n })} />
              <span><strong>{n.n}</strong> {n.resumen}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="segmentos">
          <legend>Tus piezas</legend>
          <div>{([['w', 'Blancas'], ['b', 'Negras'], ['azar', 'Al azar']] as const).map(([v, n]) => (
            <label key={v}><input type="radio" name="color" checked={color === v} onChange={() => setColor(v)} /><span>{n}</span></label>
          ))}</div>
        </fieldset>
        <Chequeo valor={chequeo} cambiar={(v) => fijar({ chequeo: v })} ayuda />
        <div className="acciones"><button type="button" className="boton" onClick={empezar}>Empezar la partida</button></div>
        {previas.length > 0 && (
          <section className="partidas-seccion" aria-labelledby="previas-titulo">
            <h2 id="previas-titulo">Tus partidas</h2>
            <ol className="partidas">
              {previas.slice(0, 10).map((j) => (
                <li key={j.id}>
                  <a href={`#/revision/${j.id}`}>{contarFin(j.fin).titulo} en {Math.ceil(j.jugadas.length / 2)} jugadas</a>
                  <p className="ayuda">Nivel {j.nivel}, con {j.color === 'w' ? 'blancas' : 'negras'}, {new Date(j.fecha).toLocaleDateString('es', { day: 'numeric', month: 'long' })}. {j.momentos ? 'Revisada.' : 'Sin revisar.'}</p>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </Marco>
  );
}

function Chequeo({ valor, cambiar, ayuda = false }: { valor: boolean; cambiar: (v: boolean) => void; ayuda?: boolean }) {
  return (
    <div className="grupo">
      <label><input type="checkbox" checked={valor} onChange={(e) => cambiar(e.target.checked)} /><span>Chequeo anti-errores</span></label>
      {ayuda && <p className="ayuda">Antes de cada jugada te hace dos preguntas y puedes cambiar de idea.</p>}
    </div>
  );
}

function Mesa({ juego, despachar }: { juego: JuegoRun; despachar: (a: AccionJuego) => void }) {
  const perfil = usePerfil();
  const { recargar, guardar } = useEstado();
  const [fallo, setFallo] = useState(false);
  const rendirse = useRef<HTMLDialogElement>(null);
  const piensa = tocaMaquina(juego);
  const nivel = NIVELES_MAQUINA[juego.nivel - 1]!;

  useEffect(() => {
    if (!piensa || fallo) return;
    let vivo = true;
    const pausa = new Promise((r) => setTimeout(r, PAUSA));
    void Promise.all([analizar(pedidoDe(nivel, juego.fen)), pausa]).then(
      ([r]) => {
        const jugada = vivo ? elegirJugada(nivel, r, Math.random) : null;
        if (jugada) despachar({ tipo: 'maquina', jugada });
      },
      () => { if (vivo) setFallo(true); },
    );
    return () => { vivo = false; };
  }, [juego.id, juego.jugadas.length, piensa, fallo]);

  const pasos = pasosDe(juego.jugadas);
  const ultimo = pasos.at(-1);
  const deMaquina = ultimo && !piensa && !(juego.fin?.motivo === 'mate' && juego.fin.resultado === 'gana') ? ultimo.san : null;
  useEffect(() => {
    if (deMaquina && perfil.ajustes.narracion) narrar(`La máquina jugó {m:${deMaquina}}.`);
    return callar;
  }, [juego.jugadas.length]);

  const propuesta = juego.propuesta ? intentar(abrir(juego.fen), deUci(juego.propuesta)) : null;
  const fen = propuesta?.after ?? juego.fen;
  const enJaque = !juego.fin && !piensa && !propuesta && abrir(juego.fen).isCheck();
  const salir = () => { callar(); void recargar().then(() => ir('')); };
  const fin = juego.fin ? contarFin(juego.fin) : null;
  const lista = juego.jugadas.length > 0 && (
    <section className="jugadas" aria-label="Jugadas" tabIndex={0}><p className="tramo"><Texto plano>{lineaTexto(INICIAL, juego.jugadas)}</Texto></p></section>
  );

  return (
    <>
      <header className="cabecera cabecera-leccion">
        <button type="button" className="volver" onClick={salir}><Cerrar />{juego.fin ? 'Salir' : 'Guardar y salir'}</button>
        <span />
        <span className="ayuda">Nivel {juego.nivel}</span>
      </header>
      <main className="pantalla">
        <div className="pantalla-tablero">
          <Tablero fen={fen} modo={juego.fin || piensa || propuesta ? 'ver' : 'mover'} orientacion={juego.color === 'w' ? 'white' : 'black'}
            etiqueta="Partida contra la máquina" ultima={propuesta ?? (ultimo ? deUci(ultimo.uci) : null)}
            flechas={juego.retro?.flechas ?? []} tonoFlechas="error"
            onMover={(jugada) => despachar({ tipo: 'mover', jugada, chequeo: perfil.ajustes.chequeo })} />
        </div>
        <div className="pantalla-panel">
          {fin ? (
            <>
              <h1>{fin.titulo}</h1>
              <p role="status">{fin.detalle}</p>
              <div className="acciones">
                {jugo(juego) && <button type="button" className="boton" onClick={() => void guardarJuego(aRegistro(juego, perfil.id)).then(() => ir(`revision/${juego.id}`))}>Revisar la partida</button>}
                <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'cerrar' })}>Jugar otra</button>
              </div>
              {lista}
            </>
          ) : propuesta ? (
            <>
              <h1>Antes de jugar <Texto plano>{`{m:${propuesta.san}}`}</Texto></h1>
              <div role="status">
                <ul className="chequeo">
                  <li>¿Qué amenaza mi rival?</li>
                  <li><Texto>{'¿Dejo algo {t:colgada|colgado}?'}</Texto></li>
                </ul>
              </div>
              <div className="acciones">
                <button type="button" className="boton" onClick={() => despachar({ tipo: 'confirmar' })}>Jugar</button>
                <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'cambiar' })}>Pensar otra</button>
              </div>
            </>
          ) : (
            <>
              <h1>{piensa ? 'Juega la máquina' : 'Te toca'}</h1>
              <p role="status">
                {fallo ? 'No se pudo abrir la máquina. Conéctate a internet y vuelve a intentarlo; tu partida está guardada.'
                  : piensa ? 'Está pensando.'
                  : deMaquina ? <Texto plano>{`Jugó {m:${deMaquina}}.${enJaque ? ' Tu rey está en jaque.' : ''}`}</Texto>
                  : 'Empiezan las blancas: haz tu primera jugada.'}
              </p>
              <div className="retro" aria-live="polite">{juego.retro && <p className="retro-mal"><Sello bien={false} /><span><Texto plano>{juego.retro.texto}</Texto></span></p>}</div>
              {lista}
              <Chequeo valor={perfil.ajustes.chequeo} cambiar={(v) => void guardar({ ...perfil, ajustes: { ...perfil.ajustes, chequeo: v } })} />
              <div className="acciones">
                {fallo && <button type="button" className="boton" onClick={() => setFallo(false)}>Reintentar</button>}
                <button type="button" className="boton boton-suave" onClick={() => rendirse.current?.showModal()}>Rendirme</button>
              </div>
              <dialog ref={rendirse} className="dialogo" aria-labelledby="rendirse-titulo">
                <h2 id="rendirse-titulo">¿Terminar la partida?</h2>
                <p>Cuenta como derrota. Si solo quieres parar, usa «Guardar y salir».</p>
                <div className="acciones">
                  <button type="button" className="boton boton-peligro" onClick={() => { rendirse.current?.close(); despachar({ tipo: 'rendirse' }); }}>Rendirme</button>
                  <button type="button" className="boton boton-suave" onClick={() => rendirse.current?.close()}>Seguir jugando</button>
                </div>
              </dialog>
            </>
          )}
        </div>
      </main>
    </>
  );
}
