# Calculadora Martingala Pro — Interfaz Fluida Estilo Apple

Evolución táctil y física de **Calculadora Martingala Pro** aplicando principios de interfaces fluidas de Apple traducidos a la web (**Pointer Events**, **Motion springs** y **materiales translúcidos calibrados**), preservando intactas la **escala de zonas invertidas** (`N1` en riesgo extremo → `Nmax` en zona segura), la calma visual en modo claro/oscuro y todas las correcciones matemáticas existentes.

---

## Revisión del Usuario y Decisiones Clave

> [!IMPORTANT]
> Estas decisiones confirmadas guían toda la especificación física y de materiales antes de tocar el código.

- **Alcance de interacción confirmado**: **Página completa** — botones táctiles, switches físicos, control segmentado de zonas, seguimiento de filas en tabla, slider táctil de niveles (`5–50`) y hoja de configuración deslizable en móvil.
- **Materiales y profundidad confirmados**: **Barra superior translúcida** con desenfoque sutil (`backdrop-filter`) y **superficies principales limpias y sólidas** para preservar la máxima nitidez numérica y paz mental (sin apilar vidrio claro sobre vidrio claro).
- **Carácter físico confirmado**: **Preciso y sereno** — resortes críticamente amortiguados (`bounce: 0`) por defecto; el rebote solo se permite cuando un gesto arrastra impulso real.
- **Invariantes preservados**: Zonas invertidas (`N1` riesgo → `Nmax` segura), seguro al Cero estrictamente bajo demanda, tipografía tabular (`IBM Plex Mono`) y persistencia local.

---

## A. Auditoría de Sensación Actual *(Feel Audit)*

Evaluación de la implementación actual de **Calculadora Martingala Pro** (escala `1–5`):

| Dimensión | Nota | Evidencia actual en la app |
| :--- | :---: | :--- |
| **Respuesta (`Response`)** | **2 / 5** | Todos los botones, filtros y filas reaccionan solo en `hover` o `click` (al soltar). No existe respuesta en `pointerdown` ni compresión táctil inmediata. |
| **Manipulación directa (`Directness`)** | **2 / 5** | El selector de niveles usa `<input type="range">` nativo sin captura de puntero personalizada, sin proyección de momento y con tope rígido en `5` y `50`. En móvil, el panel lateral se apila verticalmente obligando a hacer scroll largo antes de ver la tabla. |
| **Interrumpibilidad (`Interruptibility`)** | **2 / 5** | Los cambios de estado (filtros de zona, paneles condicionales de estrategia, confirmación de borrado y tema) dependen de transiciones CSS de duración fija o montaje/desmontaje abrupto sin continuidad desde el valor vivo en pantalla. |
| **Comportamiento de resortes (`Spring behavior`)** | **1 / 5** | Aunque `motion` está instalado en el proyecto, actualmente no se utilizan resortes físicos ni transferencia de velocidad en ningún control. |
| **Consistencia espacial (`Spatial consistency`)** | **3 / 5** | Las opciones condicionales (`Solo x2`, `Ganancia Segura`, `Cubrir Cero`) y el aviso de borrado aparecen anclados junto a su control, pero entran y salen en seco sin trayectoria simétrica. |
| **Materiales y profundidad (`Materials`)** | **3 / 5** | Superficies planas, limpias y ordenadas, pero la barra superior es opaca y fija sin relación espacial con el contenido que se desliza debajo. |
| **Movimiento reducido (`Reduced motion`)** | **3 / 5** | Existe una regla global CSS para `prefers-reduced-motion`, pero no hay configuración equivalente de `MotionConfig` ni rutas alternativas explícitas para gestos y transformaciones. |

---

## B. Rediseño de Interacciones Clave

### 1. Slider Táctil de Niveles (`5–50`) con Captura de Puntero, Proyección y *Rubber-Banding*
- **Camino feliz**:
  1. En `pointerdown` sobre el pulgar (o pista), el control captura el puntero (`setPointerCapture`), registra el desplazamiento exacto del agarre (*grab offset*) para evitar saltos bruscos y expande ligeramente el pulgar (`scale: 1.08`) con realce inmediato en el mismo fotograma.
  2. Durante `pointermove`, el pulgar sigue al dedo/cursor `1:1` sobre la pista actualizando un `MotionValue` directo (sin esperar re-renders lentos) y actualizando el contador `N` al cruzar cada entero.
  3. En `pointerup`, calcula la velocidad horizontal reciente (`px/s`), proyecta el punto de reposo mediante decaimiento exponencial (`projectedX = x + velocityX * 0.14`), redondea al entero `5..50` más cercano y entrega la velocidad residual al resorte de asentamiento.
- **Camino de interrupción / reversión**: Si el usuario vuelve a agarrar el pulgar mientras aún se desliza por inercia hacia un número, el nuevo `pointerdown` detiene el resorte al instante y retoma el seguimiento `1:1` exactamente desde la posición visual viva.
- **Comportamiento en bordes (*rubber-banding*)**: Al arrastrar más allá de `5` (izquierda) o `50` (derecha), el pulgar no choca contra una pared rígida; aplica compresión asintótica suave (`offset = (excess * 14) / (Math.abs(excess) + 14)`) y al soltar retorna al límite con resorte críticamente amortiguado (`bounce: 0`).
- **Alternativa de movimiento reducido**: Sin estiramiento elástico ni proyección inercial; el pulgar se posiciona directamente en el nivel seleccionado y responde instantáneamente a teclado (`ArrowLeft`/`ArrowRight`/`Home`/`End`).

### 2. Hoja Deslizable de Configuración en Móvil (`< 1024px`)
- **Camino feliz**:
  1. En móvil/tablet, un botón compacto en la barra superior (`Configurar`) abre una hoja inferior anclada con manija táctil superior y velo de enfoque (`scrim`).
  2. El usuario puede arrastrar la hoja hacia abajo desde su manija/cabecera con seguimiento `1:1` tras superar una histéresis vertical de `~10px` (evitando capturar toques o desplazamientos accidentales).
  3. La opacidad del velo (`scrim`) se enlaza en tiempo real al desplazamiento `Y` de la hoja para anticipar el resultado en pleno vuelo.
  4. Al soltar, proyecta la posición final usando la velocidad vertical (`projectedY = y + velocityY * 0.18`): si supera el umbral de cierre, desliza suavemente hacia abajo heredando la velocidad del dedo; si no, vuelve al anclaje superior.
- **Camino de interrupción / reversión**: Mientras la hoja se está cerrando o abriendo, el usuario puede tocarla y arrastrarla en dirección contraria en cualquier instante; el resorte cancela su trayectoria previa y continúa desde la coordenada `Y` actual.
- **Comportamiento en bordes (*rubber-banding*)**: Tirar hacia arriba más allá de la altura máxima abierta produce una resistencia elástica suave (máximo ~18px) que regresa limpiamente al soltar.
- **Alternativa de movimiento reducido**: Aparición y cierre por fundido cruzado limpio (`opacity`, `120ms`) sin traslación vertical ni elástico.

### 3. Controles Táctiles, Switches Físicos, Filtros Segmentados y Filas de Tabla
- **Filtros de zona invertida (`Todos · Riesgo Extremo · Alto Riesgo · Precaución · Segura`)**: Un indicador compartido (`layoutId`) se desliza con resorte amortiguado (`bounce: 0`) desde su coordenada real en pantalla; cambiar rápidamente entre 3 pestañas redirige el indicador en pleno vuelo sin reinicios ni parpadeos.
- **Switches físicos de estrategia y paneles desplegables**: Al pulsar (`pointerdown`), la perilla del switch se comprime/extiende levemente antes de soltar; al alternar, la perilla viaja con resorte y el subpanel (`Solo x2`, `Ganancia Segura`, `Cubrir Cero`) se materializa con escala sutil (`0.985 → 1`), desenfoque breve (`blur(4px → 0)`) y altura fluida en la misma trayectoria de entrada y salida.
- **Confirmación de borrado de perfil y fichas**: Al añadir o quitar una ficha, las fichas vecinas se reacomodan suavemente con `layout` spring; la confirmación inline de borrado se materializa anclada exactamente bajo el botón de basura.
- **Seguimiento de fila en tabla**: Al presionar una fila (`pointerdown`), muestra un asentamiento sutil inmediato y al confirmar resalta el nivel activo de forma fluida sin mover ningún número ni provocar reflujos en las columnas.

---

## C. Especificación de Movimiento *(Motion Spec)*

- **Propiedades animadas (solo compositor siempre que sea posible)**: `transform` (`translateX`, `translateY`, `scale`, `rotate`), `opacity` y `filter: blur()` únicamente en entradas/salidas cortas de subpaneles (`<= 4px`). Nunca animar `top`, `left`, `margin` ni anchos de columnas numéricas.
- **Parámetros de resortes (referencia Apple traducida a Motion)**:
  - **Desplazamiento / reposicionamiento (indicador segmentado, reordenación de fichas, enfoque)**: `type: "spring"`, `visualDuration: 0.36`, `bounce: 0` (críticamente amortiguado, cero rebote).
  - **Respuesta táctil `pointerdown` / botones / chips / switches**: `type: "spring"`, `visualDuration: 0.22`, `bounce: 0` (compresión `scale: 0.97` inmediata al apoyar el puntero).
  - **Rotación de ícono de tema (Sol / Luna)**: `type: "spring"`, `visualDuration: 0.38`, `bounce: 0.18` (amortiguación ~0.8).
  - **Hoja móvil (`sheet`)**:
    - Apertura / cierre suave (sin impulso): `type: "spring"`, `visualDuration: 0.30`, `bounce: 0`.
    - Cierre o retorno con impulso fuerte (`|velocity| > 550 px/s`): `type: "spring"`, `visualDuration: 0.30`, `bounce: 0.14` (único caso donde se permite micro-rebote causal por momento).
  - **Materialización de subpaneles condicionales y confirmación inline**: `opacity: 0 → 1`, `scale: 0.985 → 1`, `y: -4 → 0` con `visualDuration: 0.26`, `bounce: 0` (misma ruta espejada al cerrar).
- **Notas de transferencia de velocidad (*velocity handoff*)**:
  - En el slider táctil y la hoja móvil se pasa la `velocity` calculada en el instante de `pointerup` directamente a `animate(motionValue, target, { type: "spring", velocity, ... })` para continuidad física real.
- **Qué NO debe usar CSS `@keyframes` ni `transition`**:
  - El desplazamiento del indicador activo en los filtros de zona.
  - El pulgar y el relleno del slider de niveles durante y después del arrastre.
  - La posición `Y` de la hoja móvil y la opacidad del `scrim` durante el gesto.
  - La compresión táctil `pointerdown` de botones, chips y switches.

---

## D. Materiales y Jerarquía Visual

- **Superficies translúcidas vs. sólidas**:
  - **Barra superior fija (`sticky top-0`)**: Translúcida con vidrio esmerilado sobrio (`bg-white/78 dark:bg-slate-900/76 backdrop-blur-md backdrop-saturate-150`) y borde inferior de `1px` (`border-slate-200/80 dark:border-slate-800/80`), manteniendo altura compacta (`~56px`, `< 15%` en móvil).
  - **Hoja móvil deslizable (`sheet`)**: Superficie limpia ligeramente translúcida en su cabecera de agarre (`backdrop-blur-md`) sobre cuerpo sólido legible para que los inputs y etiquetas mantengan contraste WCAG AA impecable.
  - **Panel lateral de escritorio, barra de KPIs y tabla principal**: **Superficies sólidas limpias** (`bg-white dark:bg-slate-900`) sobre lienzo neutro (`bg-slate-50 dark:bg-slate-950`). Nunca se apila vidrio claro sobre vidrio claro.
- **Velo de enfoque (*scrim*)**:
  - **Con scrim**: Solo al abrir la hoja móvil deslizable (`bg-slate-950/35 dark:bg-black/55 backdrop-blur-[2px]`), con opacidad acoplada al arrastre para enfocar y permitir cerrar tocando fuera.
  - **Sin scrim**: En el filtro de zonas, subpaneles inline de estrategia y confirmación de borrado de perfil, manteniendo el flujo continuo sin interrumpir la lectura de la tabla.
- **Peso de sombra y desenfoque por tamaño de superficie**:
  - Barra superior fija: `backdrop-blur-md` (`12px`), sin sombra pesada (solo hairline `1px` para calma visual).
  - Indicador segmentado activo: sombra mínima (`shadow-xs`), sin blur.
  - Hoja móvil elevada: `shadow-2xl` difusa y `backdrop-blur-md` en barra de agarre, separando claramente el plano flotante del lienzo base.

---

## E. Arquitectura Técnica y Lista de Implementación

### Diagrama de Flujo Físico y Componentes

```text
┌─────────────────────────────────────────────────────────────────────────┐
│               <MotionConfig reducedMotion="user">                       │
│   Estado React + Persistencia localStorage + Motor Martingala Invertido │
└───────────────────┬─────────────────────────────────┬───────────────────┘
                    │                                 │
                    ▼                                 ▼
┌───────────────────────────────────────┐  ┌──────────────────────────────┐
│ Barra Superior Translúcida (Sticky)   │  │ Hoja Deslizable Móvil (< lg) │
│ • Título + Botón "Configurar" (móvil) │  │ • Pointer Capture + 10px hys │
│ • Botón Tema (Spring Rotate + Tap)    │  │ • Scrim acoplado a sheetY    │
└───────────────────┬───────────────────┘  │ • Proyección velocidad + RB  │
                    │                      └──────────────┬───────────────┘
                    ▼                                     │
┌─────────────────────────────────────────────────────────┴───────────────┐
│                      Lienzo Principal (2 Columnas en Desktop)           │
│ ┌────────────────────────────────┐  ┌─────────────────────────────────┐ │
│ │ Panel Perfil y Estrategia      │  │ Panel de Resultados             │ │
│ │ • Slider Táctil 5–50 (Pointer  │  │ • Tira de 4 KPIs (tabular-nums) │ │
│ │   Capture + RB + Momentum)     │  │ • Filtros Zona (layoutId spring)│ │
│ │ • Switches Físicos (Press+Spr) │  │ • Tabla Zonas Invertidas        │ │
│ │ • Subpaneles Materializados    │  │   N1 (Riesgo) → Nmax (Segura)   │ │
│ │ • Fichas con Reordenación Spr  │  │   + Foco táctil por fila        │ │
│ └────────────────────────────────┘  └─────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
```

### Lista de Tareas Concretas de Implementación
1. **Contexto global de movimiento reducido**: Envolver la raíz en `<MotionConfig reducedMotion="user">` y exponer utilidades centralizadas de parámetros de resortes Apple (`SPRING_CRITICALLY_DAMPED`, `SPRING_TACTILE`, `SPRING_ROTATE`, `SPRING_SHEET_MOMENTUM`).
2. **Slider táctil con Pointer Events**: Construir componente reutilizable de deslizador (`5–50`) con `useMotionValue`, `setPointerCapture`, cálculo de velocidad en ventana corta, proyección exponencial, *rubber-banding* en ambos extremos, soporte táctil y accesibilidad completa por teclado (`role="slider"`).
3. **Switches físicos y botones con respuesta `pointerdown`**: Sustituir checkboxes de estrategia y botón `x2` por switches físicos accesibles (`role="switch"`) con estiramiento en `pointerdown` y traslación por resorte; aplicar respuesta táctil inmediata (`whileTap` / `pointerdown`) en botones, fichas y selector de tema.
4. **Materialización simétrica de subpaneles y fichas**: Usar `AnimatePresence` + `motion.div` para abrir/cerrar `Solo x2`, `Ganancia Segura`, `Cubrir Cero` y la confirmación inline de borrado desde su control origen, y animar la entrada/salida/reordenación de fichas sin saltos bruscos.
5. **Filtros segmentados de zona interrumpibles y tabla enfocada**: Implementar indicador compartido `layoutId` con resorte amortiguado en los filtros de zona y realce táctil suave al marcar/desmarcar la fila en seguimiento.
6. **Barra superior translúcida y hoja deslizable en móvil**: Aplicar `sticky top-0` translúcido en el encabezado e integrar una hoja inferior arrastrable con Pointer Events (`10px` de histéresis vertical, `scrim` vinculado al arrastre, proyección por velocidad y *rubber-banding*) visible en pantallas `< lg` para alternar entre configurar y consultar la tabla en un solo gesto.

---

## F. Do / Don't Específicos para Calculadora Martingala Pro

### Do (Hacer)
1. **Mantener las columnas numéricas completamente inmóviles durante las interacciones**: Las animaciones de foco de fila y filtros nunca deben alterar anchos ni alineación de `IBM Plex Mono tabular-nums`.
2. **Capturar el puntero en el slider de niveles y proyectar al entero más cercano (`5–50`)**: Permitir deslizar con un solo trazo fluido desde `15` hasta `50` niveles sin saltos rígidos ni pérdidas de foco si el dedo sale verticalmente de la barra.
3. **Usar resortes críticamente amortiguados (`bounce: 0`) en filtros de zona, switches y subpaneles**: La ausencia de rebote innecesario refuerza la sensación de orden, control y calma mental sobre datos financieros/probabilísticos.
4. **Acoplar el desenfoque translúcido únicamente a la barra superior fija y la cabecera de la hoja móvil**: Permite percibir profundidad al hacer scroll por 50 niveles sin reducir el contraste de las cifras.
5. **Preservar el 100% de las rutas de teclado y movimiento reducido**: Todos los controles táctiles (slider, switches, hoja móvil, filtros) deben ser igualmente precisos con teclado y con `prefers-reduced-motion: reduce`.

### Don't (Evitar)
1. **No bloquear clics ni arrastres mientras una transición está en curso**: Si el usuario cambia rápido entre `Riesgo Extremo` y `Zona Segura`, o abre y cierra la hoja móvil a mitad de camino, debe poder revertirla en el acto.
2. **No usar rebote lúdico en filas de la tabla ni en los 4 KPIs**: El rebote exagerado sobre cifras de riesgo genera ruido visual y fatiga en sesiones prolongadas.
3. **No apilar tarjetas translúcidas sobre fondos translúcidos**: Las celdas de la tabla y las tarjetas de configuración deben permanecer sólidas para evitar pérdida de legibilidad en modo claro y oscuro.
4. **No activar el arrastre de la hoja móvil con menos de `10px` de desplazamiento vertical**: Evita interferir con el toque sobre inputs de apuesta, switches o el scroll interno del formulario.
5. **No utilizar CSS `@keyframes` para gestos manipulables ni para el indicador activo de filtros**: Los keyframes no pueden heredar velocidad ni revertirse limpiamente desde su posición visual intermedia.
