const { calcularMora } = require('../practica-4/fiados');

function calcularSaldo(monto, abonos) {
  if (monto < 0) {
    throw new Error('El monto no puede ser negativo');
  }

  if (!Array.isArray(abonos)) {
    throw new TypeError('Los abonos deben enviarse como una lista');
  }

  let totalAbonado = 0;
  for (const abono of abonos) {
    if (typeof abono !== 'number' || !Number.isFinite(abono) || abono <= 0) {
      throw new RangeError('Cada abono debe ser un número mayor que cero');
    }
    totalAbonado += abono;
  }

  if (totalAbonado > monto) {
    throw new RangeError('Los abonos no pueden superar el monto del fiado');
  }

  return monto - totalAbonado;
}

function calcularMoraConAbonos(monto, abonos, diasVencidos) {
  const saldo = calcularSaldo(monto, abonos);
  return calcularMora(saldo, diasVencidos);
}

module.exports = { calcularMora, calcularSaldo, calcularMoraConAbonos };
