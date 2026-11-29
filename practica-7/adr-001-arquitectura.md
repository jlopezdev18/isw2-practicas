# ADR-001: arquitectura del sistema de venta de boletos de la cooperativa de buses

- **Estado:** aceptado
- **Fecha:** 2026-11-29
- **Autor:** José López
- **Escenario:** hipotético, basado en el proyecto final de Ingeniería de Software I

## Contexto

La cooperativa vende boletos de bus por web y móvil. El sistema creció a **50,000 usuarios registrados**. La mayor parte de la venta ocurre **entre las 4:30 y las 6:00 AM**: los pasajeros compran el boleto del primer viaje del día minutos antes de salir. El resto del día la carga es baja.

El gerente pide migrar a microservicios porque lo leyó en LinkedIn. Antes de decidir, hay que entender cuál es el problema real.

### Cómo se ve la carga

Supuestos de trabajo (escenario hipotético, a confirmar con métricas reales):

| Dato | Estimación |
|---|---|
| Usuarios que compran en el pico | ~10,000 en 90 minutos |
| Consultas por compra (rutas, horarios, asientos) | ~10 |
| Lecturas en el pico | ~100,000 por hora, ráfagas de ~100 por segundo |
| Escrituras (reservas y pagos) en el pico | ~5 a 10 por segundo |
| Proporción lectura : escritura | ~10 : 1 o más |
| Equipo de desarrollo | 3 personas |

Tres conclusiones salen de estos números:

1. **El problema es de lectura repetida.** Miles de personas consultan los mismos horarios y las mismas rutas a la misma hora. Esos datos cambian pocas veces al día.
2. **El pico es predecible.** Ocurre todos los días a la misma hora. No es tráfico viral imposible de anticipar.
3. **El volumen de escrituras es bajo, pero delicado.** Pocas reservas por segundo, pero dos personas pueden pelear por el mismo asiento en el mismo instante.

### Atributos de calidad priorizados

| Prioridad | Atributo | Por qué |
|---|---|---|
| 1 | **Consistencia de la venta** | Vender dos veces el mismo asiento deja a un pasajero en la terminal a las 5 AM. Es el error más caro para la cooperativa: devolución, queja y pérdida de confianza. |
| 2 | **Rendimiento en el pico** | Si la consulta de horarios tarda, el pasajero compra en ventanilla o se va con otra empresa. Meta: p95 menor a 500 ms entre 4:30 y 6:00 AM. |
| 3 | **Disponibilidad** | Una caída a las 5 AM cuesta la venta de casi todo el día. Una caída a las 3 PM casi no se nota. |
| 4 | **Mantenibilidad y costo operativo** | Somos 3 desarrolladores. Cada hora que se va en operar infraestructura es una hora menos de funcionalidad. |
| 5 | Escalabilidad elástica | Importa menos de lo que parece: el pico se conoce de antemano, así que se puede escalar por horario. |

## Opciones evaluadas

### Opción A: monolito modular

Una sola aplicación desplegable, dividida en módulos con límites claros: **Horarios y rutas**, **Venta y asientos**, **Pagos**, **Notificaciones** y **Reportes**. Cada módulo expone una interfaz interna y no toca las tablas de otro. Una sola base de datos PostgreSQL.

**A favor, en este caso:**

- La reserva del asiento ocurre en **una transacción ACID local**. Una restricción única `(viaje_id, asiento)` en la tabla de boletos hace imposible la doble venta, aunque dos compras lleguen en el mismo milisegundo. Cubre el atributo 1 sin código extra.
- Las instancias no guardan estado de sesión, así que se pueden poner varias detrás de un balanceador. Eso cubre el pico y la disponibilidad.
- Un solo pipeline, un solo despliegue, un solo lugar donde buscar un error. Un equipo de 3 lo opera sin problemas.
- Costo bajo: 2 a 4 servidores pequeños, una base de datos y un cache.
- Si un módulo llega a necesitar vida propia, los límites ya existen y se puede extraer después.

**En contra, en este caso:**

- Se escala todo junto. Para tener más capacidad de consulta de horarios también se replica el módulo de pagos, que no lo necesita. Con estos volúmenes el desperdicio es pequeño.
- Un error grave (una fuga de memoria, una consulta lenta) puede afectar a todos los módulos a la vez.
- Los límites entre módulos dependen de la disciplina del equipo. Sin revisiones de código se vuelve un monolito enredado.

### Opción B: microservicios

Un servicio por capacidad (horarios, venta, pagos, notificaciones, usuarios), cada uno con su base de datos, comunicados por HTTP y una cola de mensajes, orquestados en Kubernetes.

**A favor, en este caso:**

- El servicio de horarios se puede escalar sin tocar el de pagos.
- Un fallo en notificaciones no tumba la venta.
- Permite que varios equipos desplieguen sin coordinarse.

**En contra, en este caso:**

- **Rompe el atributo 1.** Reservar un asiento y cobrar pasa a involucrar dos o tres servicios con bases de datos separadas. Ya no hay una transacción: hay que implementar una saga con compensaciones y aceptar consistencia eventual justo en la operación donde un error significa doble venta.
- **Resuelve un problema que no tenemos.** Los microservicios sirven sobre todo para que muchos equipos trabajen sin pisarse (ley de Conway). Somos un equipo de 3. Nuestro problema es lectura repetida, y eso se resuelve con cache, no con más servicios.
- Cada consulta agrega saltos de red entre servicios. En el pico eso suma latencia, que va contra el atributo 2.
- El equipo tendría que operar Kubernetes, descubrimiento de servicios, trazas distribuidas y varias bases de datos. Eso consume el atributo 4.
- Más servidores, más bases de datos y más observabilidad cuestan varias veces lo que cuesta el monolito.

### Opción C: serverless

Funciones (por ejemplo AWS Lambda) detrás de un API Gateway, con una base de datos administrada.

**A favor, en este caso:**

- Escala sola ante ráfagas y se paga solo por uso. De noche, cuando no hay tráfico, el costo es casi cero.
- No hay servidores que parchar.
- Encaja bien para tareas sueltas y asíncronas, como generar el PDF del boleto o enviar el SMS de confirmación.

**En contra, en este caso:**

- **Arranques en frío justo en el peor momento.** Después de una noche sin tráfico, las primeras invocaciones de las 4:30 AM son las más lentas. Evitarlo requiere concurrencia aprovisionada, que se paga aunque no se use y elimina buena parte del ahorro.
- **Agota las conexiones de la base de datos.** Cientos de funciones abriendo conexiones a PostgreSQL al mismo tiempo saturan la base de datos. Hace falta un proxy de conexiones y más configuración.
- La ventaja principal, la elasticidad automática, vale poco cuando el pico es predecible. Con escalado programado se consigue lo mismo.
- Ata la cooperativa a un proveedor. Probar localmente y depurar flujos de varias funciones es más difícil para un equipo pequeño.

### Resumen comparativo

| Atributo | A. Monolito modular | B. Microservicios | C. Serverless |
|---|---|---|---|
| 1. Consistencia de la venta | ✅ Transacción local | ❌ Saga y consistencia eventual | ⚠️ Posible, con cuidado en conexiones |
| 2. Rendimiento en el pico | ✅ Con cache y balanceo | ⚠️ Saltos de red extra | ⚠️ Arranques en frío a las 4:30 AM |
| 3. Disponibilidad | ✅ Varias instancias | ✅ Aislamiento de fallos | ✅ Administrada por el proveedor |
| 4. Mantenibilidad y costo | ✅ Un despliegue, costo bajo | ❌ Operación compleja, costo alto | ⚠️ Costo bajo, depuración difícil |
| 5. Escalabilidad elástica | ⚠️ Escalado programado | ✅ Por servicio | ✅ Automática |

## Decisión

**Elijo un monolito modular con cache, balanceo de carga y una réplica de lectura.**

El sistema no tiene un problema de organización de equipos. Tiene un problema de lectura repetida en un pico predecible, más una operación de escritura que no puede fallar. El monolito modular protege la venta con una transacción local, y las palancas de escala atacan el pico donde realmente duele.

Rechazo microservicios porque sacrifican el atributo más importante, la consistencia de la venta, a cambio de beneficios que sirven a organizaciones con muchos equipos. Rechazo serverless como arquitectura principal porque su ventaja, la elasticidad automática, no compensa los arranques en frío ni el manejo de conexiones cuando el pico se conoce de antemano.

### Palancas de escala elegidas

Solo incluyo las que responden a un problema concreto del contexto:

| Palanca | Problema que resuelve | Detalle |
|---|---|---|
| **Cache (Redis)** | Lectura repetida de horarios, rutas y tarifas | Horarios y tarifas con TTL de 10 minutos, invalidados cuando un administrador los cambia. Ocupación de cada viaje con TTL de 5 segundos: el pasajero ve un número casi exacto, pero la confirmación final siempre se valida contra la base de datos primaria. |
| **Balanceador + 2 a 4 instancias sin estado** | Pico de las 5 AM y disponibilidad | 2 instancias todo el día para que una caída no detenga la venta. Escalado programado a 4 instancias de 4:15 a 6:30 AM. |
| **Réplica de lectura de PostgreSQL** | Consultas pesadas que compiten con la venta | Los reportes del gerente, el historial de "mis boletos" y las consultas que no están en cache van a la réplica. Las reservas y los pagos usan siempre la primaria. |

### Palancas descartadas por ahora

- **Particionar la base de datos (sharding):** ~10 escrituras por segundo caben de sobra en un solo PostgreSQL.
- **Cola de mensajes para la venta:** el pasajero necesita saber en el momento si tiene asiento. Encolar la reserva cambiaría eso por una respuesta del tipo "te avisamos".
- **Servicios separados:** ver la opción B.

Las notificaciones (SMS y correo) se envían con un trabajo en segundo plano dentro del mismo monolito. Así un proveedor de SMS lento no frena la compra.

### Diagrama

```mermaid
flowchart LR
  U["Pasajeros<br/>web y móvil"] --> LB["Balanceador de carga"]

  subgraph APP["Monolito modular · 2 a 4 instancias sin estado"]
    direction TB
    H["Horarios y rutas"]
    V["Venta y asientos"]
    P["Pagos"]
    N["Notificaciones<br/>trabajo en segundo plano"]
    R["Reportes"]
  end

  LB --> APP

  H -- "1. lee primero" --> C[("Cache Redis<br/>horarios, tarifas, ocupación")]
  H -- "2. si no está en cache" --> RR[("PostgreSQL<br/>réplica de lectura")]
  R -- "consultas pesadas" --> RR
  V -- "reserva en transacción<br/>único por viaje y asiento" --> DB[("PostgreSQL<br/>primaria")]
  V -- "invalida ocupación" --> C
  P -- "cobra" --> PG["Pasarela de pagos"]
  N -- "envía boleto" --> SMS["SMS y correo"]
  DB -. "replicación" .-> RR
```

## Consecuencias

### Qué gano

- La doble venta de un asiento queda bloqueada por la base de datos, no por código que alguien puede olvidar.
- El pico de las 5 AM se resuelve sobre todo en el cache. La base de datos atiende una fracción de las consultas.
- El equipo de 3 personas opera un solo sistema con un solo despliegue y un costo mensual bajo.
- Si el sistema crece mucho, los módulos ya tienen límites definidos y se pueden extraer.

### Qué acepto perder

- **Escalado independiente por módulo.** Para tener más capacidad de horarios también replico pagos y reportes. Con estos volúmenes el costo extra es menor que operar servicios separados.
- **Aislamiento de fallos.** Un error grave en un módulo puede afectar a toda la aplicación. Lo mitigo con varias instancias, límites de tiempo en las llamadas externas y monitoreo.
- **Datos exactos en pantalla.** La ocupación que ve el pasajero puede tener hasta 5 segundos de retraso. Puede ver un asiento libre que acaba de venderse; en ese caso la confirmación falla con un mensaje claro y le ofrece otro asiento.
- **Consultas al día en la réplica.** La réplica puede ir unos segundos detrás de la primaria. El historial de un boleto recién comprado puede tardar en aparecer.
- **Elasticidad automática ante picos inesperados.** El escalado es programado. Si aparece un pico fuera de horario (un feriado, una huelga del transporte), hay que escalar a mano o agregar una regla por uso de CPU.
- **Disciplina de módulos.** Hay que revisar en cada PR que un módulo no lea las tablas de otro. Si eso se pierde, extraer servicios después será muy caro.

### Cuándo revisar esta decisión

Esta decisión se vuelve a discutir si ocurre alguna de estas condiciones, no por moda:

- El equipo crece a más de 2 equipos que necesitan desplegar por separado.
- Un módulo necesita escalar 10 veces más que el resto de forma sostenida.
- El cache deja de absorber el pico y la base de datos primaria pasa del 70 % de CPU en horario de venta.
- Un módulo (por ejemplo Pagos) pasa a tener requisitos de seguridad o cumplimiento que obligan a aislarlo.
