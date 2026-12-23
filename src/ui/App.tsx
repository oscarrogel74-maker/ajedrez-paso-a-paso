import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useEstado } from './estado.tsx';
import { ProveedorGlosario } from './components/Texto.tsx';
import { useRuta } from './ruta.ts';
import { Ajustes } from './screens/Ajustes.tsx';
import { Coordenadas } from './screens/Coordenadas.tsx';
import { Diario } from './screens/Diario.tsx';
import { Examen } from './screens/Examen.tsx';
import { Glosario } from './screens/Glosario.tsx';
import { Inicio } from './screens/Inicio.tsx';
import { Jugar } from './screens/Jugar.tsx';
import { Leccion } from './screens/Leccion.tsx';
import { Nivel } from './screens/Nivel.tsx';
import { Partida, Partidas } from './screens/Partidas.tsx';
import { Perfiles } from './screens/Perfiles.tsx';
import { Repaso } from './screens/Repaso.tsx';
import { Revision } from './screens/Revision.tsx';
import { Tactica } from './screens/Tactica.tsx';

/** Aquí no se interrumpe: el aviso de versión nueva espera a la siguiente pantalla. */
const EN_EJERCICIO = new Set(['leccion', 'examen', 'repaso', 'tactica', 'partida', 'jugar', 'revision']);

export function App() {
  const { cargando, perfil } = useEstado();
  const [pantalla = '', parametro = ''] = useRuta();
  const { needRefresh: [hayNueva], updateServiceWorker } = useRegisterSW();
  const [bloqueada, setBloqueada] = useState(false);
  useEffect(() => {
    const avisar = () => setBloqueada(true);
    addEventListener('datos-bloqueados', avisar);
    return () => removeEventListener('datos-bloqueados', avisar);
  }, []);
  if (cargando && bloqueada) return <main className="contenido"><h1>Cierra las otras ventanas de la app</h1><p>Hay otra pestaña abierta con la versión anterior. Ciérrala y esta seguirá sola. Tu avance está guardado.</p></main>;
  if (cargando) return null;
  if (!perfil) return <Perfiles />;
  const vista =
    pantalla === 'leccion' ? <Leccion id={parametro} />
    : pantalla === 'examen' ? <Examen nivel={Number(parametro)} />
    : pantalla === 'nivel' ? <Nivel nivel={Number(parametro)} />
    : pantalla === 'repaso' ? <Repaso />
    : pantalla === 'tactica' ? <Tactica />
    : pantalla === 'partidas' ? <Partidas />
    : pantalla === 'partida' ? <Partida id={parametro} />
    : pantalla === 'jugar' ? <Jugar />
    : pantalla === 'revision' ? <Revision id={parametro} />
    : pantalla === 'diario' ? <Diario />
    : pantalla === 'coordenadas' ? <Coordenadas />
    : pantalla === 'glosario' ? <Glosario />
    : pantalla === 'ajustes' ? <Ajustes key={perfil.id} />
    : <Inicio />;
  return (
    <ProveedorGlosario>
      {vista}
      {hayNueva && !EN_EJERCICIO.has(pantalla) && (
        <div className="aviso aviso-fijo" role="status">
          <p>Hay una versión nueva de la app.</p>
          <button type="button" className="boton boton-suave" onClick={() => void updateServiceWorker(true)}>Actualizar</button>
        </div>
      )}
    </ProveedorGlosario>
  );
}
