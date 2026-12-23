# Revisión de contenido

Qué comprobó una máquina, qué no, y qué debería leer una persona que sepa ajedrez.

## Comprobado de forma automática en cada compilación

- Legalidad de las 294 posiciones y de toda jugada previa.
- Las respuestas de los 280 ejercicios, por tres vías según su tipo:
  - 188 se recalculan con las reglas del juego.
  - 85 son problemas de varias jugadas de Lichess. Se comprueba que la línea sea legal y esté completa; que sea la mejor lo respalda Lichess, no este validador, salvo en los mates.
  - 7 piden la mejor jugada. Stockfish debe preferir la solución a la segunda opción por al menos 150 centipeones.
- En otros 26 ejercicios que admiten varias respuestas, Stockfish confirma que ninguna de las aceptadas es una mala jugada.
- Que cada «mate en 1» y cada «mate en 2» lo sea, con una sola primera jugada correcta en los de dos.
- Los 1.484 problemas del entrenador: legales, con respuesta completa, dentro del rango de dificultad y sin repetir los de lecciones y exámenes.
- Las 928 respuestas guardadas a jugadas equivocadas: son legales y coinciden con el análisis guardado de Stockfish.
- Las frases que dicen qué pieza ataca, defiende o clava a otra, cuando siguen un patrón que el validador reconoce. Una frase con otra redacción no se comprueba sola.
- Máximo de 60 palabras por pantalla, de 3 a 5 ejercicios por lección, dos pistas por ejercicio y definición de cada término en su primer uso.

## Origen de las posiciones de lecciones y exámenes

| Origen | Cantidad | Comprobación |
| --- | --- | --- |
| Lichess, problemas (CC0) | 129 | Copiadas de la base descargada |
| Lichess, aperturas (CC0) | 29 | Copiadas del catálogo descargado |
| Posición inicial | 1 | Reglas |
| Construidas para enseñar una regla | 135 | Reglas del juego y Stockfish; no provienen de partidas |

La especificación pide no escribir posiciones de memoria. Las 135 construidas son diagramas mínimos (una torre contra un caballo sin defensa, por ejemplo) o secuencias elementales, como el mate del pastor. Ninguna se presenta como partida o problema real, y todas las respuestas están calculadas.

## Temas del entrenador de táctica

Lichess pone sus etiquetas de tema con un programa, y algunas son discutibles. Solo entraron problemas con un único tema de los 11.

- **El motivo se comprobó en el tablero** en ocho temas: mate en 1, mate en 2, pasillo, pieza colgada, ataque doble, clavada, enfilada y jaque doble. La comprobación es mínima: confirma que el motivo aparece, no que sea la idea principal.
- **Solo respalda la etiqueta de Lichess** en tres temas: ataque descubierto, quitar al defensor y desviación. Son 404 problemas. La solución es correcta; lo dudoso es si el tema es el mejor nombre para ella.

La dificultad (fácil, media, difícil) sale de la puntuación de Lichess, calculada con personas que ya juegan en línea. Para una principiante, «fácil» puede no serlo.

## Comprobado una sola vez, no en cada compilación

- Las descripciones del tablero en las lecciones 9 a 13 del nivel 0.
- Las frases «el rey se aparta» y «el rey está obligado a moverse» del nivel 2: en los 23 ejercicios que las usan, la respuesta del rival es una jugada de rey.

Si se edita una posición, hay que volver a leer su texto.

## Sin verificar: criterio pedagógico

Son consejos generales de la enseñanza habitual, pero no son demostrables con código y no se contrastaron con una fuente publicada.

Nivel 0:

- Lección 4: «perder la dama suele decidir la partida».
- Lección 7: «avanzar el peón de e2 a e4 es una de las primeras jugadas más comunes».
- Lección 9: «revisa primero la captura».
- Lección 12: «casi siempre conviene coronar dama».
- Lección 13: «enroca pronto».

Nivel 1:

- Lección 1: los valores 1, 3, 3, 5 y 9. Son la convención más usada, no una medida exacta; la lección lo dice.
- Lección 5: «empieza la partida con un peón en el centro».
- Lección 6: caballos y alfiles antes que la dama, no mover dos veces la misma pieza al principio, y «lo más usado es Cc6» para defender e5.
- Lección 10: el método de dejar la dama «a un salto de caballo» del rey.

Nivel 2:

- Lección 1: «un ataque doble con jaque es el más fuerte».
- Lección 7: «el jaque más fuerte», para el jaque doble.
- Lección 9: «un jaque es la forma más segura» de desviar a un defensor.

La duración de cada lección (5 a 8 minutos) es una estimación. No se midió con una alumna.

## Pendiente de revisión humana

- Lectura completa de las 37 lecciones por alguien que juegue ajedrez.
- Prueba con una persona principiante: qué pantallas no se entienden a la primera.
- El salto entre el nivel 1 y el nivel 2, donde aparecen posiciones de partidas reales con muchas piezas.
- Naturalidad de la voz en el teléfono real; depende de las voces instaladas.
