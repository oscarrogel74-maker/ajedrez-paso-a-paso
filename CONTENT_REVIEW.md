# Revisión de contenido

Qué comprobó una máquina, qué no, y qué debería leer una persona que sepa ajedrez.

## Comprobado de forma automática en cada compilación

- Legalidad de las 610 posiciones y de toda jugada previa.
- Las respuestas de los 646 ejercicios (581 de lecciones y exámenes, 65 de partidas modelo), por vías distintas según su tipo:
  - 327 se recalculan con las reglas del juego o con tablas exactas.
  - 151 son problemas de varias jugadas de Lichess, sin contar los que piden dar mate. Se comprueba que la línea sea legal y esté completa; que sea la mejor lo respalda Lichess, no este validador.
  - 21 piden la mejor jugada. Stockfish debe preferir la solución a la segunda opción por al menos 150 centipeones.
  - 30 piden una línea de apertura. Debe llegar a la posición exacta del catálogo de Lichess, y ninguna jugada puede valer 100 centipeones menos que la mejor.
  - 45 piden un plan (ocupar una columna, crear un peón pasado…). La meta se calcula con las reglas; Stockfish confirma que ninguna jugada aceptada vale 100 centipeones menos que la mejor.
  - 12 son finales de torre y peón. Stockfish confirma que cada jugada conserva la victoria o las tablas.
- **Excepción a la regla de «una sola respuesta clara»**: en una apertura o en una partida modelo suele haber varias jugadas buenas. Si la alumna juega otra igual de buena según Stockfish, la app se lo dice, no lo cuenta como error y le pide la de la línea.
- Las 10 partidas modelo: 548 medias jugadas legales, y cada nota puesta en la jugada que describe.
- Los finales de rey y peón contra rey se resuelven con una tabla exacta calculada en la app.
- Que cada «mate en 1», «mate en 2» y «mate en 3» lo sea, con una sola primera jugada correcta en los de dos y tres. En los de tres, además, la segunda jugada es única y no hay un mate más corto.
- Las preguntas de cálculo del nivel 6: la línea imaginada es legal, el enunciado la dice completa y en orden, y la respuesta sale de reproducirla. La amenaza del rival se calcula dándole el turno.
- Las jugadas candidatas señaladas con flechas: son legales, el texto las nombra y una es la solución.
- Los 1.484 problemas del entrenador: legales, con respuesta completa, dentro del rango de dificultad y sin repetir los de lecciones y exámenes.
- Las 2.566 respuestas guardadas a jugadas equivocadas: son legales y coinciden con el análisis guardado de Stockfish.
- Las frases que dicen qué pieza ataca, defiende o clava a otra, cuando siguen un patrón que el validador reconoce. Una frase con otra redacción no se comprueba sola.
- Máximo de 60 palabras por pantalla, de 3 a 5 ejercicios por lección, dos pistas por ejercicio y definición de cada término en su primer uso.

## Origen de las posiciones de lecciones y exámenes

| Origen | Cantidad | Comprobación |
| --- | --- | --- |
| Lichess, problemas (CC0) | 279 | Copiadas de la base descargada |
| Lichess, aperturas (CC0) | 65 | Copiadas del catálogo descargado |
| Partidas modelo | 20 | Reproducidas desde la partida que citan |
| Posición inicial | 3 | Reglas |
| Construidas para enseñar una idea | 243 | Reglas del juego y Stockfish; no provienen de partidas |

La especificación pide no escribir posiciones de memoria. Las 243 construidas son diagramas mínimos (una torre contra un caballo sin defensa, por ejemplo), secuencias elementales, como el mate del pastor, posiciones preparadas para mostrar un plan de los niveles 3 y 4, o el tablero al que llega una línea del nivel 6. Ninguna se presenta como partida o problema real, y todas las respuestas están calculadas.

## Partidas modelo

| Partida | Fuentes contrastadas |
| --- | --- |
| Réti–Tartakower, Morphy–Brunswick, Polgár–Berkes, Anderssen–Dufresne, Smyslov–Rudakovsky, Botvinnik–Capablanca, Fischer–Spassky, Capablanca–Tartakower | PGN Mentor y al menos un estudio de Lichess |
| Gaprindashvili–Blagidze, Menchik–Thomas | **Solo estudios de Lichess**, dos y tres. Pueden haberse copiado entre sí |

- Las jugadas coinciden en todas las fuentes. El año y el lugar salen de ellas.
- El nombre de la apertura se contrastó con el catálogo de Lichess. En Capablanca–Tartakower, las jugadas llegan a la holandesa por otro orden; el código A85 de PGN Mentor lo confirma.
- Las notas son propias. Las evaluaciones que mencionan a Stockfish salen de su análisis; las demás explican la idea y no las revisó un jugador fuerte.
- **De conocimiento general, sin fuente contrastada**: que Menchik fue la primera campeona mundial, que Gaprindashvili, Smyslov, Botvinnik, Capablanca, Fischer y Spassky fueron campeones, que Polgár venció a varios campeones, y frases como «la partida más usada para enseñar» o «muy estudiado».

## Finales

- **Rey y peón contra rey**: la tabla de la app se comparó una vez con las tablas Syzygy en 331.352 posiciones, sin diferencias.
- **Torre y peón contra torre (Lucena y Philidor)**: solo los respalda Stockfish. No se pudieron contrastar con tablas exactas porque el archivo no estaba disponible desde el entorno de trabajo.

- **Finales «ganados» del nivel 6, lección 9**: los ocho finales a los que se simplifica se evaluaron con Stockfish. La ventaja mínima es de 589 centipeones. No se contrastaron con tablas exactas.

## Prueba de ubicación

- Usa las preguntas de los exámenes, ya comprobadas: hasta seis por nivel, de temas distintos. Un nivel se supera con cinco aciertos; el segundo error termina la prueba.
- **El corte es una elección, no una medida.** Con seis preguntas, quien acierta el 90 % de un nivel lo supera el 89 % de las veces; quien acierta el 80 %, el 66 %; quien responde al azar entre dos opciones, el 11 %. Se prefirió que ubique un poco bajo: repasar cuesta menos que empezar perdida.
- Si ubica mal no encierra a nadie: los niveles superados quedan abiertos, y el examen de cada nivel se puede hacer sin terminar las lecciones.
- No lleva al nivel 6 a quien no supere el 5; el nivel 6 no se puede saltar.

## Error corregido en la lectura de Stockfish

Al llegar al límite de análisis, Stockfish repite la lista de jugadas con una vuelta a medias, y una de ellas queda con un valor falso. El validador de la fase 2 leía esa lista. Ahora usa la última vuelta completa. Se recalcularon todos los análisis: el contenido publicado seguía siendo válido, y solo cambió una frase en la respuesta a una jugada equivocada.

## Partidas contra la máquina

**Orden de los niveles.** Se comprobó haciéndolos jugar entre sí, 20 partidas por pareja. Puntos del nivel más alto:

| Niveles | Puntos de 20 |
| --- | --- |
| 1 contra 2 | 19,5 |
| 2 contra 3 | 17 |
| 3 contra 4 | 16 |
| 4 contra 5 | 16,5 |
| 5 contra 6 | 19 |

- **La fuerza no está medida con personas.** Por eso la app no muestra ningún Elo.
- Se simularon dos principiantes. Uno cuidadoso (toma lo regalado y no cuelga piezas a una jugada) le ganó al nivel 1 en 19 de 20 partidas. Uno que solo ve eso la mitad de las veces quedó casi a mano: 21,5 puntos de 40. Un programa que sigue tres reglas no se equivoca como una persona.

## Revisión de partida

- La app da una causa solo en estos casos: mate en 1 o en 2 que no se dio, mate en 1 permitido, pieza dejada o no salvada donde la capturan, pieza que se podía ganar, y ataque doble permitido o no visto. En los demás dice que no puede comprobar un motivo.
- Se leyeron los 44 momentos de 15 partidas simuladas, 37 con causa y 7 sin ella, y se compararon con la posición: no apareció ninguna explicación falsa. No incluían un ataque doble no visto ni un mate en 1 permitido; esos dos casos solo se probaron con posiciones preparadas.
- Es conservadora: hay errores con una causa clara para una persona que la app deja sin explicar.
- Un error cuenta si baja al menos 10 puntos de cada 100 el resultado esperado, con la curva que publica Lichess. En partidas ya decididas también cuenta el que cuesta dos peones o más, si la causa se puede explicar. Son umbrales elegidos, no medidos.
- El análisis es más corto que el del validador, para que un teléfono lo termine en un tiempo razonable.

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

Nivel 3:

- La elección de las seis aperturas y de su línea principal. Son líneas del catálogo, pero hay otras igual de válidas.
- El objetivo de cada apertura y los planes de los dos bandos. Stockfish confirma que las jugadas no son malas, no que ese sea «el plan».
- Lección 12: «es el avance más importante de esta apertura».

Nivel 4:

- «Alfil bueno» y «alfil malo» se calculan contando peones propios en casillas de su color. Es la definición habitual y una simplificación.
- «La pieza más activa» se calcula por el número de casillas que ataca. También es una simplificación.
- Los criterios de cuándo cambiar piezas y cómo formar un plan.

Nivel 5:

- Lección 4: «este es el final más importante», «con tu rey delante del peón, casi siempre se gana» y «si el peón llega a la séptima fila sin dar jaque, normalmente se gana».

Nivel 6:

- Lección 1: el orden «jaques, capturas y amenazas». Es el consejo habitual, no una regla que garantice encontrar la mejor jugada.
- Lección 3: «búscala cuando ningún jaque ni captura gane».
- Lección 4: comparar «dos o tres» candidatas.
- Lección 5: «entrega material contra el enroque solo si calculaste hasta el mate». Simplifica a propósito: jugadores fuertes sacrifican también por iniciativa.
- Lección 6: «más atacantes que defensores» y «una pieza sola casi nunca da mate».
- Lección 7: preferir la defensa que además captura, da jaque o amenaza.
- Lección 10: «casi siempre eso significa coronar un peón».

La duración de cada lección (5 a 8 minutos) es una estimación. No se midió con una alumna.

## Pendiente de revisión humana

- Lectura completa de las 75 lecciones y de las notas de las 10 partidas por alguien que juegue ajedrez. Lo más urgente son los niveles 3, 4 y 6: ahí hay más criterio que cálculo.
- Prueba con una persona principiante: qué pantallas no se entienden a la primera.
- El salto entre el nivel 1 y el nivel 2, donde aparecen posiciones de partidas reales con muchas piezas.
- La fuerza de los seis niveles contra una persona, sobre todo si el 1 se puede vencer al terminar el nivel 0.
- El tiempo que tardan la máquina y la revisión en el teléfono real.
- Naturalidad de la voz en el teléfono real; depende de las voces instaladas.
