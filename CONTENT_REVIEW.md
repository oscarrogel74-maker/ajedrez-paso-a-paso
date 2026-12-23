# Revisión de contenido

Qué comprobó una máquina, qué no, y qué debería leer una persona que sepa ajedrez.

## Comprobado de forma automática en cada compilación

- Legalidad de las 106 posiciones y de toda jugada previa.
- Las respuestas de los 107 ejercicios, recalculadas con las reglas del juego.
- Que cada «mate en 1» sea mate en 1.
- Los dos ejercicios de «mejor jugada», comparados con Stockfish: la solución supera a la segunda opción por al menos 150 centipeones.
- Máximo de 60 palabras por pantalla, de 3 a 5 ejercicios por lección, dos pistas por ejercicio y definición de cada término en su primer uso.

## Origen de las posiciones

| Origen | Cantidad | Comprobación |
| --- | --- | --- |
| Lichess, problemas (CC0) | 16 | Coinciden con la base descargada |
| Lichess, aperturas (CC0) | 9 | Coinciden con el catálogo descargado |
| Posición inicial | 1 | Reglas |
| Construidas para enseñar una regla | 80 | Reglas del juego; no provienen de partidas |

La especificación pide no escribir posiciones de memoria. Las 80 construidas son diagramas mínimos (una torre en un tablero vacío, por ejemplo). Ninguna se presenta como partida o problema real, y todas las respuestas están calculadas.

## Comprobado una sola vez, no en cada compilación

Las frases que describen el tablero («el alfil protege a la torre», «nadie defiende a la dama») en las lecciones 9 a 13 se contrastaron con un cálculo de casillas atacadas. Si se edita una posición, hay que volver a leer su texto.

## Sin verificar: criterio pedagógico

Son consejos generales correctos en la enseñanza habitual, pero no son demostrables con código y no se contrastaron con una fuente publicada:

- Lección 4: «perder la dama suele decidir la partida».
- Lección 7: «avanzar el peón de e2 a e4 es una de las primeras jugadas más comunes».
- Lección 9: «revisa primero la captura».
- Lección 12: «casi siempre conviene coronar dama».
- Lección 13: «enroca pronto».
- La duración de cada lección (5 a 8 minutos) es una estimación. No se midió con una alumna.

## Pendiente de revisión humana

- Lectura completa de las 15 lecciones por alguien que juegue ajedrez.
- Prueba con una persona principiante: qué pantallas no se entienden a la primera.
- Naturalidad de la voz en el teléfono real; depende de las voces instaladas.
