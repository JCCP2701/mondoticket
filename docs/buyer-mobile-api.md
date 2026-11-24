# API móvil del comprador (`/api/mobile/buyer/*`)

Contrato para la app Android del comprador final: navegar eventos, comprar boletos pagando con tarjeta, SPEI o efectivo vía **OrkestaPay**, ver los boletos con su QR y agregarlos a Google Wallet.

- **URL base**: `https://mondoticket.com`. Son funciones serverless de Vercel en el mismo dominio que el sitio web.
- No confundir con `docs/mobile-api.md` (validador) ni con `docs/taquilla-mobile-api.md` (venta en mostrador). Esta API es **separada**, con su propio login, y está pensada para el público en general, no para staff.
- Todas las respuestas son JSON. Los cuerpos de request son JSON (`Content-Type: application/json`).
- Las respuestas de error tienen la forma `{ "error": "mensaje legible" }`. Algunas agregan `errorCode` (por ejemplo `{ "errorCode": "SOLD_OUT", "error": "..." }`). Usa `errorCode` para decidir qué hacer en la app y `error` solo para logs y soporte.

## 0. Cambios recientes (octubre 2026): léelo primero

1. **El dominio cambió a `https://mondoticket.com`.** `ticketblessing.vercel.app` ya no responde (404). Cualquier URL base vieja en la app hay que cambiarla.
2. **Corregido el "error de servidor" (502) al pagar.** Si la app llamaba a `POST /api/mobile/buyer/checkout` sin `customerName`/`customerEmail`, la orden se creaba sin correo del comprador. Después, `POST /api/payments/orkesta/create-checkout` respondía **502**, porque OrkestaPay exige el correo del cliente. Ahora el backend toma nombre y correo **del perfil del usuario con sesión** cuando la app no los manda. Aun así se recomienda mandarlos (sección 5.1).
3. **`idempotencyKey` tiene que ser un UUID** (por ejemplo `UUID.randomUUID().toString()`). Antes, un valor que no fuera UUID provocaba un 500; ahora responde **400**.
4. **Redirects de OrkestaPay.** Al terminar el pago, OrkestaPay redirige a URLs de `mondoticket.com` y **les agrega el parámetro `order_id=ord_…`**. Además, **también usa el redirect de "cancelado" cuando el pago es rechazado** (tarjeta declinada, 3DS fallido). Ver sección 5.3. No compares URLs exactas.
5. **Una orden solo pasa a `paid` cuando OrkestaPay confirma el cobro** (pago `COMPLETED`). Un pago en 3DS pendiente o rechazado ya no genera boletos.
6. **La sesión de pago de OrkestaPay dura 5 minutos.** Si expira o se cancela, la compra se reinicia desde el paso 1 con un `idempotencyKey` nuevo (sección 5.5).

## 1. Diferencia clave con las otras dos APIs

El comprador **nunca pasa por TOTP**, a diferencia de validador y taquilla. Puede entrar con contraseña o sin ella (código por correo), y puede registrarse por su cuenta. El login de esta API vive en `/api/mobile/buyer/auth/*`, separado de `/api/mobile/auth/*`, que es solo para staff y siempre exige TOTP.

**Regla de negocio**: los boletos de cortesía (`price: 0`) **no aparecen ni se pueden comprar** desde esta API, porque los asigna la organización a mano desde el panel web. Si se intenta comprar uno mandando su `ticketTypeId` directo, la API responde `403 COURTESY_NOT_PURCHASABLE`.

## 2. Autenticación (`/api/mobile/buyer/auth/*`)

### `POST /api/mobile/buyer/auth/register`
**Request**: `{ "name": "Juan Pérez", "email": "juan@correo.com", "password": "..." }`

**Response 200**: `{ "session": { "accessToken": "...", "refreshToken": "...", "expiresAt": ... }, "user": { "id": "...", "name": "...", "email": "...", "role": "user" } }`

**Errores**:
- `400`: faltan campos.
- `409 { errorCode: "ALREADY_REGISTERED" }`: ya hay una cuenta con ese correo. Manda al usuario a `/login`; no reintentes el registro.
- `500`.

### `POST /api/mobile/buyer/auth/login`
**Request**: `{ "email": "...", "password": "..." }`. **Response 200**: misma forma que `register`.

**Errores**: `401 { errorCode: "INVALID_CREDENTIALS" }`.

### Login sin contraseña: dos variantes, mismo canje

**Invitado nuevo** (nunca tuvo cuenta): `POST /api/mobile/buyer/auth/guest-otp-request` con `{ "email": "...", "name": "Juan Pérez" }` → `{ "ok": true }`. Si la cuenta no existía, se crea en este primer request.

**Cuenta que ya existe**: `POST /api/mobile/buyer/auth/login-otp-request` con `{ "email": "..." }` → `{ "ok": true }`. Si el correo no está registrado responde error; este endpoint nunca crea cuentas.

**Canjear el código** (mismo endpoint para los dos casos): `POST /api/mobile/buyer/auth/otp-verify` con `{ "email": "...", "code": "123456" }` → misma forma que `register`/`login`. **Errores**: `401 { errorCode: "INVALID_OTP" }`.

### `POST /api/mobile/buyer/auth/refresh`
**Request**: `{ "refreshToken": "..." }`. **Response 200**: `{ "session": {...} }`.

**Errores**: `401 { errorCode: "SESSION_EXPIRED" }`. En ese caso, regresa al login.

**Regla general para cualquier endpoint con sesión**: si responde `401` (`AUTH_REQUIRED`, `Invalid session` o `Missing Authorization header`), llama a `refresh` **una vez** y reintenta el mismo request con el `accessToken` nuevo. Si `refresh` también falla, regresa al login.

### Recuperar contraseña: por código, no por link
```
POST /api/mobile/buyer/auth/password-reset-request   { "email": "..." }                    → { "ok": true } (siempre, exista o no la cuenta)
POST /api/mobile/buyer/auth/password-reset-verify    { "email", "code", "newPassword" }    → { "session": {...}, "user": {...} }
```
**Requisito de configuración fuera de este código**: la plantilla de correo "Recovery" de Supabase (Authentication → Email Templates) debe incluir `{{ .Token }}`, el código de 6 dígitos, y no solo el link. El link usa un fragmento de URL (`#access_token=...`) que una app nativa no puede leer. Sin ese cambio, `password-reset-verify` no tiene ningún código válido que canjear.

## 3. Catálogo (sin sesión)

### `GET /api/mobile/buyer/events`
Lista de eventos próximos de todas las organizaciones. En esta versión no tiene paginación.
```json
{ "events": [
  { "id": "evt-uuid", "name": "Concierto X", "eventDate": "2026-11-20", "category": "Música",
    "imageUrl": "https://...", "organizationName": "Grupo X", "venueName": "Arena CDMX", "priceFrom": 350.00 }
] }
```
`priceFrom` es el precio más bajo entre los tipos de boleto **con costo**; las cortesías no cuentan. Es `null` si el evento todavía no tiene ningún tipo con precio mayor a 0.

### `GET /api/mobile/buyer/ticket-types?eventId=<uuid>`
```json
{ "ticketTypes": [
  { "id": "tt-uuid", "name": "General", "description": null, "price": 350.00, "available": 113, "hasSeatMap": false }
] }
```
Nunca incluye tipos con `price: 0` (cortesías).

### `GET /api/mobile/buyer/seats?eventId=<uuid>&ticketTypeId=<uuid>`
Solo para tipos con `hasSeatMap: true`.
```json
{ "seats": [
  { "id": "seat-uuid", "rowLabel": "A", "seatNumber": "12", "rowIndex": 0, "colIndex": 11,
    "section": "Piso", "status": "available", "heldByMe": false }
] }
```
- `status` ∈ `available | held | reserved | sold`.
- El header `Authorization: Bearer` es opcional aquí. Si lo mandas, `heldByMe` indica si ese asiento lo tienes reservado tú en este momento. Sin sesión siempre sale `false`.
- **No hay tiempo real.** Después de un `hold-seats` fallido, vuelve a llamar este endpoint para ver qué sigue libre.

## 4. Reservar asientos (requiere sesión)

```
POST /api/mobile/buyer/hold-seats     { "eventId": "...", "seatIds": ["..."] }  → { "seats": [{ "seatId", "holdExpiresAt" }] }
POST /api/mobile/buyer/release-seats  { "seatIds": ["..."] }                    → { "ok": true }
```
La reserva dura **exactamente 5 minutos** y no se extiende sola. Si la persona tarda más en armar el carrito, vuelve a llamar `hold-seats` con los mismos `seatIds` antes de que expire; el mapa web hace este heartbeat cada 90 s. Si expira, el `checkout` falla con `HOLD_EXPIRED`.

**Errores comunes**:
- `401 AUTH_REQUIRED`.
- `409 { errorCode: "SEATS_UNAVAILABLE" }`: uno o más asientos ya no están libres. Vuelve a pedir `GET .../seats`.

## 5. Comprar con OrkestaPay

### 5.0 Flujo completo

```
App                         MondoTicket API                         OrkestaPay
 │ 1. POST /api/mobile/buyer/checkout ──▶ reserva inventario
 │ ◀──────────── { orderId }  (orden "pending", sin boletos)
 │ 2. POST /api/payments/orkesta/create-checkout { orderId } ──▶ crea checkout (sesión de 5 min) ──▶
 │ ◀──────────── { checkoutRedirectUrl }
 │ 3. Abre checkoutRedirectUrl en un WebView ─────────────────────────────────────────────────────▶ página de pago
 │                                                                   (tarjeta + 3DS / SPEI / efectivo)
 │                                          ◀── webhook (servidor a servidor): pago COMPLETED → orden "paid" + boletos con QR
 │ ◀── el WebView intenta navegar a mondoticket.com/ticket/...?orkesta=completed  (o /checkout/...?orkesta=canceled)
 │ 4a. completed → cierra el WebView → polling de GET /api/mobile/buyer/order-status
 │ 4b. canceled  → cierra el WebView → POST /api/mobile/buyer/release-order → "Pago no completado"
```

Puntos clave:
- **La app nunca toca datos de tarjeta**: todo se captura en la página de OrkestaPay.
- **La app nunca confirma un pago.** La confirmación llega solo por el webhook de OrkestaPay al backend, y la app solo consulta el estado (`order-status`).
- **El redirect de "completado" no significa "pagado".** Solo significa que la persona terminó en la página de OrkestaPay. La verdad la da `order-status`.

Un carrito se arma igual que en la web: `items` (tipos sin asiento, con cantidad) y/o `seatIds` (asientos ya reservados con `hold-seats`). Se pueden mezclar si el evento tiene tipos de las dos clases. `eventId` es obligatorio; la organización se resuelve en el servidor y nunca se manda desde la app.

### 5.1 Paso 1: reservar la orden — `POST /api/mobile/buyer/checkout`
```json
{ "eventId": "evt-uuid",
  "items": [{ "ticketTypeId": "tt-uuid", "quantity": 2 }],
  "seatIds": [],
  "customerName": "Juan Pérez",
  "customerEmail": "juan@correo.com",
  "customerPhone": "5512345678",
  "idempotencyKey": "6f1c2d0e-8a4b-4f7e-9c1a-2b3c4d5e6f70" }
```
- **`customerName` / `customerEmail`**: se recomienda mandarlos; son los datos que verá OrkestaPay y el nombre que sale en el pase de Google Wallet. Si faltan o vienen vacíos, el backend usa el nombre y el correo del perfil del usuario con sesión.
- **`customerPhone`**: opcional.
- **`idempotencyKey`**: **obligatorio y con formato UUID**. Genera uno nuevo por cada intento de compra, no por cada click. Si reintentas por un timeout de red, reutiliza el mismo: la misma clave siempre devuelve la misma orden y nunca duplica la reserva.

**Response 200**: `{ "orderId": "order-uuid" }`. La orden queda `pending` y todavía no tiene boletos. El inventario queda apartado mientras la orden siga `pending`; lo normal son hasta 72 h, configurable por organización, para dar tiempo a pagos en SPEI o efectivo.

### 5.2 Paso 2: crear la sesión de pago — `POST /api/payments/orkesta/create-checkout`

Este endpoint no está bajo `/api/mobile/` porque es el mismo que usa la web, pero acepta el mismo `Authorization: Bearer` de la sesión del comprador.

**Request**: `{ "orderId": "order-uuid" }`. **Response 200**: `{ "checkoutRedirectUrl": "https://checkout.sand.orkestapay.com/checkout/chk_.../..." }`. En producción el host es `checkout.orkestapay.com`; no lo dejes fijo en el código.

| status | `error` (texto) | qué hacer en la app |
|---|---|---|
| 400 | `orderId is required` | bug del cliente |
| 400 | `Esta orden no tiene un monto a cobrar` | el carrito es gratis: usa `buy-free` (5.6) |
| 400 | `El pedido no tiene un correo de comprador...` | no debería pasar (el perfil siempre tiene correo); si pasa, pide el correo y reinicia la compra |
| 401 | `Missing Authorization header` / `Invalid session` | `refresh` y reintenta una vez |
| 403 | `Not authorized to access this order` | la orden no es de este usuario |
| 404 | `Order not found` | — |
| 409 | `Este pedido ya no está pendiente de pago` | la orden ya se pagó, se canceló o expiró: consulta `order-status` |
| 409 | `Ya hay un intento de pago en curso...` | doble llamada simultánea: espera 2–3 s y reintenta una vez |
| 410 | `Tu reserva expiró...` | reinicia la compra desde el paso 1 |
| 502 | `No se pudo procesar el pago, intenta de nuevo` | falla de OrkestaPay: botón "Reintentar" que vuelve a llamar este mismo endpoint con el mismo `orderId` |
| 500 | — | error inesperado: "Reintentar" |

Si llamas este endpoint dos veces para la misma orden, devuelve **el mismo checkout**. La sesión de pago de OrkestaPay **dura 5 minutos** desde que se crea. Si ya pasó ese tiempo, no reabras la misma URL: libera la orden (`release-order`) y reinicia la compra (5.5).

### 5.3 Paso 3: WebView de pago

Abre `checkoutRedirectUrl` en un **WebView dentro de la app**. Configuración necesaria:
- `settings.javaScriptEnabled = true` y `settings.domStorageEnabled = true`. La página de OrkestaPay y el reto 3DS no funcionan sin esto.
- **No bloquees navegación a otros dominios.** El reto 3DS lleva a la página del banco emisor (dominios que no son de OrkestaPay, a veces en iframes). Solo intercepta las URLs de `mondoticket.com` de la tabla de abajo; deja pasar todo lo demás.
- Intercepta en `shouldOverrideUrlLoading(view, request)`, que en Android 7+ también se llama para redirects HTTP. Como respaldo, revisa la URL también en `onPageStarted`.

**URLs de regreso** (las arma el backend y OrkestaPay les agrega `&order_id=ord_…`):

| Resultado | URL a la que intenta navegar el WebView |
|---|---|
| Completado | `https://mondoticket.com/ticket/{orderId}?orkesta=completed&order_id=ord_…` |
| Cancelado **o rechazado** | `https://mondoticket.com/checkout/{eventId}?orkesta=canceled&orderId={orderId}&order_id=ord_…` |

Regla de detección, **sin comparar URLs exactas**:
- host `mondoticket.com` + path que empieza con `/ticket/` + query `orkesta=completed` → **completado**.
- host `mondoticket.com` + path que empieza con `/checkout/` + query `orkesta=canceled` → **no completado**.
- En los dos casos, devuelve `true` en `shouldOverrideUrlLoading` para que el WebView **no cargue** esas páginas (son de la web y no están pensadas para verse dentro de la app) y ciérralo.
- El `orderId` ya lo tienes del paso 1, así que no hace falta leerlo de la URL. El `order_id=ord_…` es el ID interno de OrkestaPay; puedes guardarlo en logs para soporte.

**Si el usuario cierra el WebView con "atrás" o la X sin llegar a ninguna de las dos URLs**, trátalo como "no completado" (paso 4b).

### 5.4 Paso 4: después del WebView

**4a. Completado**: muestra "Confirmando tu pago…" y haz polling de `GET /api/mobile/buyer/order-status?orderId=...` (sección 6):
- `paid` → muestra los boletos con su QR.
- Sigue `pending` después de unos 60 s → muestra "Tu pago se está procesando" con un botón "Verificar de nuevo". Es normal con **SPEI o efectivo**: la persona se va con la referencia de pago y los boletos aparecen en "Mis boletos" cuando OrkestaPay confirme el depósito, lo que puede tardar horas.
- `failed` → "Pago no completado" y opción de reintentar (5.5).
- **Después de un "completado" nunca llames a `release-order`.** Un SPEI o efectivo pendiente se perdería.

**4b. No completado** (cancelado, rechazado o cerrado):
1. `POST /api/mobile/buyer/release-order` con `{ "orderId": "..." }` para liberar los boletos de inmediato.
2. Muestra **"No se completó el pago (cancelado o rechazado). Puedes intentarlo de nuevo."** No digas solo "cancelado", porque OrkestaPay usa este mismo redirect para tarjetas declinadas y 3DS fallidos.
3. Ofrece "Reintentar", que reinicia la compra (5.5).

`release-order` es seguro: si la orden ya no está `pending` (por ejemplo, ya se pagó), no hace nada y responde `200 { "ok": true }`. Otros errores: `401 AUTH_REQUIRED`, `403 FORBIDDEN` (no es tu orden), `404 ORDER_NOT_FOUND`.

### 5.5 Reintentar una compra

Cada reintento después de un pago no completado es una **compra nueva**:
1. Genera un `idempotencyKey` nuevo.
2. Si había asientos, vuelve a reservarlos con `hold-seats`, porque `release-order` los liberó.
3. Repite los pasos 1 a 3.

No reutilices el `orderId` anterior: después de `release-order` queda `failed` y `create-checkout` responde `409`.

### 5.6 Carrito 100% gratis — `POST /api/mobile/buyer/buy-free`

Si el total del carrito da exactamente $0 (esto **no** aplica a cortesías, que ya están bloqueadas; ver sección 1), usa este endpoint con el mismo body que `checkout`. No pasa por OrkestaPay. **Response 200**:
```json
{ "orderId": "order-uuid", "tickets": [
  { "ticketId": "...", "qrCode": "a1b2c3...", "ticketTypeName": "General", "seatLabel": null }
] }
```
El QR llega de inmediato.

### 5.7 Errores de `checkout` y `buy-free`

| status | errorCode | cuándo |
|---|---|---|
| 400 | — | falta `eventId` o `items`/`seatIds`; o `idempotencyKey` falta o no es UUID |
| 400 | `INVALID_ARGS` / `NO_SEATS` | carrito mal formado (`quantity` que no es un entero positivo, carrito vacío) |
| 401 | `AUTH_REQUIRED` | token inválido o expirado: `refresh` y reintenta |
| 403 | `COURTESY_NOT_PURCHASABLE` | algún `ticketTypeId` es de cortesía ($0) |
| 403 | `AUTH_MISMATCH` | no debería pasar comprando para ti mismo |
| 404 | — | el evento no existe |
| 409 | `SOLD_OUT` / `HOLD_EXPIRED` / `SEATS_UNAVAILABLE` | inventario agotado o reserva de asiento vencida |
| 409 | `EVENT_CANCELLED` / `NOT_ON_SALE` | el evento se canceló o todavía no está a la venta |
| 500 | `INTERNAL` | error inesperado |

## 6. Estado de la orden, boletos y QR

### `GET /api/mobile/buyer/order-status?orderId=<uuid>`
Úsalo para hacer polling mientras la orden esté `pending`. Recomendado: cada 2 s, hasta unos 30 intentos (~60 s), y después un botón "Verificar de nuevo" en lugar de seguir indefinidamente. Es el mismo criterio que usa la web.
```json
{
  "orderId": "order-uuid", "status": "paid", "total": 756.00,
  "eventName": "Concierto X", "eventDate": "2026-11-20", "venueName": "Arena CDMX",
  "tickets": [
    { "ticketId": "...", "qrCode": "a1b2c3...", "status": "valid", "ticketTypeName": "General", "seatLabel": null }
  ]
}
```
- `status` ∈ `pending | paid | failed`.
- Los boletos se crean cuando el webhook confirma el pago. Mientras la orden no esté `paid`, `tickets` sale vacío o con `qrCode: null`.
- Con `failed`, ofrece reintentar la compra (5.5).
- `404` si la orden no existe o no es tuya.

### `GET /api/mobile/buyer/tickets`
"Mis boletos": todo el historial del comprador con sesión, sin paginación, de cualquier organización, evento o estado.
```json
{ "tickets": [
  { "ticketId": "...", "orderId": "...", "status": "valid", "qrCode": "a1b2c3...",
    "ticketTypeName": "General", "price": 350.00, "seatLabel": null,
    "event": { "id": "...", "name": "Concierto X", "eventDate": "2026-11-20", "category": "Música", "imageUrl": "...", "venueName": "Arena CDMX" } }
] }
```
`status` ∈ `valid | used | cancelled`. Un boleto `cancelled` (reembolsado) viene con `qrCode: null`: muéstralo atenuado, ya no sirve para entrar.

### Cómo mostrar el QR
- `qrCode` es el **texto exacto** que se codifica en el QR. La app genera la imagen localmente (por ejemplo con ZXing) con **nivel de corrección de error H**, igual que la web. No hay endpoint de imagen.
- **Es un QR fijo, no rotativo.** Es el mismo código en la app, la web y Google Wallet. La protección contra copias es que el primer escaneo en puerta lo "quema" (`valid` → `used`), así que cualquier copia posterior (captura de pantalla, reenvío) deja de servir.
- Guarda `qrCode` localmente (almacenamiento cifrado) para mostrarlo **sin conexión** en la puerta. Al recuperar conexión, refresca con `GET .../tickets` para reflejar `used` o `cancelled`.
- Para que el escáner lo lea bien: tamaño de al menos ~220 dp, fondo blanco con margen, y sube el brillo de la pantalla al mostrarlo.

### Google Wallet — `GET /api/wallet/google/:ticketId`

Este endpoint no está bajo `/api/mobile/`, pero acepta el mismo `Authorization: Bearer` del comprador.

**Response 200**: `{ "saveUrl": "https://pay.google.com/gp/v/save/..." }`.

- Ábrelo con un **Intent del sistema** (`Intent(Intent.ACTION_VIEW, Uri.parse(saveUrl))`), **no en el WebView**. Así lo atiende la app de Google Wallet o el navegador.
- Solo funciona para boletos que ya existen, es decir, de órdenes `paid`. El código de barras del pase es el mismo `qrCode`.
- Cada llamada actualiza el pase con el estado actual del boleto (válido, usado o cancelado). Puedes ofrecer el botón "Agregar a Google Wallet" aunque el pase ya se haya agregado antes.
- El nombre que aparece en el pase es el `customerName` de la orden.
- Errores: `400` falta `ticketId` · `401` sesión inválida (`refresh` y reintenta) · `403` el boleto no es tuyo · `404` el boleto no existe · `502` Google no respondió ("Reintentar") · `500` configuración del servidor.
- Mientras la cuenta emisora de Google Wallet de MondoTicket esté en revisión o en modo demo, Google solo deja guardar pases a las cuentas de prueba registradas en la Google Pay & Wallet Console. Si un usuario normal ve un error de Google al guardar, es por eso y no por la app.

## 7. Pruebas (sandbox de OrkestaPay)

Hoy el backend está conectado al **sandbox** de OrkestaPay: no se cobra dinero real. Tarjetas de prueba (cualquier fecha futura y cualquier CVV):

| Tarjeta | Uso |
|---|---|
| `4242 4242 4242 4242` | pago aprobado |
| `4000 0000 0000 2503` | pago con reto 3DS |

**Problema conocido (lado de OrkestaPay, ya reportado)**: en el sandbox, el servicio de 3DS de OrkestaPay está fallando (`UNABLE_TO_AUTHENTICATE`, "ACS server is down"), incluso con la tarjeta `4242`. Mientras no lo corrijan, **todo pago con tarjeta en sandbox termina en el redirect de "cancelado"**. Para la app es el comportamiento esperado: debe cerrar el WebView, llamar `release-order` y mostrar "No se completó el pago". El camino "completado" se podrá probar cuando OrkestaPay lo corrija.

Checklist de QA:
1. Compra con tarjeta → redirect completado → polling → `paid` → QR visible → Google Wallet. (Bloqueado por el problema de 3DS del sandbox.)
2. Pago rechazado o 3DS fallido → redirect cancelado → `release-order` → mensaje "No se completó el pago" → reintentar con `idempotencyKey` nuevo.
3. Cancelar en la página de OrkestaPay ("Cancelar el pago y regresar") → mismo flujo que el punto 2.
4. Cerrar el WebView con "atrás" → mismo flujo que el punto 2.
5. Token expirado a mitad de la compra → `401` → `refresh` → reintento correcto.
6. Asientos: `hold-seats` → dejar pasar más de 5 min → `checkout` responde `409 HOLD_EXPIRED`.
7. SPEI o efectivo → redirect completado → la orden sigue `pending` → mensaje "procesando" → el boleto aparece después en "Mis boletos".

## 8. Requisitos del cliente Android

- **Tokens**: `accessToken`/`refreshToken` en almacenamiento cifrado (`EncryptedSharedPreferences`), igual que las otras dos apps. Ante un `401`, `refresh` una vez y reintenta.
- **URL base configurable** (`https://mondoticket.com`), no repetida en cada pantalla.
- **WebView de pago**: JavaScript y DOM storage activados; sin bloquear dominios de terceros (3DS); intercepta solo `mondoticket.com/ticket/...?orkesta=completed` y `mondoticket.com/checkout/...?orkesta=canceled`, por prefijo y parámetro, nunca por URL exacta.
- **Polling de `order-status`** con límite de intentos y botón manual (sección 6).
- **`idempotencyKey` en formato UUID**, nuevo por cada intento de compra.
- **`release-order` solo después de "no completado"**, nunca después de "completado".
- **QR** generado localmente desde `qrCode` (nivel H), disponible sin conexión.
- **Google Wallet** con un Intent del sistema, no en el WebView.

## 9. Fuera de alcance de esta versión

- **Boletos de cortesía**: nunca se pueden comprar desde esta app. Es una decisión de producto: la organización los asigna a mano desde el panel web.
- **Reembolsos**: el comprador no puede reembolsarse desde la app; lo hace la organización desde el panel web. Un boleto reembolsado aparece como `cancelled`.
- **Notificaciones push o correo de confirmación de pago**: hoy no existen, ni en la web ni en esta API. El único mecanismo es el polling de `order-status` y "Mis boletos".
- **Apple Wallet**: todavía no hay endpoint.
- **Deep link nativo para el link de recuperación de contraseña**: se eligió el flujo por código (sección 2) en lugar de interceptar el magic link con un App Link de Android.
