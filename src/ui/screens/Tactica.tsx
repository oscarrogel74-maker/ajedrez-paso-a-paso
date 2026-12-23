import { useEffect, useMemo, useRef, useState } from 'react';
import { cargarTactica } from '../../content/index.ts';
import { agregarRepasos, listarIntentos, registrarIntento } from '../../data/db.ts';
import { crearTarjeta } from '../../domain/repaso.ts';
import type { Problema } from '../../domain/schema.ts';
import { pistasUsadas } from '../../domain/step.ts';
import { avanzarTactica, comoEjercicio, conProblema, DIFICULTADES, elegirProblema, FILTRO_INICIAL, filtrar, TEMAS, type AccionTactica, type Filtro, type TacticaRun } from '../../domain/tactica.ts';
import { BotonesEjercicio } from '../components/Botones.tsx';
import { Ejercitar } from '../components/Ejercitar.tsx';
import { Atras } from '../components/Marco.tsx';
import { AvisoPlan, usePlan } from '../components/Plan.tsx';
import { useEnfoque } from '../enfoque.ts';
import { useEstado, useMotor, usePerfil } from '../estado.tsx';
import { ir } from '../ruta.ts';

export function Tactica() {
  const perfil = usePerfil();
  const [datos, setDatos] = useState<{ problemas: Problema[]; vistos: Map<string, number> } | null>(null);
  useEffect(() => {
    let vivo = true;
    void Promise.all([cargarTactica(), listarIntentos(perfil.id)]).then(([problemas, intentos]) => {
      const vistos = new Map<string, number>();
      for (const i of intentos) if (i.origen === 'tactica') vistos.set(i.ejercicioId, Math.max(i.fecha, vistos.get(i.ejercicioId) ?? 0));
      if (vivo) setDatos({ problemas, vistos });
    });
    return () => { vivo = false; };
  }, [perfil.id]);
  return datos ? <Entrenador {...datos} /> : <main className="contenido" aria-busy="true" />;
}

function Entrenador({ problemas, vistos: iniciales }: { problemas: Problema[]; vistos: Map<string, number> }) {
  const perfil = usePerfil();
  const { recargar } = useEstado();
  const vistos = useRef(iniciales);
  const plan = usePlan('tactica');
  const porId = useMemo(() => new Map(problemas.map((p) => [p.id, p])), [problemas]);
  const de = (id: string | null) => (id ? porId.get(id) ?? null : null);
  const { run, despachar } = useMotor<TacticaRun, AccionTactica>({
    clave: 'tactica',
    guardarInicio: true,
    iniciar: (g) => (g && (g.problema === null || porId.has(g.problema)) ? g : conProblema(g?.filtro ?? FILTRO_INICIAL, elegirProblema(problemas, g?.filtro ?? FILTRO_INICIAL, vistos.current, Math.random))),
    reducir: (r, a) => avanzarTactica(r, a, de(r.problema)),
    alCambiar: (antes, despues) => {
      const p = de(despues.problema);
      const paso = despues.paso;
      if (p && paso?.estado === 'resuelto' && antes.paso?.estado !== 'resuelto') {
        const d = { errores: paso.errores, pistas: pistasUsadas(paso), revelado: paso.revelado };
        vistos.current = new Map(vistos.current).set(p.id, Date.now());
        void registrarIntento({ perfilId: perfil.id, ejercicioId: p.id, tema: p.tema, origen: 'tactica', ...d });
        if (d.errores > 0 || d.revelado) void agregarRepasos([crearTarjeta({ perfilId: perfil.id, clave: `problema:${p.id}`, grupo: 'tactica' }, d, Date.now())]);
      }
      return true;
    },
  });
  useEnfoque(run ? run.problema ?? 'sin-problema' : undefined);
  if (!run) return <main className="contenido" aria-busy="true" />;
  const elegir = (f: Filtro) => elegirProblema(problemas, f, vistos.current, Math.random);
  const filtrarPor = (cambio: Partial<Filtro>) => { const f = { ...run.filtro, ...cambio }; despachar({ tipo: 'filtrar', filtro: f, siguiente: elegir(f) }); };
  const grupo = filtrar(problemas, run.filtro);
  const p = de(run.problema);
  const { ej, pos } = p ? comoEjercicio(p, run.filtro.tema !== 'mezcla') : { ej: null, pos: null };
  const r = run.paso;
  const costo = r?.estado === 'resuelto' && (r.errores > 0 || r.revelado);

  const filtros = (
    <div className="filtros">
      <label className="campo">Tema
        <select value={run.filtro.tema} onChange={(e) => filtrarPor({ tema: e.target.value as Filtro['tema'] })}>
          <option value="mezcla">Mezcla de temas</option>
          {TEMAS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
      </label>
      <fieldset className="segmentos">
        <legend>Dificultad</legend>
        <div>{DIFICULTADES.map((d) => (
          <label key={d.id}><input type="radio" name="dificultad" checked={run.filtro.dificultad === d.id} onChange={() => filtrarPor({ dificultad: d.id })} />{d.nombre}</label>
        ))}</div>
      </fieldset>
      <p className="ayuda">Has resuelto {grupo.filter((x) => vistos.current.has(x.id)).length} de {grupo.length} con este filtro.</p>
    </div>
  );
  return (
    <>
      <header className="cabecera">
        <button type="button" className="volver" onClick={() => void recargar().then(() => ir(''))}><Atras />Inicio</button>
      </header>
      <main>
        {ej && pos && r ? (
          <Ejercitar key={ej.id} ej={ej} pos={pos} run={r} despachar={despachar} titulo={<h1>Entrenador de táctica</h1>} despues={filtros}
            pie={
              <>
                <AvisoPlan vivo={plan} parte="tactica" salir={recargar} />
                {costo && <p className="ayuda">Este problema volverá en tu repaso.</p>}
                <BotonesEjercicio ej={ej} run={r} despachar={despachar} resuelto={
                  <button type="button" className="boton" onClick={() => despachar({ tipo: 'siguiente', siguiente: elegir(run.filtro) })}>Otro problema</button>
                } />
              </>
            } />
        ) : <div className="contenido"><h1>Entrenador de táctica</h1><p>No hay problemas con este filtro. Prueba otra dificultad.</p>{filtros}</div>}
      </main>
    </>
  );
}
