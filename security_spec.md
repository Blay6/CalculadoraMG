# Especificación de Seguridad Firestore (Phase 0 — Payload-First Security TDD)

## 1. Invariantes de Datos (Data Invariants)

1. **Aislamiento total por propietario**: Ningún usuario puede leer, listar, crear, actualizar ni eliminar `/users/{userId}` ni `/users/{userId}/profiles/{profileId}` si `request.auth.uid != userId` o si `request.auth.token.email_verified != true`.
2. **Integridad referencial atómica**:
   - No se puede crear `/users/{userId}` sin que exista (en la misma transacción/batch) el perfil referenciado por `activeProfileId`.
   - No se puede crear un perfil en `/users/{userId}/profiles/{profileId}` sin que exista (o se cree en el mismo batch) el documento padre `/users/{userId}` perteneciente al mismo `uid`.
   - No se puede cambiar `activeProfileId` hacia un perfil inexistente.
   - No se puede eliminar el perfil que sigue siendo `activeProfileId` tras el batch.
3. **Inmutabilidad y timestamps del servidor**: `uid` y `createdAt` son inmutables tras la creación. `createdAt` (al crear) y `updatedAt` (al crear y actualizar) deben igualar `request.time`.
4. **Cero campos fantasma y límites estrictos (compatible con documentos antiguos y nuevos)**:
   - Todo documento y mapa anidado (`strategy`) valida `hasAll` (campos obligatorios base) y `hasOnly` (lista cerrada de campos permitidos).
   - Los perfiles en `/users/{userId}/profiles/{profileId}` admiten un campo opcional `strategy` (ausente en perfiles antiguos) validado estrictamente con `isValidStrategy` para aislar cambios por perfil de mesa entre pestañas.
   - Los campos `startLevel`, `maxTotalRiskInput`, `riskBudgetMode` y `desiredProfitInput` admiten ausencia en documentos antiguos, manteniendo su validación estricta de tipo, rango y tamaño cuando existen.
   - Toda cadena valida `.size()` (`name`: 1..60, inputs de estrategia: <= 32, `riskBudgetMode` en `['cap_levels', 'fit_bet']`, IDs: 1..128 con regex `^[a-zA-Z0-9_\-]+$`).
   - `chips` está acotado a `0..30` números positivos (`<= 1_000_000_000`).
   - `maxLevels` está en `[5, 50]`, `startLevel` (si existe) está en `[1, maxLevels]` y `x2Presses` en `[1, 10]`.
5. **Cero PII almacenada en Firestore**: No se persisten correos, teléfonos ni direcciones en Firestore; los datos de visualización de cuenta provienen únicamente de Firebase Auth.

## 2. The "Dirty Dozen" Payloads (Todos deben recibir `PERMISSION_DENIED`)

1. **Unauthenticated Read**: Leer `/users/userA` o `/users/userA/profiles/p1` sin autenticación.
2. **Unverified Email Write**: Crear `/users/userA` con `email_verified: false`.
3. **Cross-User Read/List**: Usuario `userB` intentando leer `/users/userA` o listar `/users/userA/profiles`.
4. **Identity Spoofing on Create**: Usuario `userA` intentando crear `/users/userA/profiles/p1` con `{ "uid": "userB", ... }`.
5. **Shadow Field Injection (Root)**: Crear `/users/userA` añadiendo `"isAdmin": true` o `"role": "admin"`.
6. **Shadow Field Injection (Nested Strategy)**: Actualizar `/users/userA` inyectando `"strategy": { ...valid, "hacked": true }`.
7. **ID Poisoning**: Crear `/users/userA/profiles/../../../etc` o un ID de 200 caracteres.
8. **Resource Exhaustion (Oversized Name / Chips)**: Crear perfil con `name` de 61+ caracteres o `chips` con 31+ elementos.
9. **Type / Value Poisoning**: Actualizar `chips` con `["malicioso"]` o valores negativos `[-5]`, o `maxLevels: 999`.
10. **Immutable Field Tampering**: Actualizar `/users/userA/profiles/p1` modificando `uid` o `createdAt`.
11. **Client Timestamp Spoofing**: Crear o actualizar documento enviando `createdAt` / `updatedAt` con una fecha distinta a `request.time`.
12. **Orphaned / Dangling Reference**: Crear `/users/userA` apuntando a `activeProfileId: "no-existe"` sin crear ese perfil en el mismo batch, o eliminar el perfil activo sin reasignar `activeProfileId`.
