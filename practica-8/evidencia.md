# Práctica 8 · Pipeline verde + URL viva

## Run verde en Actions

![Run verde del workflow CI](run-verde.png)

- CI #1: push del commit `d23ec32` a `feature/practica-8` (verde, 12 s).
- CI #2: [pull request #4](https://github.com/jlopezdev18/isw2-practicas/pull/4) hacia `main` (verde, 15 s).
- Historial de runs: https://github.com/jlopezdev18/isw2-practicas/actions

## URL viva

https://jlopezdev18.github.io/isw2-practicas/

## Qué corre el pipeline y qué agregaría

1. El workflow `.github/workflows/ci.yml` corre en cada push y en cada PR hacia `main`, sobre `ubuntu-latest` con Node 20.
2. Ejecuta los tests de la práctica 4 (`fiados.test.js`, 11 casos) y de la práctica 5 (`enfermo.test.js` con 24 casos y `sano.test.js` con 7).
3. También vuelve a correr los tests de caracterización de `enfermo` contra `sano.js`, así el refactor no puede romper el comportamiento original sin que el check se ponga rojo.
4. Como los runners terminan con código de salida distinto de cero si falla un caso, cualquier test roto bloquea el merge gracias a la branch protection en `main`.
5. Después agregaría un paso de lint (ESLint) antes de los tests y, cuando haya una interfaz web, pruebas E2E con Playwright contra la URL publicada.
