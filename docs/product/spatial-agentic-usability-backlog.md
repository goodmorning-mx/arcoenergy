# ArcoEnergy — Backlog CTO para prototipo Spatial + Agentic

- **Versión:** 0.1
- **Fecha:** 28 de diciembre de 2026 · America/Cancun
- **Estado:** propuesta CTO para lectura y priorización; criterios contables y legales conservan sus pendientes de validación.
- **Objetivo de esta entrega:** convertir el discovery disponible en un backlog coordinado para construir un prototipo frontend completo y someterlo a pruebas de usabilidad.
- **Portales incluidos:** Workspace CRM de escritorio y PWA operativa móvil.
- **Límite de implementación:** frontend y datos simulados. No conectará ni escribirá en API, base de datos, Drive, WhatsApp, banco, proveedor de firma ni biometría.

## Resumen ejecutivo

ArcoEnergy debe organizar el trabajo alrededor de **actividades que una persona necesita resolver**, y usar los módulos como espacios para completar esas actividades. El dueño ve decisiones y excepciones del negocio; el contador clasifica y revisa movimientos; coordinación prepara instalaciones; almacén controla artículos; el instalador ejecuta y registra trabajo desde la PWA; ventas y cobranza acompañan al cliente.

Spatial UI conserva una escena y navegación coherentes mientras las superficies cambian entre resumen, colección, detalle y trabajo enfocado. Agentic UI acompaña una actividad concreta: entiende una intención, prepara una propuesta, muestra sus efectos, solicita confirmación y deja visible el resultado. Los formularios siguen existiendo cuando son la forma más rápida de capturar una operación, pero se abren desde una tarea con contexto y se cierran dejando la actividad actualizada.

El prototipo se considera listo para pruebas cuando una persona puede completar sin callejones sin salida los recorridos críticos de venta, operación en campo e información financiera, y cuando Workspace y PWA muestran la misma historia simulada para cada proyecto.

## Decisiones de producto para este backlog

1. **Actividad primero:** Inicio y PWA presentan trabajo pendiente y permiten resolverlo; el menú de módulos queda como navegación secundaria.
2. **Una sola historia de proyecto:** cotización, cliente, instalación, asignaciones, materiales, gastos, documentos y cobros comparten una referencia de proyecto demostrable en ambas experiencias.
3. **Dos superficies distintas, una experiencia:** Workspace prioriza vista amplia, supervisión y revisión; PWA prioriza captura táctil, trabajo asignado y estado de sincronización.
4. **No hay CRUD como lenguaje de producto:** las acciones se nombran por su resultado: “Preparar cotización”, “Registrar compra”, “Registrar salida”, “Programar seguimiento”, “Asignar instalación”, “Corregir movimiento”.
5. **El detalle no es un formulario:** abrir un registro muestra un inspector de lectura. Editar inicia una acción contextual y enseña cambios antes de aplicarlos.
6. **Los movimientos con impacto conservan historia:** no se borra físicamente una venta, cobro, compra, gasto o movimiento de inventario; el prototipo ofrece corrección o reversa simulada y muestra qué registros relacionados cambian.
7. **El agente no se salta la revisión:** el agente prepara; la persona confirma. Una acción financiera, de inventario, asignación o documento nunca aparece como ejecutada antes de la confirmación.
8. **Los datos de demostración se identifican:** todas las cifras, personas y documentos llevan marca DEMO o se presentan como datos de prueba.

## Contrato de diseño Spatial UI + Agentic UI

Este contrato es obligatorio para los briefs que se entreguen a agentes. Complementa el [contrato Spatial vigente](../design/spatial-workspace-contract.md) y la [guía UI/UX](../design/spatial-ui-ux-agent.md); no crea un segundo sistema visual.

### D-01 · Jerarquía espacial

La interfaz siempre distingue cuatro niveles:

1. **Shell:** fondo, título de módulo, cuenta, navegación global, acceso al agente y señales de sesión/sync.
2. **Workspace:** superficie principal para la actividad actual y sus resúmenes relacionados.
3. **Entidad:** inspector de un cliente, cotización, proyecto, movimiento, cuenta o artículo existente.
4. **Workbench agentico:** conversación contextual y preview del resultado propuesto.

La persona debe poder nombrar en qué nivel está. Un inspector no cambia silenciosamente a formulario; una conversación no reemplaza la navegación ni el historial de la actividad.

### D-02 · Composición de Workspace en escritorio

- Mantener el shell inmersivo y el título del módulo en posición estable al cambiar de sección.
- Dar prioridad a una superficie de trabajo principal y usar superficies secundarias solo si ayudan a decidir o completar la misma actividad.
- Poner resumen/alertas arriba o en una columna breve; dejar listas y operaciones detalladas en una colección legible con filtros.
- Reservar margen inferior para navegación flotante; ninguna acción o fila importante queda debajo del dock.
- El agente global abre como dock lateral sin reescribir el contenido. El workbench enfocado puede repartir conversación y preview en dos columnas.
- No abrir dos superficies focales a la vez. Abrir otra reemplaza o cierra la anterior y conserva su contexto anterior.

### D-03 · Composición de PWA en móvil

Para implementación detallada y handoff, usa el [Contrato UI/UX y backlog ejecutable de PWA](./pwa-spatial-agentic-backlog.md). Las reglas siguientes se amplían allí con recorridos y aceptación por historia.


- Empezar en **Hoy** y ordenar por urgencia/fecha y luego por el siguiente paso.
- Mostrar una tarea principal por tarjeta: instalación, material o gasto. El usuario no debe tener que navegar el CRM de escritorio reducido.
- Mantener nombre/ubicación/contacto necesario, estado, próxima acción y sincronización visibles sin abrir menús secundarios.
- Usar controles grandes y alcanzables con el pulgar; el botón principal queda junto al área de trabajo, no detrás de navegación o teclado.
- La captura conserva datos al navegar atrás o perder conexión; la barra de sync explica qué está guardado y qué falta.
- El agentic workbench móvil se abre como superficie de pantalla completa o panel apilado. Chat y preview se leen en orden; el botón de confirmar sigue visible cuando el teclado está cerrado.

### D-04 · Materiales visuales

- Reutilizar los tokens, tipografía y materiales de `spatial-workspace.css`, Agenda y los módulos Spatial existentes.
- Usar fondo oscuro ambiental, superficies translúcidas de vidrio gris/verde, bordes tenues, radios amplios y acento verde para acciones activas.
- La superficie elevada se reconoce por profundidad, borde y contraste, no por un brillo que compita con los datos.
- Mantener texto principal claro y texto secundario con contraste suficiente. Estado se comunica con palabra/icono además de color.
- Evitar tarjetas blancas, bordes gruesos a todo el ancho, kickers decorativos, títulos duplicados, rótulos genéricos “IA” y repetición de secciones dentro de la tarjeta.
- Usar tablas para comparar muchas filas y superficies/tarjetas para entender una actividad; la tabla no se convierte en un formulario editable por celda sin necesidad del flujo.
- No copiar cifras, nombres ni fotografías de capturas de referencia. Fixtures propios llevan marca DEMO.

### D-05 · Tipos de superficies

| Superficie | Uso | Comportamiento requerido |
|---|---|---|
| Widget | Indicador, señal o entidad reciente | Resume y abre la misma actividad/entidad; no crea una copia editable |
| Colección | Cotizaciones, movimientos, artículos, cuentas, tareas | Buscar/filtrar/ordenar sin perder estado al abrir detalle |
| Feed | Actividad, notificaciones, historial | Cronología visible con actor, fecha, estado y destino |
| Inspector | Detalle de registro existente | Lectura prioritaria y acciones contextuales; cierre global accesible |
| Workbench | Actividad agentica | Conversación, datos faltantes, propuesta y preview vivos; confirmación explícita |

Cada módulo define qué se muestra en widget/colección y qué aparece al expandir. Expandir no cambia la identidad del registro ni reinicia filtros, selección o scroll.

### D-06 · Acción de escritura sin CRUD genérico

- **Crear:** empezar desde la actividad o entidad relacionada (“Añadir compra o gasto”, “Preparar cotización”, “Asignar instalación”). Mantener el origen y prellenar el contexto conocido.
- **Editar:** abrir un paso de corrección contextual; enseñar el valor actual y el propuesto, validar dependencias y confirmar el cambio.
- **Eliminar:** no ofrecer borrado de movimientos confirmados. Para catálogos y entidades sin efecto financiero, usar “Archivar” con explicación de impacto.
- **Corregir:** registrar una versión o reversa ligada al original, con motivo demo; el historial original sigue visible.
- **Cancelar:** distinguir “cancelar borrador” de cancelar una operación ya confirmada. Deshacer en prototipo crea un evento compensatorio si hubo efecto.
- Cada flujo tiene salida clara: guardar borrador, confirmar, cancelar o volver. Ningún modal deja al usuario encerrado.

### D-07 · Contrato visual del agente

**Entrada al agente:** recibe rol demo, módulo, entidad seleccionada, actividad actual y datos visibles. El encabezado indica ese contexto. Una entrada desde una cotización no se presenta como chat general sin contexto.

**Orden de trabajo en desktop:**

1. Conversación compacta a la izquierda: solicitud, aclaraciones, respuesta y adjunto/estado si existe.
2. Preview vivo a la derecha: propuesta legible y editable, con los campos y relaciones principales.
3. Pie de preview: validaciones, acciones impactadas y controles “Editar”, “Cancelar” y “Confirmar [acción]”.

**Orden en móvil:** conversación y preview se apilan o alternan como dos vistas etiquetadas; el resumen de propuesta permanece accesible antes de confirmar.

**Estados obligatorios de una acción agentica:**

```text
idle → asking_missing_info → preparing → proposal_ready → editing
                                       ↘ blocked/needs_permission
proposal_ready → confirmed → executing_demo → completed_demo
proposal_ready → cancelled
executing_demo → failed_demo → retry_or_edit
```

- `proposal_ready` no es un cambio aplicado; se usa un indicador y texto explícito.
- Una vista previa muestra “actual → propuesto”, entidades afectadas, total/cantidad antes y después cuando aplique, y fuente/certeza de campos sugeridos.
- El agente pregunta datos indispensables; no inventa precio, stock, vencimiento, cliente, fiscalidad, compatibilidad o identidad.
- Confirmar menciona verbo y objeto: “Registrar compra de 3 artículos”, no “Aceptar” sin contexto.
- Una acción con dinero, inventario, cobranza, asignación o documento requiere confirmación final visible.
- Cancelar descarta la propuesta y conserva la conversación; editar devuelve al campo necesario, sin vaciar otros.
- Después de ejecutar demo, mostrar resumen del resultado, folio/evento simulado, vínculos y actividad siguiente. Nunca afirmar que un mensaje, archivo o firma salió al exterior.
- Agente y controles directos usan la misma validación y producen el mismo mock event; no hay dos lógicas por pantalla.

**Referencia visual y funcional principal:** el botón **Cotizador AI** de Inicio abre el workbench modal definido en [SpatialHomeView](../../crm/src/SpatialHomeView.tsx), que contiene [AgenticQuoteView](../../crm/src/AgenticQuoteView.tsx). La captura normativa de abajo muestra ese modal abierto. “Recibo y propuesta” a la derecha representa la **actividad en curso**: al iniciar muestra el espacio preparado para la propuesta; al conversar o revisar un recibo, ese mismo espacio cambia con los datos extraídos, catálogo, paquete y condiciones. El agente vive a la izquierda y guía la tarea. El panel derecho es el artefacto operativo de esa conversación. Las otras actividades reutilizan esta gramática con su propio artefacto a la derecha (compra y líneas de artículos, cobranza y saldo, instalación y checklist, gasto y proyecto).

### Referencias visuales actuales

Capturas del frontend local de ArcoEnergy tomadas el 28 de diciembre de 2026, con datos de demostración; se incluyen para reconocer lenguaje visual y proporciones que ya existen. No se usan como especificación de datos ni como permiso para copiar personas o cifras a fixtures. El cotizador agéntico es la referencia prioritaria de distribución **agente a la izquierda + actividad viva a la derecha**.

#### Workspace · Inicio de escritorio

![Workspace actual en escritorio: inicio Spatial, resumen de cotizaciones, actividad, operaciones y navegación flotante](assets/workspace-home-current.webp)

*Captura local, 1600 × 1000. Referencia para fondo, título persistente, superficies de vidrio, widgets de actividad/operación y dock de navegación.*

#### Workspace · Modal Cotizador AI abierto desde Inicio

![Modal Cotizador AI abierto desde el botón de Inicio: conversación del agente a la izquierda, recibo y propuesta a la derecha y cotizaciones para retomar debajo](assets/workspace-agentic-quote-current.webp)

*Captura local, 1600 × 1000, tomada después de activar el botón Cotizador AI de Inicio. Esta es la referencia central de Agentic UI: el agente conversa a la izquierda, la propuesta activa vive a la derecha y las cotizaciones abiertas quedan disponibles debajo para continuar una actividad.*

#### PWA · Inicio móvil

![PWA actual en móvil: saludo, entrada al cotizador, operación asignada y navegación inferior](assets/pwa-home-current.webp)

*Captura local, 390 × 844. Referencia para operación móvil: tarea del día, cotizador a un toque, tarjeta de trabajo asignado y navegación táctil inferior.*

### D-08 · Actividades y notificaciones en movimiento

- Cada actividad tiene título orientado a tarea, estado, responsable, fecha, prioridad y una acción primaria.
- `urgente` y `vencida` no se basan solo en rojo; el texto explica causa y fecha.
- Una señal cambia al resolver su fuente; cerrar o snooze solo afecta la notificación.
- Animar únicamente entradas, cambio de estado o elevación de superficie. El movimiento nunca desplaza controles fuera del alcance ni oculta cambio de datos.
- Respetar `prefers-reduced-motion`; transiciones cortas y discretas (aprox. 160–240 ms) con alternativa sin animación.
- Un toast confirma una acción, pero el registro permanece en historial y el pendiente actualizado permanece visible.

### D-09 · Estados y accesibilidad de cada superficie

Cada vista crítica diseña y revisa: inicial/vacía, cargando, contenido, error reintentable, sin permiso, borrador sin guardar, offline/pendiente, conflicto, éxito y terminado. Los estados ocupan un espacio estable y dicen el siguiente paso.

- Usar landmarks, headings en orden, labels conectados, botones con nombre, `aria-current`, `aria-expanded` y `role=dialog` donde corresponda.
- El foco visible entra al panel abierto, vuelve a su disparador al cerrar y no queda oculto por navegación flotante.
- Escape y botón de cierre cierran superficies que correspondan; clic exterior no descarta una propuesta sin advertencia.
- Contraste y significado no dependen solo de blur, color o animación.
- A 1440, 1024, 768, 390 y 360 px, contenido, tablas y chat no generan overflow horizontal; tablas densas scrollan dentro de su colección.

### D-10 · Puerta de aprobación visual

Un brief de agente solo se acepta para integración si incluye una captura/revisión desktop y móvil y puede responder sí a esto:

1. ¿El usuario sabe qué actividad y entidad está trabajando?
2. ¿Ve responsable, estado, siguiente paso y efecto antes de confirmar?
3. ¿Puede volver al contexto sin perder filtro, scroll o datos introducidos?
4. ¿La pantalla separa datos, acción directa y propuesta del agente?
5. ¿La PWA se siente táctil y enfocada, y no como el CRM encogido?
6. ¿Avisos, carga, error, offline y éxito se entienden sin explicarlos en voz alta?
7. ¿Se conserva el lenguaje visual Spatial actual sin crear otro shell o modal genérico?

Un “no” bloquea el paquete para usabilidad; el integrador lo devuelve con el estado concreto y una captura marcada.

## Alcance del prototipo

### Incluido

- Experiencias Workspace y PWA con perfiles simulados de rol.
- Actividades, historial, avisos, pendientes, estados vacíos, carga, error, conflicto y éxito con datos de demostración.
- Interacciones completas en memoria/persistencia local de prototipo: crear, editar, archivar, corregir, confirmar, cancelar, buscar, filtrar, asignar, marcar revisado, programar y volver.
- Modelo mock compartido por ambas aplicaciones; actualización entre pestañas del mismo navegador/origen y simulación controlable de cola offline/sincronización.
- Panel agentico contextual con respuestas y propuestas simuladas y deterministas.
- Flujos simulados de PDF/Drive, WhatsApp, INE, contrato, pagaré, firma, validación facial, recordatorios y captura documental.
- Modo de revisión para cambiar entre perfiles de prueba sin crear usuarios reales.

### Fuera del prototipo

- Cambios de API, base de datos, autenticación productiva o permisos de servidor.
- Sincronización real entre teléfonos o computadoras diferentes.
- Envíos reales de WhatsApp, correo, notificaciones push o mensajes a clientes.
- Carga, respaldo o retención real de documentos en Google Drive.
- Firma electrónica, revisión facial, extracción de INE o decisión de identidad real.
- Conexión con bancos, importación bancaria, pólizas productivas o cálculo fiscal autoritativo.
- Cotización automática a partir de recibos PDF como flujo de primera entrega; es una capacidad avanzada ya identificada como posterior.

## Usuarios y trabajos que vienen a resolver

Los perfiles de este prototipo sirven para probar jerarquía e información. No aprueban una matriz de autorización productiva.

| Perfil de prueba | Necesita conseguir | Su inicio debe priorizar | Límites de información en la prueba |
|---|---|---|---|
| Dueño / administrador | Entender situación y excepciones; revisar decisiones comerciales y operación | Saldos, cartera, tarjetas, inventario, gasto, IVA pendiente de definición, cotizaciones y alertas | Puede cambiar perfil en el prototipo; el modelo real de permisos queda pendiente |
| Ventas / seguimiento | Crear una propuesta, compartirla y recordar el siguiente contacto | Clientes, cotizaciones, comentarios, agenda y actividad vencida | Sin edición de saldos contables |
| Contador / cuentas | Clasificar movimientos, entender cuentas, revisar cartera/deudas y consultar resultados | Bandeja de movimientos, cuentas débito/crédito, clientes que deben, pagos próximos y reportes | Fórmulas e IVA se presentan como definición pendiente cuando no estén aprobados |
| Coordinador de operaciones | Preparar instalaciones y dar contexto al equipo de campo | Trabajos sin asignar, fecha/lugar, materiales por preparar y faltantes | Solo datos del cliente necesarios para coordinar |
| Encargado de almacén | Recibir compras, registrar salidas y entender el stock | Entradas por artículo, salidas, existencia, alertas, kardex y devoluciones | Costos visibles solo en el perfil cuya política de prueba los permite |
| Instalador | Saber qué sigue, con quién y qué materiales necesita; cerrar la visita | Agenda asignada, datos necesarios, stock, consumo, devolución, gasto e historial | Solo instalaciones asignadas y datos mínimos de contacto/ubicación |
| Encargado de cobranza | Saber quién paga, cuándo, cuánto y qué seguimiento falta | Próximos pagos, pagos de hoy, atrasos y actividad de contacto | Mensajes se marcan como preparados/abiertos; nunca como enviados si no hay envío real |

## Mapa de navegación propuesto

### Workspace

- **Inicio:** panorama del rol, actividades prioritarias, señales que requieren decisión y accesos contextuales.
- **Cotizaciones:** configurar paquetes, preparar propuesta, revisar detalle, generar preview PDF y abrir seguimiento.
- **Clientes:** ficha/inspector, cotizaciones y proyectos relacionados, bitácora y próximo contacto.
- **Cobranza:** cartera, calendario, pagos, deuda y actividad de recordatorio.
- **Añadir compra o gasto:** acción común que decide entre compra para inventario y gasto operativo.
- **Almacén:** disponibilidad, entradas, botón “Registrar salida”, alertas y actividad reciente.
- **Cuentas y movimientos:** cuentas débito/crédito, clasificación de movimientos, pagos de tarjeta y reportes.
- **Proyectos e instalaciones:** línea de tiempo del proyecto, asignación, material, gastos y evidencia.
- **Actividad:** bandeja unificada con filtros por persona, prioridad, fecha, módulo y relación.

El menú mantiene el título y la navegación global del shell Spatial. Las vistas densas pueden usar tablas; las decisiones y señales usan superficies espaciales. Ningún módulo crea una segunda navegación global.

### PWA

- **Hoy:** agenda y tareas del usuario, avisos relevantes y estado de sincronización.
- **Instalaciones:** asignadas, información mínima de cliente, ubicación, fecha y estado.
- **Materiales:** revisar disponibilidad, reportar faltante, registrar consumo, devolución o daño.
- **Gastos:** gasto de campo o viático con proyecto y titular (persona/compañía) visible.
- **Historial:** instalaciones y operaciones propias, con cambios y sincronización.

## Modelo compartido de actividad y sincronización simulada

La implementación de agentes debe partir de un mock store único, en vez de crear fixtures independientes por pantalla. Los campos son un contrato de UI para el prototipo, no un cambio de esquema de API.

### Actividad

```text
Activity
- id, kind, title, summary
- status: new | ready | in_progress | waiting | done | dismissed
- priority: urgent | high | normal | low
- dueAt?, createdAt, updatedAt
- assigneeId?, visibleToRoles[]
- customerId?, quoteId?, projectId?, installationId?, accountId?
- source: user | agent | system
- nextActionLabel?, lastEventId
```

Toda actividad permite entender **qué pasó, qué falta, quién lo tiene y qué acción sigue**. `dismissed` oculta una notificación; no elimina el registro fuente ni cancela una obligación.

### Entidades de demostración

- Personas/roles, clientes y bitácora.
- Paquetes solares, cotizaciones, condiciones de pago y documentos.
- Proyectos/instalaciones, asignaciones, calendario y evidencias.
- Artículos, existencias, compras/entradas, salidas, consumos, devoluciones y alertas.
- Gastos operativos y de proyecto.
- Cuentas de débito/efectivo y tarjetas de crédito con campos UI separados para disponible, usado, MSI y fecha de pago.
- Movimientos clasificados, cobranza/cuentas por cobrar y cuentas por pagar.
- Avisos, proposals del agente, confirmaciones y eventos de auditoría de la demo.

### Eventos de interfaz

Como mínimo, los módulos producen eventos de demostración que las otras pantallas consumen:

```text
quote.created | quote.shared_preview | quote.accepted
followup.scheduled | followup.due | followup.completed
contract.prepared | contract.signature_demo_completed | contract.paper_required
installation.assigned | installation.materials_checked | installation.shortage_found
inventory.purchase_received | inventory.exit_recorded | inventory.consumption_recorded
inventory.return_recorded | inventory.low_stock
expense.created | expense.reviewed
account.movement_added | account.movement_classified | account.transfer_matched
receivable.payment_recorded | receivable.due_soon | receivable.overdue
agent.proposal_ready | agent.action_confirmed | agent.action_cancelled
sync.queued | sync.syncing | sync.synced | sync.conflict | sync.failed
```

Los cambios se guardan en un repositorio local de prototipo compartido y se comunican entre pestañas abiertas. La PWA dispone de una cola simulable con estados **Guardado en este dispositivo → Pendiente de sincronizar → Sincronizado** o **Revisar conflicto**. Un rótulo fijo identifica que son datos de prueba. El test no debe dar a entender que dos dispositivos reales ya se están sincronizando.

## Backlog priorizado

### Convenciones

- **P0:** indispensable para que el recorrido de usabilidad de primera entrega sea completo.
- **P1:** mejora de valor alto para la segunda ronda; se incorpora si no rompe los recorridos P0.
- **P2:** investigación, integración real o capacidad avanzada fuera de esta prueba.
- Criterios de aceptación describen comportamiento visible en frontend y datos DEMO.
- Cada historia puede ser implementada por un agente en un brief posterior; el ID de backlog se conserva en ese `.md`.

### Epic E0 — Base del prototipo integrado

**Resultado:** Workspace y PWA muestran la misma historia demo sin backend productivo.

- **E0-01 · Mock store compartido (P0).** Como equipo de producto, quiero que las dos apps lean y cambien entidades demo compartidas para seguir una actividad entre oficina y campo.
  - Aceptación: crear/actualizar en una app se refleja en la otra al navegar o recibir evento entre pestañas; reiniciar el prototipo permite reiniciar o conservar la demo mediante una acción visible; ninguna mutación llama API de negocio.
- **E0-02 · Semillas narrativas (P0).** Como participante, quiero datos consistentes y reconocibles para completar escenarios.
  - Aceptación: clientes, paquetes, proyectos, artículos, cuentas y actividades enlazan por IDs estables; toda cifra/persona demo se identifica como DEMO; existen fixtures de normalidad, atraso, stock bajo y conflicto.
- **E0-03 · Perfil de prueba (P0).** Como moderador, quiero cambiar rol y viewport durante pruebas.
  - Aceptación: cambiar perfil conserva los datos compartidos, actualiza Inicio/acciones visibles y muestra que el perfil es de simulación; no afirma ser autorización real.
- **E0-04 · Estado global de demo (P0).** Como participante, quiero saber si estoy viendo datos simulados y qué dispositivo/estado estoy simulando.
  - Aceptación: banner/menú discreto DEMO; control de reset; ningún botón simulado reporta éxito externo.

### Epic E1 — Shell Spatial y navegación por rol

**Resultado:** una escena persistente y consistente en CRM; experiencia móvil nativa en PWA.

- **E1-01 · Shell Spatial común (P0).** Como usuario de Workspace, quiero mantener título, fondo, cuenta, agente y navegación al cambiar de actividad.
  - Aceptación: título no salta entre módulos; el shell conserva scroll/estado cuando una entidad se abre; una única superficie focal captura interacción.
- **E1-02 · Navegación orientada a tareas (P0).** Como usuario, quiero llegar a las áreas que puedo usar con etiquetas directas.
  - Aceptación: menú refleja el perfil demo; Inicio y Actividad son accesibles desde cualquier módulo; rutas directas muestran estado y destino correctos.
- **E1-03 · PWA personal (P0).** Como instalador, quiero una app que abra en “Hoy” y priorice mi trabajo.
  - Aceptación: viewport móvil sin overflow horizontal; tarjetas de asignación, prioridad y siguiente paso; acciones táctiles accesibles y persistentes.
- **E1-04 · Controles de superficie (P1).** Como usuario, quiero expandir resumen y enfocar tarea sin perder contexto.
  - Aceptación: widget/expandido/foco/cerrado conserva filtros y entidad; Escape/cerrar devuelve al mismo lugar; móvil usa pantalla disponible sin navegación duplicada.

### Epic E2 — Inicio y bandeja de actividades

**Resultado:** Inicio contesta qué requiere atención ahora y lleva a la resolución.

- **E2-01 · Inicio por perfil (P0).** Como dueño, contador, coordinador o instalador, quiero ver el resumen relevante a mi trabajo.
  - Aceptación: contenido y orden cambian por rol demo; cada cifra explica periodo/origen DEMO; cada bloque navega a registros que lo componen.
- **E2-02 · Feed accionable (P0).** Como usuario, quiero ver pendientes y cambios recientes en una lista manejable.
  - Aceptación: filtros por vencido/hoy/próximo, rol, prioridad y proyecto; cada fila tiene contexto, responsable, fecha y acción; volver del detalle conserva filtros/scroll.
- **E2-03 · Estados de actividad (P0).** Como usuario, quiero mover trabajo entre estados y entender qué significa cada uno.
  - Aceptación: nuevo, listo, en curso, esperando, terminado y descartado se distinguen con texto e icono; cambio registra quién/ cuándo en historial demo; descartar una notificación no cancela la operación.
- **E2-04 · Señales que saltan (P0).** Como dueño/operador, quiero detectar excepciones sin buscar entre módulos.
  - Aceptación: overdue, falta de material, pago próximo, gasto pendiente de revisar y actividad sin responsable aparecen con prioridad, motivo y enlace a resolver; al resolverse, la señal desaparece o cambia de estado.
- **E2-05 · Resumen financiero del dueño (P0).** Como dueño, quiero revisar liquidez, cartera, tarjetas, almacén, gasto e IVA.
  - Aceptación: muestra saldos de cuentas débito/efectivo; clientes que deben; tarjetas con disponible/usado/MSI y fecha de pago; stock disponible/valor mostrado como demo; gasto de almacén y operación; IVA trasladado cobrado e IVA acreditable con definición/estado visible. Cada métrica abre su detalle y filtro correspondiente.
  - Regla: para IVA el prototipo no inventa fórmula aprobada; etiqueta la visualización “criterio contable por validar” hasta que el stakeholder defina cálculo y datos requeridos.
- **E2-06 · Inicio de contador (P0).** Como contador, quiero llegar directamente a clasificar movimientos y revisar cuentas/resultados.
  - Aceptación: muestra movimientos pendientes, saldos de cuenta/tarjeta, cartera y deudas a pagar; los estados financieros demo indican fecha de corte y pueden abrir componentes de cifra.
- **E2-07 · Inicio de operaciones y almacén (P0).** Como coordinador/encargado, quiero priorizar asignaciones, faltantes y movimientos.
  - Aceptación: trabajos sin asignar, instalaciones próximas, pedidos/consumos por revisar y artículos bajos enlazan a su resolución.

### Epic E3 — Cotizador y seguimiento comercial

**Resultado:** una propuesta recorre desde selección de paquete hasta seguimiento y aceptación.

- **E3-01 · Configurar paquetes (P0).** Como administrador, quiero editar catálogo aprobado de 4 a 20 paneles.
  - Aceptación: cantidad, precio, marca, potencia, estructura, inversores permitidos y pagos configurables; validación de campos; cambios afectan cotizaciones nuevas, no reescriben una propuesta existente.
- **E3-02 · Preparar cotización guiada (P0).** Como vendedor, quiero completar cliente, lugar, paneles, inversor y forma de pago en pocos pasos.
  - Aceptación: opciones válidas dependen del paquete; resumen actualiza total/condiciones demo; volver entre pasos conserva entradas; errores se explican al lado del dato.
- **E3-03 · Cotización con agente (P0).** Como vendedor, quiero describir la solicitud y que el agente prepare la misma cotización guiada.
  - Aceptación: agente pregunta solo por datos faltantes, usa catálogo DEMO, presenta preview de cliente/ubicación/paquete/precio/pagos y permite editar antes de confirmar; no inventa precio ni compatibilidad.
- **E3-04 · Folio y preview documental (P0).** Como vendedor, quiero revisar PDF/folio antes de compartir.
  - Aceptación: folio demo único, preview visual coherente con la propuesta, estado borrador/lista/compartida y botón simulado “Preparar mensaje de WhatsApp”; se indica que no hay envío real.
- **E3-05 · Compartir y dejar siguiente paso (P0).** Como vendedor, quiero cerrar una cotización dejando registro y seguimiento.
  - Aceptación: confirmar compartir registra evento “preparado/abierto en demo”; se ofrece programar 3, 7, 15, 30 días o fecha libre; el usuario siempre puede volver a editar fecha y responsable.
- **E3-06 · Recibo CFE PDF (P2).** Como vendedor, quiero que el modo avanzado calcule una propuesta desde recibo.
  - Aceptación futura: carga y extracción deben mostrar campos, incertidumbre y aprobación humana antes de usar cálculo; no forma parte del recorrido P0 ni promete fórmula aún no aprobada.

### Epic E4 — Cliente, bitácora y seguimiento

**Resultado:** comentarios de cliente se transforman en un siguiente paso claro.

- **E4-01 · Inspector de cliente (P0).** Como ventas, quiero entender relación con cotizaciones, proyecto, contacto y seguimientos.
  - Aceptación: datos de lectura agrupados por importancia; historial cronológico; acciones disponibles según contexto; cierre de inspector no pierde lista/filtros.
- **E4-02 · Nota de bitácora (P0).** Como vendedor, quiero registrar comentario y resultado de contacto.
  - Aceptación: nota guarda autor/fecha/relación demo y aparece de inmediato en inspector y actividad.
- **E4-03 · Programar seguimiento (P0).** Como vendedor, quiero fijar fecha o intervalo tras revisar reacción del cliente.
  - Aceptación: presets 3/7/15/30 días y fecha libre; actividad tiene responsable/cliente/cotización; cambiar fecha conserva historia previa.
- **E4-04 · Agente de seguimiento (P0).** Como vendedor, quiero que el agente resuma notas y proponga siguiente contacto.
  - Aceptación: muestra fuente breve, sugerencia de fecha y borrador de mensaje; confirma por separado fecha y mensaje; no se presenta mensaje como enviado.

### Epic E5 — Aceptación y documentos de venta

**Resultado:** aceptación abre una tarea de formalización con estado visible.

- **E5-01 · Aceptar propuesta y crear proyecto demo (P0).** Como ventas, quiero convertir propuesta aceptada en proyecto sin recapturar datos.
  - Aceptación: cliente, paquete, monto y ubicación se conservan; se crea folio demo de proyecto y actividad de formalización/instalación; cotización queda en aceptada.
- **E5-02 · Lista de documentos (P0).** Como administración, quiero ver documentos requeridos para contado/financiamiento.
  - Aceptación: titular siempre; responsable solidario solo en financiamiento; estados pendiente/recibido/revisión demo/listo; no se guardan imágenes reales.
- **E5-03 · Contrato y pagaré preview (P1).** Como administración, quiero simular generación a partir de paquete y datos demo.
  - Aceptación: preview aclara datos faltantes, plantilla simulada y modo contado/financiado; confirmar solo crea un artefacto demo.
- **E5-04 · Firma digital/facial o papel (P2).** Como cliente/equipo, quiero ver la bifurcación futura.
  - Aceptación futura: pasos identificados como simulación; alternativa “continuar en físico”; proveedor/consentimiento/legalidad se resuelven antes de implementación real.

### Epic E6 — Despacho de instalaciones en Workspace y PWA

**Resultado:** una asignación hecha en escritorio aparece como trabajo personal en móvil.

- **E6-01 · Preparar asignación (P0).** Como coordinador, quiero elegir instalación, fecha/equipo y responsable.
  - Aceptación: el contexto de proyecto se conserva; el usuario revisa contacto y ubicación necesarios; asignar genera actividad en PWA demo y evento de notificación.
- **E6-02 · Recibir trabajo en PWA (P0).** Como instalador, quiero identificar instalación, cuándo, dónde y qué cliente atender.
  - Aceptación: muestra datos mínimos de contacto/domicilio y materiales requeridos; acciones de aceptar/revisar agenda se ven en flujo; usuario no ve instalaciones ajenas en su perfil de prueba.
- **E6-03 · Ver agenda e historial (P0).** Como instalador, quiero encontrar pendientes, próximos y terminados.
  - Aceptación: orden por fecha/prioridad; abrir actividad conserva posición; historial indica cambios, actor y fecha demo.
- **E6-04 · Aviso de asignación (P0).** Como instalador, quiero enterarme de una nueva instalación.
  - Aceptación: notificación in-app y contador/estado de lectura simulados; tap lleva a la instalación asignada; entrega push real fuera del alcance.

### Epic E7 — Materiales, entradas y salidas

**Resultado:** el almacén distingue recepción de compra, salida, consumo, devolución y faltante.

- **E7-01 · Inventario de lectura rápida (P0).** Como almacén/instalador, quiero ver existencia y disponibilidad por artículo.
  - Aceptación: hasta ~15 artículos comunes caben en vista táctil; búsqueda/categoría y estados disponible/bajo/agotado; stock reservado y disponible se distinguen si la fixture los usa.
- **E7-02 · Registrar compra/entrada por artículo (P0).** Como almacén, quiero recibir compra con uno o varios artículos.
  - Aceptación: ruta desde “Añadir compra o gasto” → “Compra para inventario”; cada renglón tiene producto/cantidad/costo demo; proveedor/factura y forma de pago se presentan como relaciones editables; confirmar agrega entrada a historial y recalcula demo.
- **E7-03 · Registrar salida (P0).** Como encargado, quiero sacar materiales para una instalación/proyecto.
  - Aceptación: artículo/cantidad/folio/proyecto/responsable; disponibilidad antes de confirmar; falta de stock bloquea o ofrece registrar faltante, nunca inventa stock.
- **E7-04 · Revisar materiales en PWA (P0).** Como instalador, quiero comprobar si la orden está lista.
  - Aceptación: checklist por artículo con disponible/requerido/faltante; comunicar faltante genera actividad al coordinador y no marca la tarea lista.
- **E7-05 · Registrar consumo al final del trabajo (P0).** Como instalador, quiero apuntar cantidades usadas de forma táctil.
  - Aceptación: selección de pocos artículos, controles +/−, total visible y vínculo a instalación; preview refleja consumo y costo demo antes de confirmar.
- **E7-06 · Devolver o reportar dañado (P0).** Como instalador/almacén, quiero distinguir sobrante reutilizable y material dañado.
  - Aceptación: registro enlaza a salida/instalación; reusable repone stock demo y daño no entra como disponible; historial conserva ambos movimientos.
- **E7-07 · Alerta de nivel bajo (P0).** Como almacén, quiero enterarme de stock bajo/agotado y resolverlo.
  - Aceptación: alerta usa mínimo fixture, muestra cantidad y acceso a entrada/compra; al cambiar demo stock se recalcula; no se duplican alertas activas por el mismo umbral.
- **E7-08 · Kardex e inspector de artículo (P1).** Como almacén, quiero reconstruir saldo y movimientos.
  - Aceptación: cronología filtrable por periodo, tipo y proyecto; cada renglón abre el registro fuente; ajuste/corrección no borra historial.

### Epic E8 — Acción común Añadir compra o gasto

**Resultado:** una entrada simple y compartida distribuye los datos a inventario, proyecto, cuenta y bandeja contable demo.

- **E8-01 · Punto de entrada común (P0).** Como dueño/contador/almacén, quiero acceder a “Añadir compra o gasto” desde Inicio y Almacén.
  - Aceptación: selector inicial ofrece “Compra para inventario” y “Gasto de operación”; conserva el origen de navegación y contexto del proyecto/cuenta cuando existe.
- **E8-02 · Compra para inventario (P0).** Como almacén, quiero capturar líneas por artículo, no un gasto genérico.
  - Aceptación: una compra admite varias líneas; total demo se actualiza; factura/proveedor/forma de pago se vinculan; confirmación produce entrada y movimiento pendiente de clasificación si aplica.
- **E8-03 · Gasto operativo (P0).** Como contador u operador, quiero capturar subcategoría, descripción, proyecto y referencia de factura.
  - Aceptación: permite gasto sin proyecto y exige proyecto solo cuando se marca directo; titular persona/compañía está visible; la fuente de pago/cuenta se selecciona en demo.
- **E8-04 · Gasto de campo en PWA (P0).** Como instalador, quiero capturar gasto/viático con pocos pasos.
  - Aceptación: cantidad, tipo/subcategoría, proyecto asignado y titular persona/compañía; comprobante mock opcional; guardar offline produce pendiente de sync, no gasto real.
- **E8-05 · Comprobante simulado (P1).** Como contador, quiero revisar vínculo de factura/recibo.
  - Aceptación: se puede elegir fixture o estado “por adjuntar”; preview no contiene una subida real; la actividad muestra el documento asociado.

### Epic E9 — Cuentas, tarjetas, movimientos y cobranza

**Resultado:** el contador puede contar una historia financiera sin duplicar transferencias como ingreso/gasto.

- **E9-01 · Saldos por cuenta (P0).** Como dueño/contador, quiero separar efectivo, débito y crédito.
  - Aceptación: débito/efectivo presenta saldo disponible; crédito presenta disponible, usado, MSI y fechas de pago; cada saldo lleva fecha de actualización demo y abre movimientos.
- **E9-02 · Bandeja de movimientos (P0).** Como contador, quiero registrar y clasificar movimientos de distintas tarjetas/cuentas.
  - Aceptación: fila muestra fecha, importe, cuenta/tarjeta, contraparte y categoría pendiente; filtros por fuente/tipo/periodo; clasificación y corrección conservan evento previo.
- **E9-03 · Ingreso por cobranza (P0).** Como encargado de cuentas, quiero ligar pago a cliente/cuenta por cobrar y cuenta receptora.
  - Aceptación: monto, fecha, medio de pago y deuda quedan visibles; el saldo de cliente y cuenta cambia en mock store; pago parcial se distingue de liquidación.
- **E9-04 · Ingreso personal/bonificación/otro e interés (P0).** Como contador, quiero separarlos de cobranza y venta operativa.
  - Aceptación: categorías independientes; ingreso personal se identifica como personal; interés de préstamo no se mezcla con cobro de principal en el modelo demo.
- **E9-05 · Traspaso entre cuentas (P0).** Como contador, quiero reflejar origen y destino sin modificar ingreso/gasto del periodo.
  - Aceptación: se crea un par de movimientos enlazados; el total consolidado no aumenta ni disminuye; estado “pendiente de emparejar” se puede resolver con preview.
- **E9-06 · Pago de tarjeta como traspaso (P0).** Como contador, quiero pagar tarjeta sin duplicar el gasto que originó la deuda.
  - Aceptación: reduce saldo de cuenta de origen y deuda de tarjeta; aparece como traspaso entre activo y pasivo en resumen demo; P&L no agrega un segundo gasto.
- **E9-07 · Gastos de operación por categoría (P0).** Como contador, quiero separar operación, inventario, financiero y personal/otros.
  - Aceptación: subcategoría, descripción, fecha, cuenta/medio, proyecto/ref factura; la categoría determina la vista resumen demo, no una póliza real.
- **E9-08 · Cartera y calendario (P0).** Como cobranza, quiero ver cliente, monto pendiente, método y fecha.
  - Aceptación: estados próximo/hoy/atrasado/pagado; filtros por fecha/responsable; apertura de cliente muestra cargos, pagos y saldo demo.
- **E9-09 · Mensaje de cobro predefinido (P0).** Como encargado de cuentas, quiero preparar aviso próximo/hoy/atrasado con un clic.
  - Aceptación: preview de cliente, fecha, saldo y texto; confirmar marca “mensaje preparado” y agrega actividad; jamás dice “enviado” sin integración real.
- **E9-10 · Deudas por pagar/proveedores y tarjetas (P1).** Como dueño/contador, quiero revisar obligaciones próximas.
  - Aceptación: lista importe, vencimiento, fuente y estado demo; puede producir actividad “revisar pago”; las cuentas por pagar no se confunden con MSI.

### Epic E10 — Reportes y claridad contable

**Resultado:** cada cifra de dashboard se puede explicar y abrir hasta los registros que la forman.

- **E10-01 · Drill-down de métricas (P0).** Como dueño/contador, quiero saber de dónde viene cada saldo.
  - Aceptación: tocar una métrica aplica periodo/filtro correcto y lista componentes demo; se ve fecha de corte y unidad.
- **E10-02 · Estado de situación/resultados/flujo demo (P1).** Como contador, quiero recorrer los reportes principales.
  - Aceptación: balance, resultados y flujo distinguen periodo/corte, ingresos, costos, gastos, financiación y transferencias; reportes se etiquetan DEMO y no hacen afirmación fiscal.
- **E10-03 · Indicadores de IVA (P0 con regla pendiente).** Como dueño/contador, quiero revisar IVA trasladado cobrado y acreditable conforme a su criterio.
  - Aceptación: mostrar importe demo, periodo, base/fuente y estado de criterio; si falta definición, mostrar “por validar” y no afirmar saldo fiscal calculado.
- **E10-04 · Costeo por proyecto (P1).** Como dueño, quiero ver ingresos, materiales, gastos directos y resultado preliminar.
  - Aceptación: resumen abre consumos/gastos/cobros fuente; devolución reutilizable se distingue de merma; fórmula queda “preliminar por validar” mientras contabilidad no cierre reglas.

### Epic E11 — Agentic UI contextual

**Resultado:** el agente convierte intención en acciones entendibles y controlables.

- **E11-01 · Panel agente persistente (P0).** Como usuario, quiero abrir agente desde cualquier actividad y mantener contexto.
  - Aceptación: el panel nombra módulo, entidad y rol actual; abrir/cerrar no pierde el registro seleccionado ni la conversación de prototipo.
- **E11-02 · Entender solicitud y pedir faltantes (P0).** Como usuario, quiero dar una instrucción natural sin llenar un formulario entero.
  - Aceptación: el agente pregunta por datos indispensables; puede rellenar un formulario, pero deja editables campos extraídos/sugeridos; no crea entidades mientras aclara.
- **E11-03 · Preview de cambios (P0).** Como usuario, quiero ver qué registros y métricas cambiarían.
  - Aceptación: muestra antes/después, relaciones afectadas, avisos de validación y fuente del dato; opción editar, cancelar o confirmar.
- **E11-04 · Confirmación visible (P0).** Como usuario, quiero confirmar específicamente la operación que se ejecutará.
  - Aceptación: botón indica acción y alcance; ningún click previo equivale a confirmar; se requiere confirmación para operación financiera/inventario/documento/asignación.
- **E11-05 · Resultado y auditoría (P0).** Como usuario, quiero ver qué pasó y volver al trabajo.
  - Aceptación: éxito agrega registro a actividad y enseña vínculos; error conserva borrador; cualquier acción se puede revisar en historial DEMO.
- **E11-06 · Corregir sin borrar (P0).** Como contador/almacén, quiero entender y probar una corrección compensatoria.
  - Aceptación: el agente identifica relaciones y presenta evento original + cambio; historial no desaparece; confirmación produce una reversa/demo nueva.
- **E11-07 · Acciones de dominio (P0).** Como vendedor/contador/instalador, quiero usar instrucciones congruentes con mis tareas.
  - Aceptación: fixtures de frase para cotizar, programar seguimiento, registrar compra/gasto, transferir, cobrar, asignar instalación, reportar faltante y registrar consumo; el agente muestra datos faltantes y preview.
- **E11-08 · Permisos del agente simulados (P0).** Como participante, quiero que agente respete el perfil.
  - Aceptación: herramienta no disponible aparece bloqueada con explicación; el agente no ofrece acciones fuera del perfil de prueba; el documento advierte que esto no sustituye autorización backend.

### Epic E12 — Avisos, historial y sync visible

**Resultado:** los cambios cruzan superficies y las personas saben qué se guardó.

- **E12-01 · Centro de avisos (P0).** Como usuario, quiero ver nuevas asignaciones, seguimientos, pagos, faltantes y revisiones.
  - Aceptación: agrupa por hoy/próximo/atrasado; marca leído/no leído; cada aviso enlaza a tarea; preferencia de rol/fixture se respeta.
- **E12-02 · Avisos con acción (P0).** Como usuario, quiero resolver o delegar un aviso desde su contexto.
  - Aceptación: acciones compatibles como abrir, asignar, snooze, marcar revisado y registrar respuesta; cada una actualiza actividad compartida.
- **E12-03 · Cola PWA (P0).** Como instalador, quiero entender qué captura está guardada localmente y pendiente.
  - Aceptación: toggle de demo offline; acciones se encolan con hora/ID; al reconectar simulado se sincronizan o muestran conflicto; reintentar no duplica operación.
- **E12-04 · Vista de historia (P0).** Como cualquier perfil, quiero seguir los eventos de una cotización/proyecto/cuenta.
  - Aceptación: cronología unificada por entidad con actor, acción, origen, hora y estado; datos de otros perfiles respetan filtro demo.
- **E12-05 · Conflictos entendibles (P1).** Como usuario, quiero resolver dos cambios incompatibles.
  - Aceptación: conflicto muestra versión local/remota simulada, campo en disputa y acción de conservar/revisar; ninguna versión se sobrescribe sin elección.

### Epic E13 — Accesibilidad, visual QA y usability testing

**Resultado:** el prototipo se puede probar con una guía, evidencia y criterios medibles.

- **E13-01 · Estados completos (P0).** Como participante, quiero ver carga, vacío, error, éxito, bloqueado y offline con claridad.
  - Aceptación: cada vista crítica define todos los estados; el layout no salta; existe retry o siguiente paso explícito.
- **E13-02 · Calidad visual Spatial (P0).** Como usuario, quiero jerarquía clara y superficies coherentes sin perder datos.
  - Aceptación: fondo/título/navegación persistentes; vidrio oscuro legible; sin encabezados redundantes; acciones en superficies consistentes; mobile adaptativo y reduced-motion.
- **E13-03 · Accesibilidad (P0).** Como usuario de teclado/lector/touch, quiero operar las actividades.
  - Aceptación: controles semánticos y nombrados, foco visible, diálogo accesible, teclado, targets táctiles y contraste revisados.
- **E13-04 · Kit de sesiones de prueba (P0).** Como moderador, quiero ejecutar sesiones repetibles por rol.
  - Aceptación: guion por escenario, perfil/fixture, tareas neutrales, hoja de observación, resultados de tarea, errores, citas y severidad; no sugerir respuesta al participante.
- **E13-05 · Instrumentación de prototipo (P1).** Como equipo, quiero comparar recorridos sin enviar telemetría real.
  - Aceptación: eventos de prueba locales y reiniciables; medición de duración, abandonos y errores; no contiene PII real ni se envía a servidor.

## Recorridos P0 para la primera ronda de usabilidad

La primera ronda no comienza hasta que los cinco recorridos pueden completarse sin intervención del desarrollador. Se prueban con datos DEMO y perfiles representativos.

### T1 — Dueño: cotización a siguiente paso

1. Cambiar a perfil Dueño/Ventas y encontrar una solicitud de cotización.
2. Preparar paquete, ubicación, inversor y forma de pago con formulario o agente.
3. Revisar condiciones, corregir un campo y confirmar.
4. Abrir preview de folio/PDF y preparar compartir por WhatsApp demo.
5. Programar seguimiento y comprobar que aparece en Inicio/Actividad.

**Éxito:** persona identifica el total/condición, sabe qué se preparó y encuentra cuándo debe volver a contactar.

### T2 — Coordinador e instalador: asignar y completar instalación

1. Asignar proyecto a instalador y fecha.
2. Cambiar a PWA/perfil Instalador y encontrar aviso/trabajo.
3. Revisar contacto, agenda y material; señalar un faltante.
4. Ver el faltante en Workspace y registrar una compra demo desde almacén.
5. Volver a PWA, registrar consumo, una devolución reutilizable y un artículo dañado.
6. Confirmar actividad/historial y estado de sync.

**Éxito:** nadie confunde asignado, reservado, entregado, consumido, devuelto y dañado; cada cambio aparece en la otra experiencia demo.

### T3 — Instalador: gasto a proyecto

1. Abrir instalación propia en PWA.
2. Registrar viático, asociar proyecto y seleccionar titular persona/compañía.
3. Simular offline, guardar y salir a otra sección.
4. Reconectar, revisar estado, sincronizar demo y ver gasto en proyecto/actividad.

**Éxito:** persona distingue guardado local de sincronizado y sabe a qué proyecto y titular quedó asociado.

### T4 — Contador: movimiento, compra y tarjeta

1. Clasificar un movimiento de entrada como cobranza, traspaso, personal/bonificación/otro o interés.
2. Añadir compra para inventario con más de un artículo y forma de pago de tarjeta.
3. Ver entrada en almacén, efecto demo en tarjeta y gasto/activo asociado sin duplicar gasto.
4. Registrar pago de tarjeta como traspaso desde banco.
5. Revisar próximos vencimientos y apertura de una métrica del dashboard.

**Éxito:** contador diferencia compra de gasto, activo de pasivo, ingreso externo de traspaso y cargo original de pago de tarjeta.

### T5 — Cobranza y recordatorio

1. Encontrar cliente con saldo y vencimiento próximo.
2. Revisar cargos/pagos y registrar abono de prueba en una cuenta.
3. Preparar mensaje próximo/hoy/atrasado y revisar su contenido.
4. Confirmar “preparar mensaje” y revisar la bitácora.

**Éxito:** saldo restante, fecha y estado quedan claros; la UI no afirma que WhatsApp entregó el mensaje.

## Instrumentación de investigación

Por cada tarea guardar solo en la hoja de observación del estudio:

- completada sin ayuda / con ayuda / no completada;
- tiempo desde la instrucción hasta la acción final;
- pasos equivocados, regresos, intentos repetidos y abandonos;
- lugar donde esperaba encontrar la acción;
- comprensión de estados, saldos y resultado;
- frase literal del participante y severidad de bloqueo;
- móvil/escritorio, rol demo y escenario, sin datos personales de cliente real.

No recoger cámaras, INE, rostro, teléfonos ni credenciales reales durante pruebas del prototipo.

## Matriz de notificaciones y pendientes

| Evento | Destinatario demo | Prioridad | Señal visible | Acción principal |
|---|---|---|---|---|
| Seguimiento vence hoy | Ventas asignado | Alta | Pendiente hoy | Revisar bitácora / preparar contacto |
| Cliente acepta cotización | Dueño/ventas | Alta | Formalización requerida | Abrir checklist de documentos |
| Instalación sin responsable | Coordinador | Alta | Sin asignar | Asignar equipo |
| Instalación próxima con faltante | Coordinador/almacén/instalador | Alta | Material incompleto | Revisar/registrar compra |
| Consumo o gasto guardado offline | Autor/almacén/contador | Normal | Pendiente de sync | Revisar estado / reintentar demo |
| Stock bajo | Almacén/dueño | Alta o normal según demo | Reabastecer artículo | Ver kardex / Añadir compra |
| Cliente debe pronto/hoy/atrasado | Cobranza/contador | Según vencimiento | Revisar cobro | Ver saldo / preparar mensaje |
| Tarjeta próxima a fecha de pago | Dueño/contador | Alta | Obligación próxima | Ver movimientos / pago demo |
| Gasto falta proyecto/factura | Contador | Normal | Completar clasificación | Corregir y revisar preview |
| Propuesta del agente lista | Persona que inició | Normal | Revisar cambios | Abrir Workbench |

Las notificaciones deben indicar estado, fecha y destino; no sustituir el historial de negocio. Snooze cambia el tiempo del aviso, no modifica fecha de deuda, trabajo o seguimiento fuente.

## Reglas de interacción de escritura

| Intención humana | Presentación del producto | Resultado de prototipo |
|---|---|---|
| Capturar dato nuevo | Acción contextual y flujo breve | Nuevo registro DEMO relacionado |
| Cambiar un registro | Inspector → “Editar/Corregir…” → preview de diferencias | Versión actualizada y evento previo conservado |
| Cancelar un borrador | Acción explícita “Descartar borrador” | Borrador removido de la bandeja; registro no contabilizado |
| Quitar asignación | “Reasignar” o “Retirar de esta instalación” | Evento de reasignación y avisos demo |
| Eliminar movimiento confirmado | No ofrecer borrado físico | Preview de reversa/compensación; confirmar agrega evento opuesto demo |
| Archivar cliente/proveedor/artículo | “Archivar” | No aparece en operación activa, historial permanece consultable |
| Ejecutar acción del agente | Preview → confirmar → resultado | Solo el click final muta mock store |

## Briefs futuros para trabajo paralelo

Estos paquetes se convierten después en `.md` individuales, cada uno con contexto, IDs, acceptance, dependencias, archivos permitidos y prueba asignada.

| Paquete | Épicas | Dueño del trabajo | Límite de edición sugerido |
|---|---|---|---|
| A0 · Integración y contratos UI | E0, partes transversales de E1/E12 | Agente integrador | Mock store compartido, tipos, eventos, fixtures, routing raíz; cambios en shell/App se coordinan aquí |
| A1 · Workspace Inicio/Actividad | E1, E2, E13 visual | Agente Spatial CRM | Vistas y CSS de Inicio/Actividad; no modifica contratos ni PWA |
| A2 · Ventas/Clientes/Seguimiento | E3, E4 | Agente comercial | Vistas dedicadas de cotizador, clientes y seguimiento; usa mock store; no edita navegación central |
| A3 · Operaciones/Despacho | E6 | Agente de operaciones CRM | Vista de proyectos/agenda y componentes locales; publica eventos compartidos vía contrato |
| A4 · Almacén/Compras/Gastos | E7, E8 | Agente almacén | Inventario y acciones de entrada/salida/gasto; respeta el contrato común de movimiento |
| A5 · Cuentas/Contador/Cobranza | E9, E10 | Agente finanzas UI | Vistas de cuentas, movimientos, cartera y reportes demo; no codifica política fiscal no aprobada |
| A6 · PWA de campo | vistas PWA de E0/E6/E7/E8/E12 | Agente PWA | Solo archivos de `frontend/`; adopta tipos/eventos de A0; no duplica CRM UI |
| A7 · Agentic Workbench | E11 | Agente Agentic UI | Panel, preview y estados de propuesta; no ejecuta reglas de negocio fuera del mock contract |
| A8 · Integración visual/usabilidad | E12/E13 y recorridos T1–T5 | Agente integrador/QA de prototipo | Une rutas, fixtures, permisos simulados, responsive y guiones; no cambia negocio sin registrar diferencia |

### Protocolo de sincronización entre agentes

1. A0 publica primero el contrato de tipos, store, eventos, fixtures y helpers; las demás áreas lo consumen.
2. Cada brief nombra archivos de propiedad exclusiva. `crm/src/App.tsx`, `SpatialWorkspace.tsx`, navegación común y store solo tienen un dueño integrador.
3. Cada historia declara eventos que emite y observa, estados de demo y datos de fixture que requiere.
4. Los agentes no crean una segunda versión de quote/project/account/inventory/expense ni claves locales incompatibles.
5. La PWA usa controles mobile-first, pero emite los mismos eventos de operación y actividad que el Workspace.
6. La integración corre después de cada paquete: typecheck/build existentes, navegación por escenarios y validación de no regresión de rutas; no se cambia backend.
7. Un paquete no se declara terminado si compila aislado pero rompe un recorrido compartido o deja datos distintos entre pantallas.

## Criterio de completitud de primera ronda

La prueba piloto queda lista cuando:

- T1–T5 pueden terminarse con fixtures reseteables y perfiles distintos;
- cada actividad tiene responsable, estado, origen y siguiente acción claros;
- Dashboard, módulos y PWA leen la misma demo store y el cambio de una superficie aparece en la otra;
- creación, edición, corrección, archivo y cancelación siguen las reglas de interacción de escritura;
- vistas críticas tienen estados loading/empty/error/success/offline/conflict;
- el agente tiene propuestas editables, preview, confirmación y resultado;
- todas las simulaciones externas dicen qué paso es ficticio y qué quedaría por integrar;
- responsive, teclado, lector y reduced-motion están revisados;
- guion de moderación y hoja de observación están listos.

## Riesgos, dependencias y decisiones pendientes

| Tema | Estado para prototipo | Quién valida antes de producto real |
|---|---|---|
| Fórmula de IVA trasladado cobrado/acreditable y periodo | Etiqueta “por validar”; usar fixtures | Contador/dueño |
| Ingreso personal vs empresa y préstamos | Categorías separadas demo | Contador/dueño |
| Tarjeta: disponible, usado, MSI, fecha/corte | Campos separados con datos DEMO; regla de cálculo pendiente | Contador/dueño |
| Cuenta por pagar, compras a crédito, pagos parciales/reversas | Estados simulados; no póliza real | Contador |
| Valuación y momento de descuento del inventario | Se muestran estados separados: reservado/entregado/consumido/devuelto/dañado | Contador/operaciones/almacén |
| Privacidad de INE/fotos/rostro y plantillas | Sin archivos reales; preview mock | Dirección/legal |
| Firma electrónica y validación facial | Bifurcación de pantalla solamente | Dirección/legal/proveedor |
| Drive y retención | Selector/preview simulado | Dueño/administración |
| WhatsApp | Preview/preparación únicamente | Dueño/ventas/proveedor |
| Sincronización multi-dispositivo | Simular cola y estados; no decir que sincroniza dispositivos reales | Producto/arquitectura antes de backend |
| Roles y capacidades exactas | Perfiles de usabilidad, no permisos de producción | Dueño/contador/operaciones |
| Catálogo, precios, pagos e inversores | Fixtures claramente DEMO | Dueño |

## Línea base existente y relación con history cards

Este backlog **no declara que todas las capacidades estén ausentes**. La cobertura vigente en [`../discovery/current-user-story-coverage.md`](../discovery/current-user-story-coverage.md) (corte documentado 17 de noviembre de 2026) marca múltiples historias de CRM/PWA/inventario/contabilidad como funcionales básicas o parciales, con validación comercial y de stakeholder pendiente. Antes de asignar agentes, A0 debe cotejar cada E-ID con código y estado del checkout y etiquetar:

- `EXISTE`: conservar y conectar al prototipo;
- `EXTENDER`: componente existe, falta conducta/estados/relación;
- `REDISEÑAR`: capacidad existe, interacción debe volverse activity-first/Spatial;
- `NUEVO`: no hay componente útil;
- `BLOQUEADO`: requiere decisión externa para producto real, representable con simulación en prueba.

Los E-ID de este backlog no reemplazan IDs ni fuentes de [`history-cards.md`](../discovery/history-cards.md). Se enlazan con US-1–US-45 y nuevos hallazgos sin corregir relatos previos. La fuente original conserva precedencia sobre la interpretación de producto.

## Fuentes

- Conversación de discovery de este proyecto: prioridad del dueño, roles, dashboards, acción “Añadir compra o gasto” y objetivo Spatial/Agentic/PWA; mensajes sin fecha explícita se mantienen como conversación sin fecha.
- [Mensajes de Goito del 26/10/2026](../discovery/sources/goito-profugo-whatsapp-2026-10-26.md): cotizador, seguimiento, documentos, asignación, materiales, gastos y cobranza.
- [Requerimiento agentico del dueño](../discovery/sources/owner-agentic-crm-requirement.md): agente contextual y operaciones desde CRM.
- [Product brief del dueño (06/11/2026)](../discovery/sources/owner-product-brief-2026-11-06.md): portales, roles, PWA, agente, permisos e iteraciones.
- [Comentarios transcritos del contador](../discovery/sources/contador-comentarios-mejoras-transcripcion.md) y [audios WhatsApp transcritos](../discovery/sources/contador-whatsapp-audio-transcripts-2026-11-02.md): movimientos, gastos, inventario, ventas, cuentas, proveedores y reportes.
- [Modelo contable vigente](../accounting-model.md): pólizas, saldos, efectos y reglas aún pendientes de aprobación.
- [Plan de producto del 06/11/2026](../discovery/iteration-2026-11-06-product-design-plan.md): separación de portales, arquitectura propuesta y fases.
- [Cobertura de user story cards](../discovery/current-user-story-coverage.md): estado documentado de capacidades existentes.
- [Contrato Spatial](../design/spatial-workspace-contract.md) y [guía UI/UX Spatial](../design/spatial-ui-ux-agent.md): shell, superficies, accesibilidad y lenguaje visual.
