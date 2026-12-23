import { useState, type FormEvent } from 'react';
import { pedirPersistencia } from '../../data/db.ts';
import { AJUSTES_INICIALES, type Perfil } from '../../data/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Instalar } from '../components/Instalar.tsx';
import { Importar } from '../components/Respaldo.tsx';
import { useEstado } from '../estado.tsx';
import { ir } from '../ruta.ts';

const PIEZAS = [['wN', 'Caballo'], ['wQ', 'Dama'], ['wR', 'Torre'], ['wB', 'Alfil'], ['wP', 'Peón'], ['wK', 'Rey']] as const;
const COLORES = ['Verde', 'Azul', 'Ciruela', 'Ocre', 'Coral', 'Gris'];

export function Perfiles() {
  const { perfiles, elegir } = useEstado();
  const [creando, setCreando] = useState(false);
  if (perfiles.length === 0 || creando) return <Nuevo primero={perfiles.length === 0} alCancelar={() => setCreando(false)} />;
  return (
    <main className="puerta">
      <h1>¿Quién juega?</h1>
      <ul className="perfiles">
        {perfiles.map((p) => (
          <li key={p.id}><button type="button" onClick={() => void elegir(p.id).then(() => ir(''))}><Avatar avatar={p.avatar} grande />{p.nombre}</button></li>
        ))}
      </ul>
      <div className="acciones"><button type="button" className="boton boton-suave" onClick={() => setCreando(true)}>Agregar perfil</button></div>
    </main>
  );
}

function Nuevo({ primero, alCancelar }: { primero: boolean; alCancelar: () => void }) {
  const { guardar, elegir } = useEstado();
  const [nombre, setNombre] = useState('');
  const [pieza, setPieza] = useState('wN');
  const [color, setColor] = useState(0);
  const [error, setError] = useState('');

  async function crear(e: FormEvent) {
    e.preventDefault();
    const limpio = nombre.trim();
    if (!limpio) { setError('Escribe un nombre para guardar tu avance.'); return; }
    const p: Perfil = { id: crypto.randomUUID(), nombre: limpio.slice(0, 30), avatar: { pieza, color }, audience: 'adult', creado: Date.now(), ajustes: AJUSTES_INICIALES };
    await guardar(p);
    void pedirPersistencia();
    await elegir(p.id);
    ir('');
  }

  return (
    <main className="puerta">
      <h1>{primero ? 'Ajedrez paso a paso' : 'Nuevo perfil'}</h1>
      {primero && <p className="entrada">Aprende desde cero, unos minutos a la vez. Puedes salir cuando quieras: vuelves justo donde quedaste.</p>}
      {primero && <Instalar />}
      <form onSubmit={(e) => void crear(e)} noValidate>
        <label className="campo">Tu nombre
          <input value={nombre} onChange={(e) => { setNombre(e.target.value); setError(''); }} maxLength={30} autoComplete="given-name" aria-invalid={error !== ''} aria-describedby="nombre-error" />
        </label>
        <p id="nombre-error" className="error" role="alert">{error}</p>
        <fieldset className="elegir">
          <legend>Tu pieza</legend>
          {PIEZAS.map(([v, n]) => (
            <label key={v} title={n}><input type="radio" name="pieza" checked={pieza === v} onChange={() => setPieza(v)} aria-label={n} /><Avatar avatar={{ pieza: v, color }} /></label>
          ))}
        </fieldset>
        <fieldset className="elegir">
          <legend>Tu color</legend>
          {COLORES.map((n, i) => (
            <label key={n} title={n}><input type="radio" name="color" checked={color === i} onChange={() => setColor(i)} aria-label={n} /><span className="muestra" data-color={i} /></label>
          ))}
        </fieldset>
        <div className="acciones">
          <button type="submit" className="boton">Crear perfil</button>
          {!primero && <button type="button" className="boton boton-suave" onClick={alCancelar}>Cancelar</button>}
        </div>
      </form>
      {primero && <Importar etiqueta="Ya tengo una copia de seguridad" />}
      <p className="ayuda">Tu avance se guarda solo en este dispositivo. No hay cuentas ni anuncios.</p>
    </main>
  );
}
