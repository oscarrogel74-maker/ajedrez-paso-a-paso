import { useEffect, useMemo, useRef } from 'react';
import { huella, lecciones, posiciones } from '../../content/index.ts';
import { registrarAvance, registrarIntento } from '../../data/db.ts';
import { avanzarLeccion, ejercicioDe, retomarLeccion, type AccionLeccion, type CtxLeccion, type LeccionRun } from '../../domain/lesson.ts';
import type { Leccion as TLeccion } from '../../domain/schema.ts';
import { Tablero } from '../board/Tablero.tsx';
import { Pieza } from '../board/Pieza.tsx';
import { Ejercitar } from '../components/Ejercitar.tsx';
import { Bocina, Cerrar } from '../components/Marco.tsx';
import { Texto } from '../components/Texto.tsx';
import { useEstado, useMotor, usePerfil } from '../estado.tsx';
import { ir } from '../ruta.ts';
import { usePausaSugerida } from '../sesion.ts';
import { callar, hayVoz, narrar } from '../voz.ts';

/** Proporción de ejercicios resueltos al primer intento. */
function proporcion(l: TLeccion, run: LeccionRun): number {
  const ejs = l.pasos.filter((p) => p.tipo === 'ejercicio');
  return ejs.filter((p) => { const r = run.resultados[p.ejercicio.id]; return r && r.errores === 0 && !r.revelado; }).length / ejs.length;
}

export function Leccion({ id }: { id: string }) {
  const leccion = lecciones.find((l) => l.id === id);
  if (!leccion) return <main className="contenido"><h1>Esta lección no existe</h1><a className="boton" href="#/">Volver al inicio</a></main>;
  return <Reproductor key={id} leccion={leccion} />;
}

function Reproductor({ leccion }: { leccion: TLeccion }) {
  const perfil = usePerfil();
  const { recargar } = useEstado();
  const clave = `leccion:${leccion.id}`;
  const ctx = useMemo<CtxLeccion>(() => ({ leccion, version: huella(leccion), posiciones }), [leccion]);
  const titulo = useRef<HTMLHeadingElement>(null);
  const primera = useRef(true);
  const pausa = usePausaSugerida(perfil.ajustes.minutos);

  const { run, despachar } = useMotor<LeccionRun, AccionLeccion>({
    clave,
    iniciar: (g) => retomarLeccion(ctx, g),
    reducir: (r, a) => avanzarLeccion(ctx, r, a),
    alCambiar: (antes, despues) => {
      for (const [ejercicioId, r] of Object.entries(despues.resultados))
        if (!antes.resultados[ejercicioId]) void registrarIntento({ perfilId: perfil.id, ejercicioId, tema: leccion.concepto, origen: 'leccion', ...r });
      const termino = despues.pasoId === 'fin';
      if (termino && antes.pasoId !== 'fin') void registrarAvance(perfil.id, clave, proporcion(leccion, despues), true);
      return !termino;
    },
  });

  const paso = run ? leccion.pasos[run.indice] : undefined;
  const ej = paso ? ejercicioDe(paso) : null;
  const guion = !paso ? '' : paso.tipo === 'explicacion' ? `${paso.titulo}. ${paso.texto}`
    : paso.tipo === 'practica' ? `${paso.titulo}. ${paso.texto} ${paso.ejercicio.enunciado}`
    : paso.tipo === 'ejercicio' ? paso.ejercicio.enunciado : paso.texto;

  useEffect(() => {
    if (!paso) return;
    if (!primera.current) { titulo.current?.focus({ preventScroll: true }); scrollTo(0, 0); }
    primera.current = false;
    if (perfil.ajustes.narracion) narrar(guion);
    return callar;
    // Solo al cambiar de pantalla.
  }, [paso?.id]);

  if (!run || !paso) return <main className="contenido" aria-busy="true" />;

  const salir = () => { callar(); void recargar().then(() => ir('')); };
  const siguienteLeccion = lecciones.find((l) => l.audience === leccion.audience && l.nivel === leccion.nivel && l.orden === leccion.orden + 1);
  const cabecera = (
    <header className="cabecera cabecera-leccion">
      <button type="button" className="volver" onClick={salir}><Cerrar />Guardar y salir</button>
      <ol className="avance" aria-label={`Pantalla ${run.indice + 1} de ${leccion.pasos.length}`}>
        {leccion.pasos.map((p, i) => <li key={p.id} data-estado={i < run.indice ? 'hecho' : i === run.indice ? 'actual' : undefined} />)}
      </ol>
      {hayVoz() ? <button type="button" className="boton-icono" onClick={() => narrar(guion)} aria-label="Escuchar esta pantalla"><Bocina /></button> : <span />}
    </header>
  );
  const anterior = run.indice > 0 && (
    <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'anterior' })}>Anterior</button>
  );
  const continuar = <button type="button" className="boton" onClick={() => despachar({ tipo: 'siguiente' })}>Continuar</button>;
  const aviso = pausa.visible && (
    <div className="aviso" role="status">
      <p>Llevas {perfil.ajustes.minutos} minutos. Tu avance está guardado.</p>
      <div><button type="button" className="boton boton-suave" onClick={salir}>Terminar por hoy</button>
        <button type="button" className="boton boton-suave" onClick={pausa.seguir}>Seguir</button></div>
    </div>
  );

  if (paso.tipo === 'conclusion') {
    return (
      <>
        {cabecera}
        <main className="cierre">
          <Pieza codigo={leccion.pieza} className="cierre-pieza" />
          <h1 ref={titulo} tabIndex={-1}><Texto plano>{paso.texto}</Texto></h1>
          <p>Terminaste «{leccion.titulo}».</p>
          <div className="acciones">
            {siguienteLeccion
              ? <button type="button" className="boton" onClick={() => void recargar().then(() => ir(`leccion/${siguienteLeccion.id}`))}>Siguiente: {siguienteLeccion.titulo}</button>
              : <button type="button" className="boton" onClick={() => void recargar().then(() => ir(`examen/${leccion.nivel}`))}>Hacer el examen del nivel</button>}
            <button type="button" className="boton boton-suave" onClick={salir}>Volver al inicio</button>
          </div>
          {aviso}
        </main>
      </>
    );
  }

  if (paso.tipo === 'explicacion') {
    return (
      <>
        {cabecera}
        <main className="pantalla">
          <div className="pantalla-tablero">
            <Tablero fen={run.paso.fen} modo="ver" etiqueta={paso.titulo} ultima={run.paso.ultima} marcas={paso.marcas ?? []} flechas={paso.flechas ?? []} />
          </div>
          <div className="pantalla-panel">
            <h1 ref={titulo} tabIndex={-1}>{paso.titulo}</h1>
            <p className="explicacion"><Texto>{paso.texto}</Texto></p>
            <div className="pie">
              {aviso}
              <div className="acciones">{continuar}{anterior}</div>
            </div>
          </div>
        </main>
      </>
    );
  }

  const pos = posiciones.get(ej!.posicion)!;
  const r = run.paso;
  const nEj = leccion.pasos.filter((p, i) => p.tipo === 'ejercicio' && i <= run.indice).length;
  const totalEj = leccion.pasos.filter((p) => p.tipo === 'ejercicio').length;
  const pie = (
    <>
      {aviso}
      <div className="acciones">
        {r.estado === 'resuelto' && continuar}
        {r.estado === 'refutado' && <button type="button" className="boton" onClick={() => despachar({ tipo: 'reintentar' })}>Intentar de nuevo</button>}
        {r.estado === 'activo' && ej!.objetivo.tipo === 'casillas' && ej!.objetivo.correctas.length > 1 && (
          <button type="button" className="boton" disabled={r.marcadas.length === 0} onClick={() => despachar({ tipo: 'comprobar' })}>Comprobar</button>
        )}
        {r.estado === 'activo' && (r.pistas < 2
          ? <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'pista' })}>{r.pistas === 0 ? 'Pista' : 'Otra pista'}</button>
          : <button type="button" className="boton boton-suave" onClick={() => despachar({ tipo: 'revelar' })}>Ver solución</button>)}
        {anterior}
      </div>
    </>
  );
  return (
    <>
      {cabecera}
      <main>
        <Ejercitar key={paso.id} ej={ej!} pos={pos} run={r} despachar={despachar} pie={pie}
          titulo={<h1 ref={titulo} tabIndex={-1}>{paso.tipo === 'practica' ? paso.titulo : `Ejercicio ${nEj} de ${totalEj}`}</h1>}
          {...(paso.tipo === 'practica' ? { texto: paso.texto } : {})} />
      </main>
    </>
  );
}
