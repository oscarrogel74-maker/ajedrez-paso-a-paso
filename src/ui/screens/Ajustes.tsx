import { useEffect, useRef, useState } from 'react';
import { borrarPerfil, esPersistente, pedirPersistencia } from '../../data/db.ts';
import type { Ajustes as TAjustes } from '../../data/types.ts';
import { formatSan } from '../../domain/notation.ts';
import { Marco } from '../components/Marco.tsx';
import { Exportar, Importar } from '../components/Respaldo.tsx';
import { useEstado, usePerfil } from '../estado.tsx';
import { ir } from '../ruta.ts';
import { hayVoz, narrar } from '../voz.ts';

function Opciones<K extends keyof TAjustes>({ campo, titulo, opciones }: { campo: K; titulo: string; opciones: [TAjustes[K], string][] }) {
  const perfil = usePerfil();
  const { guardar } = useEstado();
  return (
    <fieldset className="segmentos">
      <legend>{titulo}</legend>
      <div>
        {opciones.map(([v, n]) => (
          <label key={String(v)}>
            <input type="radio" name={campo} checked={perfil.ajustes[campo] === v} onChange={() => void guardar({ ...perfil, ajustes: { ...perfil.ajustes, [campo]: v } })} />
            <span>{n}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Ajustes() {
  const perfil = usePerfil();
  const { elegir, guardar, recargar } = useEstado();
  const [persistente, setPersistente] = useState<boolean | null>(null);
  const [nombre, setNombre] = useState(perfil.nombre);
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => void esPersistente().then(setPersistente), []);
  const renombrar = () => {
    const n = nombre.trim();
    if (n && n !== perfil.nombre) void guardar({ ...perfil, nombre: n });
    else setNombre(perfil.nombre);
  };

  return (
    <Marco titulo="Ajustes">
      <div className="ajustes">
        <section>
          <h2>Pantalla y lectura</h2>
          <Opciones campo="tema" titulo="Tema" opciones={[['sistema', 'Automático'], ['claro', 'Claro'], ['oscuro', 'Oscuro']]} />
          <Opciones campo="texto" titulo="Tamaño del texto" opciones={[['normal', 'Normal'], ['grande', 'Grande'], ['muy-grande', 'Muy grande']]} />
          <Opciones campo="notacion" titulo="Cómo se escriben las jugadas" opciones={[['es', `Español: ${formatSan('Nf3', 'es')}`], ['figurine', `Figuras: ${formatSan('Nf3', 'figurine')}`], ['en', 'Inglés: Nf3']]} />
        </section>
        <section>
          <h2>Sesión</h2>
          <Opciones campo="minutos" titulo="Avisarme para parar a los" opciones={[[5, '5 minutos'], [10, '10 minutos'], [15, '15 minutos']]} />
          {hayVoz() && (
            <>
              <Opciones campo="narracion" titulo="Leer cada pantalla en voz alta" opciones={[[false, 'No'], [true, 'Sí']]} />
              <button type="button" className="boton boton-suave" onClick={() => narrar('Así suena la voz de las lecciones. {m:Nf3}.')}>Probar la voz</button>
            </>
          )}
        </section>
        <section>
          <h2>Copia de seguridad</h2>
          <p>Tu avance vive solo en este dispositivo. Guarda una copia de vez en cuando, y siempre antes de cambiar de teléfono.</p>
          <Exportar />
          <Importar etiqueta="Restaurar una copia" />
          {persistente === true && <p className="ayuda">El navegador aceptó conservar los datos aunque falte espacio.</p>}
          {persistente === false && (
            <p className="ayuda">El navegador podría borrar los datos si falta espacio. <button type="button" className="termino" onClick={() => void pedirPersistencia().then(setPersistente)}>Pedir que los conserve</button></p>
          )}
        </section>
        <section>
          <h2>Perfil</h2>
          <label className="campo">Nombre<input value={nombre} maxLength={30} onChange={(e) => setNombre(e.target.value)} onBlur={renombrar} /></label>
          <div className="acciones">
            <button type="button" className="boton boton-suave" onClick={() => void elegir(null).then(() => ir(''))}>Cambiar de perfil</button>
            <button type="button" className="boton boton-peligro" onClick={() => dialogo.current?.showModal()}>Borrar este perfil</button>
          </div>
          <dialog ref={dialogo} className="dialogo" aria-labelledby="borrar-titulo">
            <h2 id="borrar-titulo">¿Borrar el perfil de {perfil.nombre}?</h2>
            <p>Se borra también todo su avance en este dispositivo. No se puede deshacer, salvo con una copia de seguridad.</p>
            <div className="acciones">
              <button type="button" className="boton boton-peligro" onClick={() => void borrarPerfil(perfil.id).then(() => elegir(null)).then(recargar).then(() => ir(''))}>Borrar perfil</button>
              <button type="button" className="boton boton-suave" onClick={() => dialogo.current?.close()}>Cancelar</button>
            </div>
          </dialog>
        </section>
        <section>
          <h2>Acerca de</h2>
          <p className="ayuda">Software libre con licencia GPL-3.0. Posiciones de práctica de la base de problemas y del catálogo de aperturas de Lichess, ambos de dominio público (CC0). Motor de juego y análisis: Stockfish 19, también con licencia GPL-3.0.</p>
        </section>
      </div>
    </Marco>
  );
}
