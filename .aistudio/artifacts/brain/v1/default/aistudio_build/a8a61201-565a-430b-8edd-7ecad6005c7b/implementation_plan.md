# Inicio de Sesión con Google y Perfiles en la Nube

Integraremos autenticación opcional con Google (Firebase Auth) y almacenamiento persistente en la nube (Cloud Firestore) en **Calculadora Martingala Pro**, permitiendo que cada usuario guarde y sincronice sus perfiles de mesa y su configuración de estrategia entre sesiones y dispositivos sin perder el uso libre local.

## Revisión y Decisiones Confirmadas

> [!IMPORTANT]
> Las siguientes decisiones fueron confirmadas y guiarán la implementación completa. Al aprobar este plan, se habilitará el aprovisionamiento de Firebase (Auth con Google y Firestore) mediante el flujo de confirmación de la plataforma.

- **Acceso opcional (Modo libre + Google)**: La calculadora seguirá funcionando de inmediato sin iniciar sesión usando almacenamiento local del navegador; el botón de acceso con Google estará disponible en la barra superior cuando el usuario desee guardar sus sesiones en la nube.
- **Datos sincronizados por sesión**: Se guardarán en la cuenta de Google tanto los **perfiles de mesa** (nombre, denominaciones de fichas y botón `x2`) como la **configuración de estrategia** (niveles, apuesta inicial, cuota, modos `x2`, 2 docenas, ganancia segura y cubrir el cero) junto con el perfil activo seleccionado. La preferencia de tema claro/oscuro se mantiene local por dispositivo.
- **Separación estricta entre local y nube**: Al iniciar sesión con Google, la aplicación cargará únicamente los perfiles guardados en la nube (sin mezclar los perfiles locales del navegador). Si la cuenta aún no tiene perfiles en la nube, se inicializará automáticamente con el perfil `"Por Defecto"` y la estrategia base; al cerrar sesión, la aplicación volverá limpiamente al modo local del navegador.

---

## 1. Visión General y Concepto Principal

- **Qué resuelve**: Actualmente los perfiles de mesa y parámetros de estrategia viven únicamente en `localStorage`, por lo que se pierden al cambiar de dispositivo, navegador o al limpiar datos locales. Con el inicio de sesión de Google, cada usuario obtiene su propio espacio privado y sincronizado en tiempo real.
- **Público objetivo**: Jugadores y analistas de estrategia Martingala que utilizan distintos casinos o mesas (cada uno con sus propias fichas y disponibilidad de botón `x2`) y necesitan retomar exactamente sus perfiles y estrategia desde escritorio o móvil.
- **Valor principal**: Continuidad inmediata entre dispositivos con un solo clic usando Google, manteniendo cero fricción para quienes prefieren usar la calculadora de forma rápida sin registrarse.

---

## 2. Experiencia de Usuario y Diseño Visual

### Flujos Principales de Usuario

1. **Estado inicial (Modo libre / sin sesión)**
   - La aplicación abre directamente en la calculadora con los perfiles y estrategia locales del navegador.
   - En la barra superior derecha, junto al cambio de tema, aparece un botón limpio de una sola línea: **Iniciar sesión** (con el logotipo estándar de Google).
   - En la cabecera de la sección de perfiles del panel lateral, una nota textual discreta indica `Guardado en este dispositivo`.

2. **Inicio de sesión con Google**
   - Al hacer clic en **Iniciar sesión**, se abre la ventana emergente oficial de Google (`signInWithPopup`).
   - Mientras se autentica y se recuperan los datos de la nube, el botón muestra un estado de carga breve y la lista de perfiles presenta un estado de transición limpio sin deformar la cuadrícula principal.
   - Si es la primera vez que esa cuenta accede, el sistema crea atómicamente el documento de sesión y el perfil inicial `"Por Defecto"` en Firestore.
   - Si la cuenta ya tenía perfiles y estrategia guardados, la interfaz se hidrata inmediatamente con esos datos en tiempo real.

3. **Sesión activa y sincronización automática**
   - El botón de acceso en la barra superior se reemplaza por un control compacto de cuenta con el avatar circular de Google (con respaldo de iniciales si la imagen no carga) y el nombre del usuario en escritorio.
   - Al hacer clic en el control de cuenta, se abre un menú flotante sobrio que muestra nombre, correo electrónico, estado textual de sincronización (`Sincronizado en la nube` / `Guardando…`) y la acción **Cerrar sesión**.
   - Crear o eliminar perfiles, añadir o quitar fichas, activar/desactivar el botón `x2` y cambiar de perfil activo se guardan de inmediato en Firestore.
   - Los ajustes rápidos de estrategia (como deslizar el selector de niveles o teclear montos) se guardan automáticamente tras una pausa breve (~450 ms) para mantener la interfaz fluida y evitar escrituras redundantes.

4. **Cierre de sesión y recuperación de errores**
   - Al pulsar **Cerrar sesión**, se desconectan los listeners de Firestore de forma segura y la calculadora restaura el estado local del navegador.
   - Si el usuario cierra el popup de Google sin completar el acceso, la interfaz regresa suavemente al estado anterior sin mostrar errores invasivos. Si ocurre un error real de conexión o permisos, se muestra un aviso claro en español con opción para reintentar.

### Identidad Visual y Tema

- **Dirección estética**: Utilitaria de precisión financiera/analítica, preservando íntegramente el diseño actual de Calculadora Martingala Pro (superficies planas de elevación única con bordes de 1 px, sin tarjetas anidadas ni badges tipo píldora).
- **Paleta y contraste (60-30-10)**:
  - *Canvas (60%)*: `slate-50` en modo claro / `slate-950` en modo oscuro.
  - *Superficies estructurales (30%)*: `white` / `slate-900` con divisores `slate-200` / `slate-800` y texto secundario `slate-500` / `slate-400`.
  - *Acento primario (10%)*: `blue-600` / `blue-500` para acciones principales y foco accesible (`focus-visible`), reservando `rose-600` y `amber-600` estrictamente para validaciones y alertas de estado con etiqueta textual explícita.
- **Tipografía y jerarquía**: Se mantienen las familias existentes sin modificaciones — `Plus Jakarta Sans` para títulos y navegación, `DM Sans` para cuerpo y controles, e `IBM Plex Mono` con `tabular-nums` para todas las cifras y fichas.
- **Contrato de barra superior y controles**: Todos los controles de la barra superior permanecen en una sola línea (`whitespace-nowrap shrink-0`), sin subtítulos junto al título ni puntos decorativos animados. Los estados de sincronización se comunican con texto limpio y sobrio.
- **Movimiento y accesibilidad**: El menú de cuenta y los avisos de estado usan las curvas físicas existentes (`SPRING_TACTILE`, `SPRING_MATERIALIZE`) respetando `prefers-reduced-motion`, con áreas táctiles ≥ 40 px y navegación completa por teclado (cierre con `Escape` y clic exterior).

---

## 3. Decisiones de Producto y Compromisos

- **Autenticación con ventana emergente (`signInWithPopup`)**
  - *Enfoque elegido*: Utilizar el flujo de popup de Firebase Auth exclusivamente con proveedor Google.
  - *Por qué*: Es el método recomendado y compatible de forma nativa con el entorno de vista previa embebida, evitando problemas de URLs de redirección y conservando el contexto visual de la calculadora.
  - *Alternativas descartadas*: `signInWithRedirect` (requiere configuración adicional de dominios de redirección en entornos iframe) y correo/contraseña (agrega fricción innecesaria y no fue solicitado).

- **Perfiles como subcolección en Cloud Firestore**
  - *Enfoque elegido*: Guardar el estado de sesión y estrategia en `/users/{userId}` y cada perfil de mesa como documento propio en `/users/{userId}/profiles/{profileId}`.
  - *Por qué*: Permite crear, actualizar y eliminar perfiles de forma independiente y escalable, facilita reglas de seguridad estrictas por documento y soporta sincronización en tiempo real entre múltiples pestañas o dispositivos mediante `onSnapshot`.
  - *Alternativas descartadas*: Un único documento monolítico con todos los perfiles en un mapa (más propenso a colisiones de escritura y límites de tamaño) o solo `localStorage` (no persiste entre dispositivos).

- **Aislamiento estricto entre datos locales y nube**
  - *Enfoque elegido*: Al autenticarse, la app ignora los perfiles locales y opera exclusivamente contra los perfiles de Firestore del usuario; al cerrar sesión, retoma el almacenamiento local intacto.
  - *Por qué*: Cumple directamente la preferencia confirmada, evita duplicados inesperados como `"Por Defecto (2)"` y garantiza que lo que el usuario ve en su sesión de Google sea exactamente su estado en la nube.

- **Privacidad y reglas de seguridad Zero-Trust**
  - *Enfoque elegido*: Reglas de Firestore endurecidas con denegación por defecto, verificación de propietario (`request.auth.uid == userId`) y correo verificado (`email_verified == true`), validación estricta de esquemas, límites de tamaño en textos/listas, timestamps del servidor (`request.time`) y cero almacenamiento de PII innecesaria en Firestore (nombre, foto y correo se leen directamente del token de Firebase Auth).
  - *Por qué*: Garantiza que ningún usuario pueda leer ni modificar perfiles ajenos ni inyectar campos arbitrarios o cargas maliciosas.

---

## 4. Arquitectura Técnica y Estrategia de Datos *(Referencia Técnica)*

### Diagrama de Arquitectura y Componentes

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                        Capa de Presentación (UI)                        │
│                                                                         │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ Barra Superior                                                    │  │
│  │ [Título] ─────────────── [Configurar (móvil)] [Tema] [Cuenta ▼]   │  │
│  │                                                        │          │  │
│  │                                     Popover de Cuenta ─┘          │  │
│  │                                     (Avatar, Correo, Sync, Salir) │  │
│  └───────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│  ┌───────────────────────────┐   ┌───────────────────────────────────┐  │
│  │ Panel Lateral / Sheet     │   │ Panel de Resultados               │  │
│  │ • Indicador local / nube  │   │ • Resumen KPIs y alertas          │  │
│  │ • Selector y CRUD perfiles│   │ • Filtros de zona de riesgo       │  │
│  │ • Fichas y botón x2       │   │ • Tabla de niveles e instrucciones│  │
│  │ • Configuración estrategia│   │                                   │  │
│  └─────────────┬─────────────┘   └───────────────────▲───────────────┘  │
└────────────────┼─────────────────────────────────────┼──────────────────┘
                 │ Eventos y mutaciones                │ Plan calculado
                 ▼                                     │
┌─────────────────────────────────────────────────────────────────────────┐
│             Capa de Estado, Autenticación y Sincronización              │
│                                                                         │
│  ┌────────────────────────┐      ┌───────────────────────────────────┐  │
│  │ Contexto de Auth       │      │ Motor de Persistencia Dual        │  │
│  │ • onAuthStateChanged   │─────▶│ • Si user == null: localStorage   │  │
│  │ • signInWithGoogle()   │      │ • Si user != null: Cloud Firestore│  │
│  │ • signOut()            │      │   (onSnapshot + writes validados  │  │
│  │ • Manejo de errores    │      │    + debounce de estrategia)      │  │
│  └───────────┬────────────┘      └─────────────────┬─────────────────┘  │
└──────────────┼─────────────────────────────────────┼────────────────────┘
               │                                     │
               ▼                                     ▼
┌──────────────────────────────┐   ┌──────────────────────────────────────┐
│ Firebase Authentication      │   │ Cloud Firestore (Reglas Endurecidas) │
│ • Proveedor Google (Popup)   │   │ • /users/{uid}                       │
│ • Perfil visual (foto/email) │   │ • /users/{uid}/profiles/{profileId}  │
└──────────────────────────────┘   └──────────────────────────────────────┘
```

### Modelo de Datos y Estado

- **Documento de sesión de usuario (`/users/{userId}`)**:
  - `uid`: identificador del propietario (inmutable, debe coincidir con `userId` y `request.auth.uid`).
  - `activeProfileId`: ID del último perfil de mesa seleccionado.
  - `strategy`: objeto tipado con todos los campos validados de la estrategia (`maxLevels` 5–50, `initialBetInput`, `oddsInput`, `savedCustomOdds`, `soloX2Enabled`, `x2Presses` 1–10, `twoDozensEnabled`, `safeProfitEnabled`, `desiredProfitInput`, `coverZeroEnabled`, `zeroThresholdInput`, `zeroPayoutInput`).
  - `createdAt` / `updatedAt`: timestamps validados con `serverTimestamp()`.
- **Documento de perfil de mesa (`/users/{userId}/profiles/{profileId}`)**:
  - `uid`: identificador del propietario (inmutable).
  - `name`: nombre visible del perfil (1–60 caracteres, único por usuario en la interfaz).
  - `chips`: lista ordenada de hasta 30 denominaciones numéricas positivas.
  - `hasX2`: booleano que indica si la mesa cuenta con botón `x2`.
  - `createdAt` / `updatedAt`: timestamps del servidor.
- **Estado de interfaz en cliente**:
  - `authStatus`: `'loading' | 'authenticated' | 'anonymous'`
  - `syncStatus`: `'local' | 'loading' | 'synced' | 'saving' | 'error'`
  - `authError` / `syncError`: mensajes accionables en español con recuperación limpia y `ErrorBoundary` global.

### Mapeo de Interacciones y Transiciones de Estado

- **Clic en "Iniciar sesión"**: Invoca `signInWithPopup` con `GoogleAuthProvider` → deshabilita el botón mientras se resuelve → al autenticar, cancela el modo local en memoria y suscribe `onSnapshot` a `/users/{uid}` y `/users/{uid}/profiles`.
- **Primera sesión en la nube (cuenta vacía)**: Si `/users/{uid}` no existe al cargar, ejecuta un `writeBatch` atómico creando el documento de usuario con la estrategia base y el perfil `"Por Defecto"`, actualizando la vista automáticamente.
- **Crear / eliminar perfil**: Valida nombre único y longitud máxima (≤ 60 caracteres) antes de escribir; en modo nube crea o borra el documento en `/users/{uid}/profiles/{profileId}` y actualiza `activeProfileId` en `/users/{uid}` de forma atómica (`writeBatch`). Se impide eliminar el último perfil disponible.
- **Añadir / quitar ficha o alternar `x2`**: Valida duplicados y límite máximo de 30 fichas; actualiza el documento del perfil activo en Firestore (o `localStorage` en modo libre) manteniendo el orden ascendente.
- **Editar estrategia o pulsar "Restablecer"**: Actualiza el estado visual al instante (0 ms de latencia percibida en la tabla de cálculo) y sincroniza el objeto `strategy` en `/users/{uid}` mediante guardado con debounce (450 ms) y limpieza segura al desmontar o cerrar sesión.
- **Clic en "Cerrar sesión"**: Limpia cualquier guardado pendiente, desuscribe listeners de Firestore, ejecuta `signOut(auth)` y restaura los perfiles y estrategia almacenados localmente en el navegador.

### Secuencias Clave e Integraciones

1. **Aprovisionamiento de Firebase**: Al aprobarse este plan, se mostrará el paso de configuración de Firebase de la plataforma para aceptar términos y aprovisionar automáticamente Firebase Authentication (Google) y Cloud Firestore.
2. **Verificación de conexión y manejo de errores**: Al iniciar la aplicación se ejecutará una prueba ligera de conectividad contra Firestore (`getDocFromServer`) y todas las operaciones de lectura, escritura y suscripción pasarán por un manejador estructurado de errores (`handleFirestoreError`) compatible con el `ErrorBoundary`.
3. **Esquema y auditoría de reglas**: Se definirá el blueprint de datos, se auditarán las reglas de Firestore con ESLint de seguridad y pruebas de escenarios adversos (escrituras con campos fantasma, suplantación de identidad y límites de tamaño) antes de desplegarlas en el proyecto.
