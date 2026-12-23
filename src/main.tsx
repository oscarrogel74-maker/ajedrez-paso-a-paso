import './ui/fuentes.css';
import './ui/estilos.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, cargarPantallas } from './ui/App.tsx';
import { ProveedorEstado } from './ui/estado.tsx';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <ProveedorEstado>
      <App />
    </ProveedorEstado>
  </StrictMode>,
);

// El resto del curso se descarga mientras se ve la primera pantalla. Si falla, se reintenta al abrirlo.
void cargarPantallas().catch(() => {});
