import { useRegisterSW } from 'virtual:pwa-register/react';
import { useEstado } from './estado.tsx';
import { ProveedorGlosario } from './components/Texto.tsx';
import { useRuta } from './ruta.ts';
import { Ajustes } from './screens/Ajustes.tsx';
import { Coordenadas } from './screens/Coordenadas.tsx';
import { Examen } from './screens/Examen.tsx';
import { Glosario } from './screens/Glosario.tsx';
import { Inicio } from './screens/Inicio.tsx';
import { Leccion } from './screens/Leccion.tsx';
import { Perfiles } from './screens/Perfiles.tsx';

export function App() {
  const { cargando, perfil } = useEstado();
  const [pantalla, parametro = ''] = useRuta();
  const { needRefresh: [hayNueva], updateServiceWorker } = useRegisterSW();
  if (cargando) return null;
  if (!perfil) return <Perfiles />;
  const vista =
    pantalla === 'leccion' ? <Leccion id={parametro} />
    : pantalla === 'examen' ? <Examen nivel={Number(parametro)} />
    : pantalla === 'coordenadas' ? <Coordenadas />
    : pantalla === 'glosario' ? <Glosario />
    : pantalla === 'ajustes' ? <Ajustes key={perfil.id} />
    : <Inicio />;
  return (
    <ProveedorGlosario>
      {vista}
      {hayNueva && pantalla !== 'leccion' && pantalla !== 'examen' && (
        <div className="aviso aviso-fijo" role="status">
          <p>Hay una versión nueva de la app.</p>
          <button type="button" className="boton boton-suave" onClick={() => void updateServiceWorker(true)}>Actualizar</button>
        </div>
      )}
    </ProveedorGlosario>
  );
}
