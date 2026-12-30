# ArcoEnergy PWA · Contrato Spatial + Agentic y backlog de implementación

- **Versión:** 1.0
- **Fecha:** 28 de diciembre de 2026
- **Propósito:** brief de ejecución para construir y revisar la experiencia móvil de actividades.
- **Base:** [Backlog CTO integrado](./spatial-agentic-usability-backlog.md), especialmente E0, E1, E2, E3, E5, E6, E11 y E12.
- **Modo de entrega:** frontend y datos DEMO; sin llamadas de negocio ni mensajes externos.

## Encargo para implementación

Construye la PWA como una experiencia móvil de trabajo para ventas y operaciones de ArcoEnergy. La persona debe poder ver qué le toca, abrir una actividad, completarla con apoyo de un agente y volver a **Hoy** con el resultado reflejado. Cada recorrido P0 debe llegar a un estado final demostrable, tener cancelar/volver y contemplar carga, vacío, error y captura offline simulada.

La PWA comparte la historia de demostración del Workspace. Cotización, cliente, proyecto/instalación, materiales consumidos, gasto y actividad relacionada deben conservar sus relaciones y estados al cambiar de portal conforme al store de demo definido en E0. No crear un segundo conjunto aislado de datos para la PWA.

## Contrato UI/UX en palabras simples

**Spatial UI** mantiene un espacio reconocible: fondo, contexto de trabajo, navegación y tarea actual. **Agentic UI** ayuda a resolver una tarea: escucha la intención, pide lo que falta, prepara un resultado y muestra claramente qué propone. En la PWA, la actividad se abre como una superficie de trabajo de pantalla completa; el agente y el artefacto de trabajo siguen formando una sola tarea. La persona revisa, corrige, confirma o cancela. Al cerrar, vuelve al mismo punto de Hoy o de la lista y ve el cambio simulado.

### Reglas de estructura móvil

1. **Shell persistente:** fondo Spatial, título claro, estado de conectividad/sync y navegación inferior. El shell no se duplica dentro de módulos.
2. **Hoy es la puerta de entrada:** asignaciones y excepciones en orden de urgencia y siguiente paso. Cada tarjeta responde quién, qué, dónde, cuándo y qué hacer.
3. **Una actividad por foco:** tocar una tarjeta abre su detalle; una acción de agente abre el workbench de esa tarea. Nunca hay dos modales focales encimados.
4. **Workbench fullscreen:** ocupa el viewport visible y respeta safe areas. Tiene nombre de actividad, entidad/proyecto, estado, cierre y retorno inequívoco. El foco deshabilita u oculta la navegación inferior hasta cerrar.
5. **Agente + actividad viva:** conservar ambos lados del patrón Cotizador AI. En móvil se apilan: primero contexto/conversación breve, después artefacto/preview; se puede cambiar entre **Agente** y **Actividad** con tabs accesibles y conservar scroll y borrador. La actividad y su resultado nunca se esconden detrás de una conversación sin indicar que hay una propuesta lista.
6. **Acción primaria al alcance:** confirmar/guardar o registrar queda en una barra inferior del workbench, encima del teclado/safe area. El composer del agente se eleva cuando aparece el teclado y nunca cubre la propuesta o el botón de enviar.
7. **Captura móvil directa:** usar campos cortos, defaults con contexto, selección por botones cuando haya pocas opciones, pasos progresivos para detalles largos y controles táctiles de al menos 44 px. Evitar tablas, hover, drag-and-drop como único camino y campos horizontales apretados.
8. **Contexto y retorno:** el cierre conserva lista, filtro, scroll y entidad. Navegar atrás no borra texto ni campos capturados. La tarjeta de actividad se actualiza con el estado resultante.
9. **Estado legible:** texto e icono más color; mostrar DEMO, guardado local, pendiente de sync, sincronizado o conflicto. Offline no debe aparentar que envió datos a Workspace remoto.
10. **Accesible:** diálogo con nombre accesible, foco inicial razonable, cierre por teclado, foco visible, labels persistentes y orden de lectura que coincide con el visual. Respetar movimiento reducido.

### Adaptación del modal Cotizador AI a móvil

La captura de [Workspace · Modal Cotizador AI](./assets/workspace-agentic-quote-current.webp) es la referencia de composición y responsabilidades: chat/contexto del agente, artefacto vivo de la actividad y elementos para retomar. En escritorio aparecen a la vez en columnas. En móvil no se comprimen esas columnas: el workbench es fullscreen y presenta vistas **Agente** y **Actividad** apiladas o con selector accesible. El resumen de la propuesta permanece visible antes de confirmar.

En la PWA, [Inicio actual](./assets/pwa-home-current.webp) es referencia de fondo, jerarquía, tarjeta agente, trabajo asignado y navegación táctil. No es una referencia de distribución del modal. El resultado buscado es: entrar desde la tarea en Hoy, trabajar sin perder el proyecto seleccionado, confirmar/guardar, regresar a Hoy y reconocer el siguiente estado.

## Contrato de Agentic UI para PWA

Todos los workbenches usan una secuencia visible y no hacen pasar una sugerencia por una operación hecha:

```text
Listo → Falta información → Preparando → Propuesta para revisar
     → Confirmación explícita → Resultado DEMO → Siguiente paso
```

Desde “Propuesta para revisar” también se permite editar o cancelar. Si falta permiso, stock o dato requerido, explicar el bloqueo y ofrecer una acción posible. El botón final nombra la consecuencia (“Registrar gasto”, “Guardar consumo de materiales”, “Preparar cotización”), no solo “Aceptar”. Resultado demo incluye el cambio, referencia y actividad siguiente. No afirmar que se envió WhatsApp, Drive, factura, firma o sincronización real.

- Para captura manual rápida, el agente no es un requisito artificial: se permite la ruta directa contextual con la misma validación y el mismo evento DEMO.
- La salida de agente y la captura directa deben mantener el mismo estado de negocio y el mismo historial.
- No ofrecer borrado de movimientos confirmados. Usar corregir/revertir con motivo, historial intacto.
- La propuesta presenta dato actual y propuesto, fuente de sugerencia, campos sin verificar e impacto antes de confirmar.

## Recorridos de prueba P0

### PWA-01 · Hoy → instalación asignada → materiales → checklist

Un instalador abre Hoy y encuentra una instalación con fecha, cliente, dirección, contacto permitido, tamaño del sistema y estado. Revisa materiales disponibles, marca checklist en campo y registra consumo por artículo. Si falta material, la app lo deja visible como pendiente de coordinación. Al guardar, la instalación y el stock DEMO se actualizan; el usuario regresa a la tarjeta de la misma instalación y ve el resultado y sync.

### PWA-02 · Instalación → gasto del proyecto

Desde una instalación abierta, el instalador elige **Registrar gasto**. Proyecto y usuario vienen preseleccionados. Captura tipo/subcategoría, monto, descripción y referencia/factura opcional según estado demo. Revisa resumen, confirma y ve el gasto ligado al proyecto con estado local/sync. No fuerza campos de factura que el contador aún no haya definido.

### PWA-03 · Hoy → alerta de sync → recuperar captura

El instalador registra consumo o gasto sin conexión. Ve confirmación **Guardado en este dispositivo · Pendiente de sincronizar**, puede seguir trabajando, y al volver la conexión la demo cambia a **Sincronizado**. Conflicto/error conserva datos y ofrece revisar/reintentar. Nunca se duplica la operación al reintentar.

### PWA-04 · Cotizador → propuesta lista → continuidad

Un perfil con capacidad de venta abre Cotizador AI desde Hoy o navegación. En móvil puede conversar o capturar datos directos; cliente, ciudad/instalación, paquete/cantidad e inversor alimentan el mismo resumen de propuesta. Revisa precio/condiciones DEMO, confirma preparar la propuesta y encuentra el borrador en cotizaciones/seguimiento al volver. La cotización automática desde PDF de recibo se mantiene como P2; el control de adjuntar puede mostrar estado futuro o prototipo explícito, no fingir análisis terminado.

## Backlog de implementación

Prioridad **P0** significa bloqueante para la primera prueba de usabilidad móvil. Cada historia conserva el prefijo **PWA** para que el agente pueda reportar IDs completos.

### PWA-00 · Integración y reglas compartidas

- **PWA-00.1 P0 · Contrato de contexto.** Cada actividad abierta recibe rol demo, proyecto/entidad, origen, callbacks de cerrar/confirmar y estado de sync. Criterio: el workbench sabe desde qué tarjeta llegó y vuelve al mismo origen.
- **PWA-00.2 P0 · Datos DEMO comunes.** PWA y Workspace usan entidades/IDs compatibles de E0. Criterio: instalación, materiales, gasto y cotización reflejan cambios en sus vistas relacionadas del prototipo, sin crear un dataset PWA paralelo.
- **PWA-00.3 P0 · Estado de sesión de prueba.** El perfil limita tareas visibles en el prototipo y cada pantalla conserva marca DEMO. Criterio: operador no ve decisiones financieras privadas; perfil cambia tareas visibles de forma explícita.

### PWA-01 · Shell Spatial móvil

- **PWA-01.1 P0 · Inicio Hoy.** Ordenar por vencido, hoy, próximo y bloqueado; tarjetas muestran proyecto/cliente, lugar, hora, estado, próxima acción y responsable. Criterio: primera pantalla identifica la tarea principal y abre la misma entidad.
- **PWA-01.2 P0 · Navegación contextual.** Acceso a Hoy, Cotizador (si aplica), Obras, Stock, Gastos (si aplica) y Más según permiso demo. Criterio: etiquetas/iconos legibles, estado actual anunciado, overflow horizontal resuelto sin ocultar tarea prioritaria.
- **PWA-01.3 P0 · Avisos que llevan a resolver.** Asignación nueva, instalación próxima, faltante, gasto pendiente y error/conflicto de sync llevan al workbench/registro pertinente. Criterio: resolver cambia la señal; descartarla no altera la operación.
- **PWA-01.4 P1 · Retorno con contexto.** Mantener scroll/filtros/selección al cerrar foco y usar atrás. Criterio: vuelve a la misma tarjeta sin reiniciar Hoy.

### PWA-02 · Workbench agentico mobile

- **PWA-02.1 P0 · Workbench fullscreen común.** Marco reutilizable con título, entidad/proyecto, close, contenido desplazable, safe areas y barra primaria. Criterio: una sola superficie focal; la navegación no captura toques mientras está abierto; no hay scroll horizontal a 320, 390 y 430 px.
- **PWA-02.2 P0 · Vistas Agente/Actividad.** Conversación y propuesta usan selector o apilamiento móvil; las dos superficies conservan estado y el resumen está a un toque antes de confirmar. Criterio: cambiar de vista no pierde chat, formulario, adjunto, validaciones ni scroll propio.
- **PWA-02.3 P0 · Composer y teclado.** Entrada multilínea, adjuntar si corresponde, enviar, estado de espera/error y teclado móvil. Criterio: foco al abrir, teclado no tapa el composer activo, el botón de acción no se superpone con safe area.
- **PWA-02.4 P0 · Estados del agente.** Listo, aclaración, preparación, propuesta, bloqueo, error, confirmado, completado demo y cancelado. Criterio: cada estado tiene texto, icono, acción siguiente y ruta para volver/cancelar.
- **PWA-02.5 P0 · Confirmación y resultado.** Nombre específico de acción, resumen del impacto, botón editar/cancelar/confirmar y recibo DEMO. Criterio: propuesta no muta antes de confirmar; salida mantiene vínculo al proyecto y próxima acción.
- **PWA-02.6 P1 · Adjuntos de tarea.** Selector de archivo/cámara cuando la actividad lo admite, preview y eliminar antes de enviar. Criterio: permiso/cancelación/error de archivo explicados; mock no afirma lectura real si no está implementada.

### PWA-03 · Instalaciones de campo

- **PWA-03.1 P0 · Cola de instalaciones asignadas.** Próxima instalación y pendientes primero; detalle muestra cliente, ubicación, contacto autorizado, sistema, cita, equipo asignado y estado. Criterio: cada fila abre detalle y acciones permitidas por rol.
- **PWA-03.2 P0 · Verificar materiales.** Comparar cantidades necesarias con disponibilidad DEMO por artículo. Criterio: disponible, insuficiente y pendiente de reposición se distinguen; hay acción clara para avisar coordinación.
- **PWA-03.3 P0 · Checklist de avance.** Marcar pasos; evidencias/notas opcionales se mantienen locales en demo. Criterio: progreso y hora/actor simulado se ven, se puede continuar después y no se declara completa sin el paso requerido.
- **PWA-03.4 P0 · Registrar consumo y devolución.** Añadir artículo, cantidad consumida y devolución/sobrante con confirmación contextual. Criterio: resumen de stock antes/después y proyecto; al guardar se actualiza la actividad y el historial DEMO.
- **PWA-03.5 P1 · Incidencia de instalación.** Faltante, acceso, retraso u otro bloqueador con nota/foto simulada y responsable sugerido. Criterio: incidencia se queda pendiente con prioridad y seguimiento visible.

### PWA-04 · Gastos de proyecto

- **PWA-04.1 P0 · Iniciar desde instalación.** Acción Registrar gasto prellena proyecto, instalador y fecha. Criterio: origen visible y modificable solo cuando el permiso lo permite.
- **PWA-04.2 P0 · Captura rápida.** Monto, subcategoría, descripción y proyecto requeridos; referencia de factura/recibo opcional con estado de comprobante. Criterio: errores junto al campo, teclado numérico para monto, conserva la entrada al volver.
- **PWA-04.3 P0 · Revisión y resultado.** Resumen de monto/categoría/proyecto/comprobante antes de guardar; resultado con estado de sync. Criterio: no confunde gasto guardado local con gasto sincronizado ni facturado.
- **PWA-04.4 P1 · Corregir gasto.** Proponer ajuste con motivo y valor anterior visible. Criterio: historial original intacto y corrección ligada.

### PWA-05 · Cotizador en movilidad

- **PWA-05.1 P0 · Acceso con contexto.** Cotizador desde Inicio y navegación de rol vendedor; al volver deja cotización abierta/lista. Criterio: la PWA usa la misma historia DEMO que Workspace.
- **PWA-05.2 P0 · Propuesta manual.** Cliente/nombre, ubicación, paquete 4–20 paneles, inversor configurado, forma de pago predefinida y resumen de precio DEMO. Criterio: progresivo, sin formulario de escritorio comprimido; campos dependientes actualizan propuesta antes de confirmar.
- **PWA-05.3 P0 · Workbench mobile.** Usar PWA-02 para conversar, revisar Actividad, corregir y confirmar. Criterio: resumen de propuesta completo en ancho móvil y CTAs nunca detrás del teclado.
- **PWA-05.4 P1 · Seguimiento.** Programar 3, 7, 15, 30 días o fecha/comentario; guardar nota en bitácora demo. Criterio: el cliente y la cotización conservan el siguiente contacto visible en Hoy.
- **PWA-05.5 P2 · Análisis de recibo PDF.** Solo se hace cuando el flujo y la calidad de extracción se definan; no bloquea propuesta manual.

### PWA-06 · Sync, robustez y prueba

- **PWA-06.1 P0 · Estado global de conexión.** Mostrar online/offline, guardado local y cola pendiente sin ocupar el encabezado con alarma constante. Criterio: estado accesible y enlaza a acciones pendientes.
- **PWA-06.2 P0 · Idempotencia demo.** Retry no crea doble gasto/consumo/cotización. Criterio: mismo ID temporal pasa de local a sincronizado o error.
- **PWA-06.3 P0 · Conflicto recuperable.** Mostrar dato local y dato entrante, permitir elegir/revisar sin borrar la captura. Criterio: nada se pierde y el estado final queda claro.
- **PWA-06.4 P0 · Carga, error, vacío.** Skeleton/estado que conserva estructura, reintento y salida útil. Criterio: cada lista y workbench tiene estos estados.
- **PWA-06.5 P0 · Usability runbook.** Probar cuatro recorridos de arriba en 320/390/430 px, teclado abierto, offline/online y toque/teclado. Criterio: sin callejón sin salida, overflow, CTA tapado ni pérdida de datos; grabar hallazgos como defectos priorizados.

## Alcance técnico y archivos

La PWA actual está concentrada en [frontend/src/App.tsx](../../frontend/src/App.tsx), [frontend/src/spatial.css](../../frontend/src/spatial.css) y [frontend/src/styles.css](../../frontend/src/styles.css). Revisa primero esas implementaciones, además de [contrato Spatial de Workspace](../design/spatial-workspace-contract.md), [guía Spatial UI/UX](../design/spatial-ui-ux-agent.md) y [flujo offline actual](../../frontend/src/offlineChecklist.ts). Mantén `App.tsx` como punto de integración compartido: evita reescribir sesiones, auth, rutas o cliente API. Si separas componentes, limita el cambio a la PWA y deja callbacks de integración explícitos.

- No parar/reiniciar el stack local compartido.
- No modificar backend, base de datos, auth ni deploy para completar este brief frontend.
- Mantener el acceso de cliente existente y separar claramente su experiencia de la consola de operación.
- El agente debe declarar componentes/estilos que tocará antes de editar y revisar `git status` por cambios compartidos.
- Perfiles y cifras en pantallas de prueba son DEMO; sin credenciales ni datos productivos nuevos.

## Definition of Done

- PWA implementa todos los P0 de este documento con rutas completas y estado coherente, no solo una maqueta estática.
- Los cuatro recorridos se completan con datos simulados y dejan cambios visibles en sus listas/detalles relacionados.
- Cada workbench móvil muestra agente y actividad relacionada, confirmación explícita, cancelar/editar y resultado.
- El shell vuelve a Hoy con contexto preservado; safe areas/teclado y estados offline caben en móvil.
- No hay errores de flujo conocidos escondidos detrás de botones sin acción; si una función está diferida, se etiqueta como futura y no se presenta como terminada.
- Las verificaciones relevantes quedan anotadas en el PR/reporte con viewport, recorrido y resultado.
