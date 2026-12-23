import { ProveedorGlosario } from './components/Texto.tsx';
import { usePerfil } from './estado.tsx';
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
import { Repaso } from './screens/Repaso.tsx';
import { Revision } from './screens/Revision.tsx';
import { Tactica } from './screens/Tactica.tsx';
import { Ubicacion } from './screens/Ubicacion.tsx';

/** Todo lo que necesita un perfil elegido. Se descarga aparte para que la primera pantalla no espere al curso completo. */
export default function Pantallas({ pantalla, parametro }: { pantalla: string; parametro: string }) {
  const perfil = usePerfil();
  const vista =
    pantalla === 'leccion' ? <Leccion id={parametro} />
    : pantalla === 'examen' ? <Examen nivel={Number(parametro)} />
    : pantalla === 'ubicacion' ? <Ubicacion />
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
  return <ProveedorGlosario>{vista}</ProveedorGlosario>;
}
