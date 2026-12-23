# Ajedrez paso a paso

App web para aprender ajedrez en español, desde cero. Funciona sin conexión, sin cuentas y sin servidor: el progreso se guarda solo en el dispositivo.

Estado: fase 1 de 5. Incluye el nivel 0 (15 lecciones y examen), perfiles, glosario, entrenador de coordenadas y copia de seguridad.

## Desarrollo

Necesita Node 22.18 o posterior.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Abre la app en desarrollo |
| `npm run validate:content` | Comprueba todo el contenido; falla si hay un error |
| `npm test` | Pruebas unitarias |
| `npm run typecheck` | Tipos |
| `npm run build` | Valida el contenido, comprueba tipos y compila en `dist/` |

Recorrido en navegador (requiere Playwright con Chromium en el equipo; no es dependencia del proyecto):

```sh
npm run build && npx vite preview --port 4173 &
node e2e/recorrido.ts carpeta-de-capturas   # las 15 lecciones y el examen, a 390 y 1280 px
node e2e/recarga-inmediata.ts               # ninguna jugada se pierde al cerrar
node e2e/extras.ts                          # dedo, pausa, coordenadas, perfiles, voz
```

## Organización

- `content/`: lecciones, posiciones, exámenes y glosario en JSON. No hay contenido dentro del código.
- `src/domain/`: reglas, corrección de ejercicios, lección y examen. Sin React y sin navegador.
- `src/data/`: perfiles, progreso y copia de seguridad en IndexedDB.
- `src/ui/`: tablero y pantallas.
- `scripts/`: validador de contenido. Usa Stockfish solo en desarrollo.

Cada acción guarda el estado completo de la lección o del examen, así que se puede cerrar en cualquier momento.

### Contenido por audiencia

Cada lección pertenece a un `concepto` y a una `audience` (`adult` o `child`). Dos versiones del mismo concepto pueden usar las mismas posiciones validadas. Hoy solo existe contenido `adult`.

### Agregar un ejercicio

1. Agrega la posición en `content/posiciones/` con su `fuente`.
2. Agrega el ejercicio en la lección, con dos pistas.
3. Ejecuta `npm run validate:content`. El validador recalcula la respuesta; no la da por buena.

Las posiciones de tipo `sandbox` pueden no tener reyes y solo sirven para practicar movimientos. Todas las demás deben ser legales.

## Publicación

Cada cambio en `main` se valida, se prueba y se publica en GitHub Pages (`.github/workflows/publicar.yml`). El trabajo en curso va en otra rama hasta que se revise. En el repositorio, Settings → Pages → Source debe estar en «GitHub Actions».

## Licencias

- Código: GPL-3.0-or-later (ver `LICENSE`), compatible con Stockfish.
- Problemas: [base de datos de Lichess](https://database.lichess.org/), CC0.
- Nombres y líneas de aperturas: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0.
- Tipografías Alegreya y Alegreya Sans: SIL Open Font License.
