# JaqueScout

Analiza el historial público de cualquier rival en Chess.com o Lichess y prepara la partida: aperturas, puntos débiles, finales, gestión del reloj, tilt, quiz táctico y un «gemelo» que juega su repertorio.

## Uso

Necesita Node 22.18 o superior. No hacen falta claves de API.

```bash
npm install
npm run dev        # desarrollo en http://localhost:3000
```

| Comando | Qué hace |
| --- | --- |
| `npm run build && npm start` | Compila y sirve la versión de producción |
| `npm run build:gh-pages` | Versión estática, sin servidor |
| `npm test` | Pruebas |
| `npm run typecheck` | Comprobación de tipos |

El puerto se cambia con la variable `PORT`.

## Compartir un análisis

La URL guarda la búsqueda, así que basta con copiarla:

```
/?jugador=EricRosen&plataforma=lichess&ritmo=blitz&limite=300
```

`ritmo` admite `bullet`, `blitz`, `rapid`, `classical` y `no_bullet`. Sin `limite` se descargan todas las partidas.

## Estructura

- `server.ts`: servidor Express; retransmite las partidas por SSE y sirve la web.
- `src/shared/scoutCore.ts`: descarga y normalización de partidas. Lo comparten el servidor y el navegador.
- `src/utils/`: cálculos (aperturas, finales, reloj, quiz, motor del gemelo).
- `src/components/`: vistas; cada pestaña se carga al abrirla.
- `tests/`: pruebas con Vitest.

En GitHub Pages no hay servidor y el navegador consulta las APIs directamente. El flujo de `.github/workflows` comprueba tipos y pruebas antes de publicar.

## Límites conocidos

- El motor del gemelo es sencillo (2 a 4 jugadas de profundidad): sirve para practicar el repertorio, no como análisis.
- Los Elo de Chess.com y Lichess no son equivalentes. Si tú y tu rival usáis plataformas distintas, la predicción de «Tú vs. Rival» es solo orientativa.
