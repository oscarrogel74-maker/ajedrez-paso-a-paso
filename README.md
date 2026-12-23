# Ajedrez paso a paso

App web para aprender ajedrez en español, desde cero. Funciona sin conexión, sin cuentas y sin servidor: el progreso se guarda solo en el dispositivo.

Estado: fase 5 de 5. Incluye los niveles 0 a 6 (75 lecciones y 7 exámenes), prueba de ubicación opcional, partidas contra la máquina con revisión, diario de errores, plan diario de 15 minutos, 10 partidas modelo con «adivina la jugada», entrenador de táctica, repaso espaciado, perfiles, glosario, entrenador de coordenadas y copia de seguridad.

## Desarrollo

Necesita Node 22.18 o posterior.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Abre la app en desarrollo |
| `npm run validate:content` | Comprueba todo el contenido; falla si hay un error |
| `npm run content:respuestas` | Recalcula con Stockfish las respuestas a los errores; hace falta al cambiar una posición |
| `node scripts/torneo.ts 1 2 10` | Hace jugar 10 partidas al nivel 1 de la máquina contra el 2 |
| `npm test` | Pruebas unitarias |
| `npm run typecheck` | Tipos |
| `npm run build` | Valida el contenido, comprueba tipos y compila en `dist/` |

Recorrido en navegador (requiere Playwright con Chromium en el equipo; no es dependencia del proyecto):

```sh
npm run build && npx vite preview --port 4173 &
node e2e/recorrido.ts carpeta-de-capturas   # nivel 0 y su examen, a 390 y 1280 px
node e2e/fase2.ts carpeta-de-capturas       # niveles 1 y 2, exámenes, táctica y repaso; admite practica|nivel1|nivel2|examen
node e2e/fase3.ts carpeta-de-capturas       # niveles 3 a 5, exámenes y partidas; admite nivel3|nivel4|nivel5|examen|partidas
node e2e/fase4.ts carpeta-de-capturas       # máquina, revisión, diario y plan; admite partida|especiales|revision|plan|motor
node e2e/fase5.ts carpeta-de-capturas       # nivel 6, ubicación, teclado, sin conexión y arrastre en equipo lento; admite leccion|examen|ubicacion|teclado|sinred|finales|arrastre
node e2e/recarga-inmediata.ts               # ninguna jugada se pierde al cerrar
node e2e/extras.ts                          # dedo, pausa, coordenadas, perfiles, voz
```

## Organización

- `content/`: lecciones, posiciones, exámenes, aperturas, partidas modelo, problemas de táctica y glosario en JSON. No hay contenido dentro del código.
- `src/domain/`: reglas, corrección de ejercicios, lección y examen. Sin React y sin navegador.
- `src/data/`: perfiles, progreso y copia de seguridad en IndexedDB.
- `src/ui/`: tablero y pantallas.
- `scripts/`: validador de contenido y torneo entre los niveles de la máquina.

Stockfish 19 (versión ligera de un solo hilo) corre en un Worker dentro del navegador. Se guarda con el resto de la app, así que también juega sin conexión.

Cada acción guarda el estado completo de la lección o del examen, así que se puede cerrar en cualquier momento.

### Problemas de táctica

`content/tactica.json` tiene 1.484 problemas de Lichess, repartidos en 11 temas y 3 dificultades. Para volver a generarlo:

```sh
curl -s https://database.lichess.org/lichess_db_puzzle.csv.zst | zstd -dc | node scripts/importar-tactica.ts
```

El importador lee solo hasta llenar cada grupo; no guarda la base completa. En esa base, la posición es anterior a la jugada del rival: la app hace esa jugada y la persona resuelve desde la segunda.

### Partidas modelo

`content/partidas/todas.json` guarda las jugadas, las fuentes y las paradas (notas y jugadas para adivinar). La app convierte cada partida en una lección, así que se guarda después de cada jugada. El campo `tambien` lista otras jugadas igual de buenas según Stockfish; el validador lo comprueba.

### Partida contra la máquina

`src/domain/maquina.ts` define los seis niveles. Del 1 al 4, Stockfish analiza todas las jugadas legales y la app elige: a veces una mala a propósito, con la probabilidad de `descuido`. El 5 y el 6 usan el limitador de fuerza de Stockfish. Al cambiar un nivel, hay que volver a pasar el torneo.

### Revisión de partida

`src/domain/revision.ts` analiza cada posición y muestra hasta tres momentos. Solo explica un error si la causa se comprueba en el tablero y coincide con la línea de Stockfish; si no, muestra la mejor línea sin dar un motivo.

### Prueba de ubicación

`src/domain/ubicacion.ts` toma preguntas de los exámenes desde el nivel que toca. Al superar un nivel guarda el avance `ubicacion:<nivel>`, que abre el siguiente sin contar como examen aprobado.

### Arranque y fluidez

- La primera pantalla se descarga sola; el curso (`src/ui/Pantallas.tsx`) llega mientras se escribe el nombre. Lo que se importe desde `App.tsx`, `estado.tsx` o `Perfiles.tsx` retrasa el arranque.
- Las tablas de finales se calculan en `src/ui/tablas.worker.ts` mientras se lee la consigna. Sin Worker, se calculan al mover.
- La casilla de destino de un arrastre sale del punto donde se soltó la pieza (`Tablero.tsx`), no de la que alcanzó a dibujar la biblioteca: en un teléfono lento no coinciden.

### Repaso espaciado

Cada ejercicio de una lección terminada y cada problema fallado se vuelve una tarjeta. El calendario lo calcula [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs), con un máximo de 10 repasos al día.

### Contenido por audiencia

Cada lección pertenece a un `concepto` y a una `audience` (`adult` o `child`). Dos versiones del mismo concepto pueden usar las mismas posiciones validadas. Hoy solo existe contenido `adult`.

### Agregar un ejercicio

1. Agrega la posición en `content/posiciones/` con su `fuente`.
2. Agrega el ejercicio en la lección, con dos pistas.
3. Ejecuta `npm run content:respuestas` si la posición es nueva o cambió.
4. Ejecuta `npm run validate:content`. El validador recalcula la respuesta; no la da por buena.

Las posiciones de tipo `sandbox` pueden no tener reyes y solo sirven para practicar movimientos. Todas las demás deben ser legales.

## Publicación

Cada cambio en `main` se valida, se prueba y se publica en GitHub Pages (`.github/workflows/publicar.yml`). El trabajo en curso va en otra rama hasta que se revise. En el repositorio, Settings → Pages → Source debe estar en «GitHub Actions».

## Licencias

- Código: GPL-3.0-or-later (ver `LICENSE`).
- Motor: [Stockfish 19](https://stockfishchess.org/) compilado por [stockfish.js](https://github.com/nmrugg/stockfish.js), GPL-3.0. Se distribuye con la app.
- Problemas: [base de datos de Lichess](https://database.lichess.org/), CC0.
- Partidas modelo: las jugadas son hechos históricos de dominio público; cada partida cita sus fuentes. Las notas son propias.
- Nombres y líneas de aperturas: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0.
- Tipografías Alegreya y Alegreya Sans: SIL Open Font License.
