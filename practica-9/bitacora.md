# Práctica 9 · Feature con asistente de IA (bitácora)

**Feature:** abonos parciales que reducen el saldo antes de calcular la mora, sobre la calculadora de fiados de la [P4](../practica-4/fiados.js).
**Asistente usado:** Claude Code (extensión de VS Code).
**Archivos:** [`fiados.test.js`](fiados.test.js) (contrato), [`fiados.js`](fiados.js) (implementación), paso nuevo en [`ci.yml`](../.github/workflows/ci.yml).

## 1. Contrato primero (M4)

Antes de implementar quedaron fijados 5 tests en `fiados.test.js`. Definen qué tiene que hacer `calcularMoraConAbonos(monto, abonos, diasVencidos)`:

| # | Caso | Entrada | Esperado |
|---|------|---------|----------|
| 1 | Un abono parcial reduce el saldo | `1000, [400], 5` | `30` (5% de 600, no de 1000) |
| 2 | Varios abonos se acumulan | `1000, [200, 300], 3` | `25` |
| 3 | Abonos que cubren todo el saldo | `500, [250, 250], 10` | `0` |
| 4 | Abono negativo | `1000, [300, -100], 2` | lanza error |
| 5 | Abonos mayores que el monto | `500, [300, 300], 2` | lanza error |

La regla de negocio que fijan: la mora (5% de la P4) se cobra sobre el **saldo pendiente**, nunca sobre el monto original, y un abono inválido no puede llegar al cálculo.

## 2. Prompts clave

**Prompt 1 (implementación):**
> Desarrollá la feature "abonos parciales que reducen el saldo antes de calcular mora" para la calculadora de fiados de la P4, en la rama `feature/practica-9`. Los tests en `practica-9/fiados.test.js` son el contrato y tienen que pasar. Yo corro los tests.

**Prompt 2 (forzar una alternativa):**
> Dame otra forma de implementarlo y compará las dos.

## 3. Qué propuso la IA

### Propuesta A: función nueva que compone sobre la P4 (la que quedó)

```js
const { calcularMora } = require('../practica-4/fiados');

function calcularSaldo(monto, abonos) {
  if (monto < 0) throw new Error('El monto no puede ser negativo');
  if (!Array.isArray(abonos)) throw new TypeError('Los abonos deben enviarse como una lista');

  let totalAbonado = 0;
  for (const abono of abonos) {
    if (typeof abono !== 'number' || !Number.isFinite(abono) || abono <= 0) {
      throw new RangeError('Cada abono debe ser un número mayor que cero');
    }
    totalAbonado += abono;
  }
  if (totalAbonado > monto) throw new RangeError('Los abonos no pueden superar el monto del fiado');
  return monto - totalAbonado;
}

function calcularMoraConAbonos(monto, abonos, diasVencidos) {
  return calcularMora(calcularSaldo(monto, abonos), diasVencidos);
}
```

`practica-4/fiados.js` no se toca: la P9 lo importa.

### Propuesta B: parámetro opcional dentro de `calcularMora` (alternativa)

```js
function calcularMora(monto, diasVencidos, abonos = []) {
  if (monto < 0) throw new Error('El monto no puede ser negativo');
  if (typeof diasVencidos !== 'number' || !Number.isFinite(diasVencidos)) {
    throw new TypeError('Los días vencidos deben ser un número válido');
  }
  const totalAbonado = abonos.reduce((suma, abono) => suma + abono, 0);
  const saldo = monto - totalAbonado;
  return diasVencidos > 0 ? saldo * 0.05 : 0;
}
```

Edita la función de la P4 directamente. Como `abonos` vale `[]` por defecto, los 11 tests de la P4 siguen pasando.

## 4. Crítica del diff

**Observación 1: aceptada la propuesta A (principios 9 y 6).**
A agrega comportamiento sin modificar `calcularMora`. Es lo que pide el principio 9, «Diseñá para el cambio»: extender (OCP) en vez de editar código que ya funciona. Además, los 11 tests de la P4 quedan intactos y siguen corriendo en el pipeline de la P8 como red de seguridad (principio 6). B también los pasa, pero solo porque el parámetro tiene valor por defecto. Cualquier cambio futuro a los abonos volvería a tocar la función que protegen.

**Observación 2: rechazada la propuesta B (principio 2).**
En B, `calcularMora` valida el monto, valida los días, suma los abonos, calcula el saldo y aplica la tasa. Son varias razones para cambiar en una sola función, lo contrario de «Una función, una responsabilidad». Además, B no valida los abonos: con `[300, -100]` el saldo *sube* a 800 y cobra 40 de mora sin error (falla el test 4). Con `[300, 300]` sobre 500, el saldo queda en −100 y devuelve **−5 de mora**: le debemos plata al cliente (falla el test 5). En A, `calcularSaldo` tiene una sola responsabilidad (convertir monto y abonos en saldo válido) y `calcularMora` sigue con la suya.

**Observación 3: aceptada con reserva la validación duplicada del monto en A (principios 2 y 9).**
`calcularSaldo` vuelve a revisar `monto < 0`, algo que `calcularMora` ya hace. Se aceptó porque sin ese chequeo un fiado con monto negativo y sin abonos (`-100, []`) caía primero en `totalAbonado > monto` (`0 > -100`). El error decía «Los abonos no pueden superar el monto», un mensaje que apunta al dato equivocado. Duplicar una línea es menos costoso que un mensaje de error engañoso. Eso sí, si cambia la regla del monto hay que cambiarla en dos lugares (principio 9).

**Observación 4: hallazgo pendiente de corregir, aritmética en coma flotante (principio 9).**
A suma los abonos como `number`. Con centavos eso falla: `0.1 + 0.2` da `0.30000000000000004`, así que un fiado de `0.30` pagado con `[0.10, 0.20]` se rechaza como «abonos superan el monto». Un pago que deja el saldo «casi» en cero puede cobrar una mora microscópica en vez de `0`. Los 5 tests del contrato usan montos enteros y no lo detectan. La corrección es la misma que en la P5: trabajar en centavos enteros (`Math.round(x * 100)`) y agregar un test con centavos.

## 5. Resultado

- Tests del contrato: `node practica-9/fiados.test.js`, 5 casos.
- Tests de la P4 sin cambios: `node practica-4/fiados.test.js`, 11 casos.
- CI: nuevo paso «Tests práctica 9 (abonos parciales)» en `.github/workflows/ci.yml`.
