const { calcularMoraConAbonos } = require('./fiados');

let aprobados = 0;
let fallidos = 0;

function assertEqual(actual, esperado) {
  if (!Object.is(actual, esperado)) {
    throw new Error(`Esperado: ${esperado}; recibido: ${actual}`);
  }
}

function test(nombre, fn) {
  try {
    fn();
    aprobados++;
    console.log(`✓ ${nombre}`);
  } catch (error) {
    fallidos++;
    console.error(`✗ ${nombre}: ${error.message}`);
    process.exitCode = 1;
  }
}

function lanzaError(fn) {
  try {
    fn();
    return false;
  } catch (error) {
    return error instanceof Error;
  }
}


test('un abono parcial reduce el saldo antes de calcular la mora', () => {
  // Arrange
  const monto = 1000;
  const abonos = [400];
  const diasVencidos = 5;

  // Act
  const resultado = calcularMoraConAbonos(monto, abonos, diasVencidos);

  // Assert: 5% de 600, no de 1000
  assertEqual(resultado, 30);
});

test('varios abonos se acumulan antes de calcular la mora', () => {
  // Arrange
  const monto = 1000;
  const abonos = [200, 300];
  const diasVencidos = 3;

  // Act
  const resultado = calcularMoraConAbonos(monto, abonos, diasVencidos);

  // Assert: 5% de 500
  assertEqual(resultado, 25);
});

test('no cobra mora si los abonos cubren todo el saldo', () => {
  // Arrange
  const monto = 500;
  const abonos = [250, 250];
  const diasVencidos = 10;

  // Act
  const resultado = calcularMoraConAbonos(monto, abonos, diasVencidos);

  // Assert
  assertEqual(resultado, 0);
});

test('rechaza un abono negativo', () => {
  // Arrange
  const monto = 1000;
  const abonos = [300, -100];
  const diasVencidos = 2;

  // Act
  const resultado = lanzaError(() => calcularMoraConAbonos(monto, abonos, diasVencidos));

  // Assert
  assertEqual(resultado, true);
});

test('rechaza abonos que superan el monto del fiado', () => {
  // Arrange
  const monto = 500;
  const abonos = [300, 300];
  const diasVencidos = 2;

  // Act
  const resultado = lanzaError(() => calcularMoraConAbonos(monto, abonos, diasVencidos));

  // Assert
  assertEqual(resultado, true);
});

process.on('exit', () => {
  console.log(`\nResultado: ${aprobados} aprobados, ${fallidos} fallidos`);
});
