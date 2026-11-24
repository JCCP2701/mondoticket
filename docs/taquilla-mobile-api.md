# API móvil de venta en taquilla (`/api/mobile/*`)

Contrato para la app Android de taquilla: el staff de mostrador que vende boletos en persona.

- **URL base**: `https://mondoticket.com`. Son las mismas funciones serverless de Vercel que la API del validador (`https://mondoticket.com/api/mobile/...`).
- **El login es exactamente el mismo endpoint que el del validador.** Si ya integraste `docs/mobile-api.md`, la autenticación no cambia. Este documento cubre solo lo propio de taquilla: los endpoints de venta, el QR y Google Wallet.
- Todas las respuestas son JSON. Los cuerpos de request son JSON (`Content-Type: application/json`).
- Los errores tienen la forma `{ "error": "mensaje legible" }` y, cuando aplica, `errorCode` (por ejemplo `{ "errorCode": "SOLD_OUT", "error": "..." }`). Usa `errorCode` para decidir qué hacer en la app.

## 0. Cambios recientes (octubre 2026): léelo primero

1. **El dominio cambió a `https://mondoticket.com`.** `ticketblessing.vercel.app` ya no responde (404). Hay que cambiar la URL base en la app.
2. **`idempotencyKey` tiene que ser un UUID** (`UUID.randomUUID().toString()`). Antes, un valor que no fuera UUID provocaba un 500; ahora `sell` responde **400**.
3. **Nuevo (opcional): Google Wallet desde el mostrador.** Con el mismo token de taquilla se puede generar el pase de Google Wallet de un boleto recién vendido y mostrarlo como QR para que el cliente lo guarde en su teléfono (sección 5).
4. **El QR del boleto es fijo, no rotativo.** Es el mismo código en la app, la web, Google Wallet y el impreso (sección 4).
5. **Preventa.** Algunos eventos ahora tienen ventana de preventa. **En taquilla no cambia nada**: el mostrador puede vender aunque la venta en línea todavía no haya abierto (no hay `NOT_ON_SALE` para taquilla), y la clasificación como preventa la hace el servidor sola.
6. **La taquilla no usa OrkestaPay.** La pasarela en línea es solo para la app del comprador y la web. En taquilla el cobro sigue siendo fuera del sistema: efectivo o una terminal de tarjeta física aparte (sección 3, `paymentMethod`).

## 1. Autenticación: igual que el validador

Usa el mismo flujo de `docs/mobile-api.md` sección 1: `POST /api/mobile/auth/login` → (si hace falta TOTP) `POST /api/mobile/auth/verify-mfa` → `POST /api/mobile/auth/refresh`. El rol `taquilla` ya está soportado ahí; no hay un login separado para la app de venta.

- Los endpoints de venta exigen rol `taquilla` u `organization`, no `validador`. Una cuenta validador puede iniciar sesión, pero recibe `403 NOT_SALES_STAFF` en cualquier endpoint de este documento.
- **Regla para cualquier endpoint**: si responde `401` (`AUTH_REQUIRED`, `Invalid session` o `Missing Authorization header`), llama a `refresh` **una vez** y reintenta el mismo request con el token nuevo. Si `refresh` también falla, regresa al login.

## 2. Flujo completo de una venta

```
1. GET  /api/mobile/events                              → elegir evento (sección 2 de mobile-api.md)
2. GET  /api/mobile/events/:eventId/ticket-types         → elegir tipo de boleto y cantidad
3. (solo si hasSeatMap=true para ese tipo)
   GET  /api/mobile/events/:eventId/seats?ticketTypeId=  → mostrar el mapa
   POST /api/mobile/events/:eventId/hold-seats           → reservar los asientos elegidos (5 min)
4. Cobrar al cliente fuera del sistema (efectivo o terminal de tarjeta)
5. POST /api/mobile/events/:eventId/sell                 → registrar la venta y recibir los QR
6. Mostrar o imprimir los QR (sección 4)
7. (opcional) GET /api/wallet/google/:ticketId           → QR para guardar el boleto en Google Wallet (sección 5)
```

Que un tipo de boleto use mapa de asientos o no se decide por tipo, no por evento. Un mismo evento puede mezclar los dos casos (ver `hasSeatMap`).

**Monto a cobrar**: el precio de lista, Σ `price × quantity` de los tipos elegidos. Es el mismo cálculo que muestra el mostrador web. `sell` no devuelve un total; la app lo calcula con los precios de `ticket-types`.

### `GET /api/mobile/events/:eventId/ticket-types`

Header: `Authorization: Bearer <accessToken>`.

**Response 200**
```json
{
  "ticketTypes": [
    { "id": "tt-uuid", "name": "General", "price": 350.00, "capacity": 200, "sold": 87,
      "available": 113, "hasSeatMap": false },
    { "id": "tt-uuid-2", "name": "VIP", "price": 800.00, "capacity": 40, "sold": 12,
      "available": 28, "hasSeatMap": true }
  ]
}
```
- `price: 0` es un tipo de cortesía; no tiene ninguna otra marca especial. A diferencia de la app del comprador, **la taquilla sí puede emitir cortesías**, sujetas al límite del contrato (`COURTESY_LIMIT`).
- `available` puede llegar a 0 (agotado). No hace falta revalidar antes de vender: `sell` lo rechaza igual con `SOLD_OUT`.

**Errores**: `401 AUTH_REQUIRED` · `403 NOT_SALES_STAFF` (la cuenta no es `taquilla`/`organization`) · `500`.

### `GET /api/mobile/events/:eventId/seats?ticketTypeId=<uuid>`

Header: `Authorization: Bearer <accessToken>`. Solo tiene sentido para un tipo con `hasSeatMap: true`.

**Response 200**
```json
{
  "seats": [
    { "id": "seat-uuid", "rowLabel": "A", "seatNumber": "12", "rowIndex": 0, "colIndex": 11,
      "section": "Piso", "status": "available", "heldByMe": false },
    { "id": "seat-uuid-2", "rowLabel": "A", "seatNumber": "13", "rowIndex": 0, "colIndex": 12,
      "section": "Piso", "status": "held", "heldByMe": true }
  ]
}
```
- `status` ∈ `available | held | reserved | sold`.
- `held` o `reserved` sin `heldByMe: true` significa que otro mostrador, o un comprador en línea a mitad del pago, lo tiene tomado en este momento. No se puede vender.
- **No hay push ni tiempo real en esta API.** Después de cada `hold-seats` fallido (`SEATS_UNAVAILABLE`), vuelve a pedir este endpoint para ver qué sigue disponible; no asumas que el mapa sigue vigente.

**Errores**: `400` falta `ticketTypeId` · `401 AUTH_REQUIRED` · `403 NOT_SALES_STAFF` · `500`.

### `POST /api/mobile/events/:eventId/hold-seats`

Header: `Authorization: Bearer <accessToken>`.

**Request**: `{ "seatIds": ["seat-uuid", "seat-uuid-2"] }`

**Response 200**: `{ "seats": [{ "seatId": "seat-uuid", "holdExpiresAt": "2026-09-04T20:35:00Z" }] }`

La reserva dura **exactamente 5 minutos** y el servidor no la extiende solo. Si la venta va a tardar más, **vuelve a llamar este endpoint con los mismos `seatIds`** antes de que expire (el mapa web hace este heartbeat cada 90 s). Si no, otro mostrador puede tomar el asiento y `sell` fallará con `HOLD_EXPIRED`.

**Errores**:
- `400`: `seatIds` vacío o inválido.
- `401 AUTH_REQUIRED`.
- `401 MFA_REQUIRED`: no debería pasar si el login se completó.
- `403 NOT_SALES_STAFF`.
- `403 DEVICE_REVOKED`.
- `409 { errorCode: "SEATS_UNAVAILABLE" }`: uno o más asientos ya no están libres. Vuelve a pedir `GET .../seats` y ofrece otros.
- `500`.

### `POST /api/mobile/events/:eventId/release-seats`

Header: `Authorization: Bearer <accessToken>`. Llámalo cuando el cliente cambie de opinión o reduzca la cantidad, para no bloquear el asiento los 5 minutos completos.

**Request**: `{ "seatIds": ["seat-uuid"] }`. **Response 200**: `{ "ok": true }`.

**Errores**: `400` `seatIds` vacío o inválido · `401 AUTH_REQUIRED` · `401 MFA_REQUIRED` · `403 NOT_SALES_STAFF` · `403 DEVICE_REVOKED` · `500`.

## 3. Confirmar la venta

### `POST /api/mobile/events/:eventId/sell`

Header: `Authorization: Bearer <accessToken>`. Llámalo **después** de haber cobrado: la venta queda registrada como pagada al momento.

**Request**
```json
{
  "items": [{ "ticketTypeId": "tt-uuid", "quantity": 2 }],
  "seatIds": ["seat-uuid", "seat-uuid-2"],
  "customerName": "Juan Pérez",
  "customerEmail": "juan@correo.com",
  "paymentMethod": "cash",
  "idempotencyKey": "6f1c2d0e-8a4b-4f7e-9c1a-2b3c4d5e6f70"
}
```
- **`items` y/o `seatIds`**: al menos uno de los dos. `items` es para tipos sin mapa de asientos (`hasSeatMap: false`) y `seatIds` para los que sí tienen mapa. Los asientos deben haberse reservado antes con `hold-seats`, con la misma sesión. Un carrito puede mezclar ambos.
- **`customerName` / `customerEmail`**: opcionales. Si se omiten, la venta queda como "Venta en taquilla" / `sin-correo@taquilla.local`, igual que en el mostrador web. **Se recomienda pedir al menos el nombre**: es el que aparece en el pase de Google Wallet. No hay campo de teléfono.
- **`paymentMethod`**: `"cash"` o `"card"`. **Es solo informativo**: no hay integración con terminales de pago ni con OrkestaPay en taquilla. El cobro real ocurre fuera del sistema y este campo queda como referencia de auditoría.
- **`idempotencyKey`**: **obligatorio y con formato UUID.** Genera uno por intento de venta, no por click. Si reintentas por un timeout de red, reutiliza el mismo: una segunda llamada con la misma clave devuelve la venta ya creada y nunca duplica boletos. Para la siguiente venta genera uno **nuevo**.

**Response 200**
```json
{
  "orderId": "order-uuid",
  "tickets": [
    { "ticketId": "...", "qrCode": "a1b2c3...", "ticketTypeName": "VIP", "seatLabel": "A-13" },
    { "ticketId": "...", "qrCode": "d4e5f6...", "ticketTypeName": "General", "seatLabel": null }
  ]
}
```
**Esta respuesta es la única forma de obtener los QR**: no hay una consulta de "dame los boletos de esta orden". Guarda `ticketId` y `qrCode` localmente de inmediato, antes de mostrarlos. Así, si la app se cierra o falla la impresora, se pueden volver a mostrar.

**Errores**. Ninguno significa "el boleto es inválido"; todos son fallas que impiden completar la venta:

| status | errorCode | cuándo |
|---|---|---|
| 400 | — | falta `items`/`seatIds`, `paymentMethod` inválido, o `idempotencyKey` falta o no es UUID |
| 400 | `INVALID_ARGS` / `NO_SEATS` | carrito mal formado (`quantity` que no es un entero positivo, carrito vacío) |
| 401 | `AUTH_REQUIRED` | token inválido o expirado: `refresh` y reintenta con el **mismo** `idempotencyKey` |
| 401 | `MFA_REQUIRED` | la sesión no llegó a `aal2` (no debería pasar si el login se completó) |
| 403 | `NOT_SALES_STAFF` | la cuenta no es `taquilla`/`organization` |
| 403 | `AUTH_MISMATCH` | el operador no pertenece a la organización dueña del evento |
| 403 | `DEVICE_REVOKED` | esta sesión fue revocada (ver `docs/mobile-api.md` sección 4) |
| 404 | — | el evento no existe |
| 409 | `SOLD_OUT` | el tipo de boleto ya no tiene inventario |
| 409 | `HOLD_EXPIRED` | uno o más `seatIds` ya no están reservados por esta sesión (pasaron los 5 min, o nunca se llamó `hold-seats`): vuelve a hacer el hold |
| 409 | `COURTESY_LIMIT` | el tipo es cortesía ($0) y el evento ya llegó a su límite de cortesías del contrato. Muestra el mensaje tal cual; no hay forma de saber de antemano cuántas quedan |
| 409 | `EVENT_CANCELLED` | el evento fue cancelado |
| 500 | `INTERNAL` | error inesperado. Incluye el caso raro de que la venta se haya creado pero falle la lectura de los boletos: **reintenta con el mismo `idempotencyKey`**, que devuelve la misma venta en vez de crear otra |

**Si `sell` falla después de haber cobrado** (timeout, sin red, 500): reintenta con el **mismo** `idempotencyKey` hasta obtener respuesta. Así se recuperan los boletos de esa venta sin duplicarla. Solo genera una clave nueva si el error confirma que no se vendió (por ejemplo `SOLD_OUT`), y en ese caso devuelve el dinero al cliente.

## 4. Mostrar o imprimir el QR

- `qrCode` es el **texto exacto** que se codifica en el QR. La app genera la imagen localmente (por ejemplo con ZXing) con **nivel de corrección de error H**, igual que la web. No hay endpoint de imagen.
- **El QR es fijo, no rotativo.** Es el mismo código en pantalla, impreso, en la web y en Google Wallet. La protección contra copias es que el primer escaneo en puerta lo "quema" (`valid` → `used`, con `check_in_ticket`), así que cualquier copia posterior deja de servir. Avísale al cliente que no comparta el QR.
- **Impreso**: al menos 3 × 3 cm, con margen blanco alrededor. Incluye en el impreso el nombre del evento, el tipo de boleto, el asiento (`seatLabel`, si hay) y los primeros 8 caracteres de `ticketId` en mayúsculas, que es el "número de boleto" que muestra Google Wallet y sirve para soporte.
- **En pantalla** (si el cliente le toma foto): al menos ~220 dp, fondo blanco y brillo alto.

## 5. Google Wallet (opcional)

Sirve para que el cliente se lleve el boleto en su teléfono Android sin papel.

### `GET /api/wallet/google/:ticketId`

Header: `Authorization: Bearer <accessToken>` (el mismo token de taquilla). El operador puede generar el pase de cualquier boleto de un evento de su organización.

**Response 200**: `{ "saveUrl": "https://pay.google.com/gp/v/save/..." }`

**Cómo usarlo en el mostrador**:
1. Después de `sell`, llama este endpoint por cada `ticketId`.
2. Muestra `saveUrl` **como QR en la pantalla de la app**. Ese QR es distinto al QR de acceso del boleto, así que etiquétalo claramente, por ejemplo "Escanea para guardar en Google Wallet".
3. El cliente lo escanea con la cámara de su Android, se abre Google Wallet y guarda el pase. El código de barras del pase es el mismo `qrCode` de acceso.

Notas:
- `saveUrl` es un link largo, de cientos de caracteres. Para su QR usa corrección **L o M**, no H, y muéstralo grande (al menos ~280 dp) para que la cámara lo lea fácil.
- El link sirve para guardar el pase en **cualquier** cuenta de Google que lo abra. Solo muéstralo al cliente que compró.
- Google Wallet es solo para Android. Para iPhone no hay Apple Wallet todavía; entrega el QR en pantalla o impreso.
- El nombre del pase es el `customerName` de la venta. Si no se capturó, dirá "Venta en taquilla".
- Cada llamada actualiza el pase con el estado actual del boleto (válido, usado o cancelado).
- Mientras la cuenta emisora de Google Wallet de MondoTicket esté en revisión o en modo demo, Google solo deja guardar pases a las cuentas de prueba registradas en la Google Pay & Wallet Console. Si un cliente ve un error de Google al guardar, es por eso y no por la app.

**Errores**: `400` falta `ticketId` · `401` sesión inválida (`refresh` y reintenta) · `403` el boleto no es de un evento de tu organización · `404` el boleto no existe · `502` Google no respondió ("Reintentar") · `500` configuración del servidor.

## 6. Requisitos del cliente Android

- **URL base configurable** (`https://mondoticket.com`).
- **Tokens** en almacenamiento cifrado (`EncryptedSharedPreferences`). Ante un `401`, `refresh` una vez y reintenta.
- **`idempotencyKey` en formato UUID**, uno por venta. Se reutiliza en los reintentos de la misma venta y se regenera al empezar un carrito nuevo, al cambiar de evento o después de una venta exitosa (mismo criterio que la web).
- **Guardar `ticketId` y `qrCode` localmente justo después de `sell`.** Es la única vez que la API los entrega.
- **Heartbeat de `hold-seats`** cada ~90 s mientras haya asientos reservados y la venta no se haya confirmado.
- **Sin tiempo real**: después de un `SEATS_UNAVAILABLE`, refresca `GET .../seats` antes de dejar que el operador reintente.
- **QR de acceso** con nivel H; **QR de Google Wallet** (si se usa) con nivel L o M, y etiquetados para no confundirlos.

## 7. Checklist de QA

1. Venta sin asientos (`items`), en efectivo → QR mostrado e impreso → escaneo en puerta con la app validador → `ok`; un segundo escaneo → `already_used`.
2. Venta con asientos: `hold-seats` → `sell` → `seatLabel` correcto en el boleto.
3. Asientos: `hold-seats` → esperar más de 5 min sin heartbeat → `sell` responde `409 HOLD_EXPIRED`.
4. Dos mostradores intentan el mismo asiento → el segundo recibe `409 SEATS_UNAVAILABLE`.
5. Cortesía hasta el límite del contrato → `409 COURTESY_LIMIT`.
6. Sin red justo al confirmar → reintento con el mismo `idempotencyKey` → misma `orderId`, sin boletos duplicados.
7. `idempotencyKey` que no es UUID → `400`.
8. Cuenta validador intentando vender → `403 NOT_SALES_STAFF`.
9. Google Wallet: `sell` → QR de `saveUrl` → el cliente lo guarda en su Android → el pase muestra el mismo QR de acceso.

## 8. Fuera de alcance de esta versión

- **Consultar boletos de una venta ya hecha** (reimprimir o reenviar): no hay endpoint. Los QR solo llegan en la respuesta de `sell`; por eso hay que guardarlos localmente (sección 6). Reintentar `sell` con el mismo `idempotencyKey` devuelve la misma venta, pero solo mientras la app conserve esa clave.
- **Correo de confirmación al comprador**: el sistema no envía correos en ningún flujo de venta (ni web ni esta API).
- **Cobro con tarjeta integrado**: `paymentMethod` es una etiqueta. No hay integración con terminales físicas ni con OrkestaPay en taquilla.
- **Apple Wallet**: todavía no hay endpoint.
- **Rol `promotor`**: la base de datos permite que un `promotor` venda a nombre de otro, pero esta API limita la venta a `organization` y `taquilla`. Se puede ampliar si hace falta una app para promotores.
