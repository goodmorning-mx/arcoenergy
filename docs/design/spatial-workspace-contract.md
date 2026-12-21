# Contrato de Spatial Workspaces · Arco Energy

Este documento define cómo se agregan módulos a Spatial UI y cómo se comportan sus ventanas, entidades y acciones. Es la referencia compartida para implementar nuevos módulos en paralelo.

## Modelo mental

Arco Energy funciona como un workspace operativo con un shell persistente, similar a un sistema operativo de empresa. No es un sistema operativo literal: conserva la identidad visual, la navegación y los controles globales mientras cada módulo presenta su espacio de trabajo.

La persona debe reconocer siempre qué nivel está usando:

1. **Shell:** navegación, título del módulo, fondo inmersivo y acceso al agente.
2. **Workspace:** contenido y operaciones propias de un módulo, como Cotizaciones, Inventario o Gastos.
3. **Entidad:** detalle de un registro existente, como una cotización, venta u operación.
4. **Acción agentica:** conversación y preview para preparar un cambio y pedir confirmación antes de ejecutarlo.

Explorar una entidad y pedir al agente que cree o cambie algo son interacciones distintas. No conviertas el detalle de un registro en un formulario ni uses el modal agentico como modal genérico.

## Responsabilidad de cada capa

### Shell del sistema

`crm/src/SpatialWorkspace.tsx` es dueño de:

- Fondo y marco inmersivo persistente.
- Posición constante del título del módulo.
- Navegación inferior, transición entre módulos y estado activo.
- Identidad, permisos globales y acceso al panel del agente general.
- Espaciado global que permite ver el contenido con la navegación flotante.

El shell no debe conocer los campos ni reglas particulares de cada entidad. Recibe el módulo activo y renderiza su contenido mediante `children`.

### Workspace de módulo

Cada módulo vive en un componente propio, normalmente `crm/src/Spatial<Modulo>View.tsx`, con estilos en `crm/src/spatial-<modulo>.css`.

El módulo es dueño de:

- Su composición, tarjetas, listas, filtros, estados vacíos, carga y error.
- Mostrar datos reales recibidos por props.
- Emitir intenciones mediante callbacks tipados: abrir entidad, crear, descargar, aceptar, cambiar estado, etc.
- Presentar su acción agentica cuando esa acción sea parte del módulo.

El módulo no debe duplicar el shell, crear su propia navegación global, cambiar autenticación ni llamar `history.pushState` por su cuenta. La navegación se pide mediante callbacks al padre.

## Contenedores espaciales dinámicos

Los contenedores son infraestructura del sistema, no estilos que cada módulo resuelve por separado. El módulo entrega una superficie y contenido adaptable; el shell define el ciclo de apertura, expansión, foco y cierre.

Estados compartidos:

1. **Widget:** resumen compacto que cabe junto a otras superficies del workspace.
2. **Expandido:** el mismo contenido obtiene más espacio sin perder filtros, selección ni scroll.
3. **Foco:** una tarea o entidad se eleva sobre el workspace para trabajar con detalle.
4. **Cerrado:** se regresa al contexto anterior con el estado del workspace conservado.

Reglas de comportamiento:

- Expandir conserva identidad y estado; no crea una copia del registro ni cambia de módulo.
- El contenedor anima tamaño y profundidad, y el contenido se refluye; no se limita a escalar una captura o tarjeta.
- Las acciones globales, como cerrar una superficie enfocada, pertenecen al shell y se mantienen fuera del contenido del módulo.
- El workspace principal mantiene su título y navegación durante la expansión.
- En pantallas pequeñas, una superficie expandida ocupa el área disponible y su contenido se apila sin overflow horizontal.
- Solo una superficie modal de foco captura la interacción a la vez. Si se abre otra, primero se cierra o reemplaza la anterior.

Al construir un módulo, define qué información se ve en modo widget y qué contenido adicional aparece al expandir. Reutiliza el estado de la misma entidad en ambas presentaciones.

## Superficies y feeds extensibles

El sistema debe poder alojar nuevos tipos de superficie sin que cada módulo invente su propio marco. Los patrones previstos incluyen:

- **Widget:** indicadores y una selección de entidades recientes.
- **Colección:** tarjetas, tabla o catálogo con búsqueda y filtros.
- **Feed:** actividad o resultados que crecen al desplazarse.
- **Inspector:** detalle de la entidad seleccionada dentro del contexto actual.
- **Workbench:** una tarea agentica con conversación y preview.

El módulo decide qué datos y acciones necesita; el contenedor determina tamaño, scroll, expansión y estados de carga. Una superficie puede entregar su tarjeta al workspace y abrir el mismo registro en Inspector.

Para un feed con carga infinita:

- El área desplazable pertenece al feed, no a toda la página ni al shell.
- Solicita páginas usando cursor o el mecanismo existente del API; evita volver a cargar el conjunto completo en cada scroll.
- Evita saltos al añadir resultados y conserva el cursor y la posición al abrir una entidad y volver.
- Muestra carga inicial, carga incremental, error reintentable, vacío y fin de resultados.
- Virtualiza listas extensas cuando el volumen de elementos lo requiera.
- Conserva búsqueda, filtros y orden durante las expansiones y al volver del Inspector.
- El indicador de carga incremental no debe bloquear los controles ni sustituir el contenido existente.

### Entidad

Usa `crm/src/SpatialEntityModal.tsx` para mostrar el detalle de un registro existente. El modal es una superficie amplia Spatial, independiente de la tarjeta que lo abrió.

- El título, subtítulo, tipo y estado describen el registro.
- Los campos son de lectura y se organizan por importancia.
- Las acciones de la entidad aparecen en su cuerpo o pie.
- El cierre es un control global flotante en la esquina superior derecha, fuera de la tarjeta.
- `Escape` y clic en el fondo cierran la ventana.
- Mantén datos y acciones reales; no fabriques un detalle ficticio.

Para agregar campos o acciones compartidas, extiende el contrato de `SpatialEntityModal` sin mover el control global de cierre dentro de la entidad.

### Acción agentica

Una acción que propone crear o modificar información usa la superficie de trabajo agentica:

- Chat o instrucciones a la izquierda.
- Documento, entidad propuesta o preview vivo a la derecha.
- Adjuntos dentro del chat cuando formen parte de la tarea.
- Confirmación explícita antes de ejecutar una operación irreversible o financiera.

El control de cerrar esa superficie también pertenece al shell. Conserva el estado de revisión, aprobación y ejecución claramente diferenciado.

## Registrar un módulo

Un módulo nuevo requiere coordinar sus registros centrales. En el estado actual se actualizan:

1. `SpatialModuleId` en `crm/src/SpatialModulesView.tsx`.
2. `moduleTitles` y `primaryNavigation` en `crm/src/SpatialWorkspace.tsx`.
3. `enabledFlowModules` en `SpatialWorkspace.tsx`, que define los módulos visibles durante la entrega actual.
4. `spatialModuleViews` en `crm/src/App.tsx`, que enlaza el id espacial con la vista CRM.
5. `viewRouteSlugs`/`parseSpatialRoute` en `App.tsx` si el módulo necesita una ruta directa nueva.
6. `allowedViews` y `allowedSpatialModules` según los permisos existentes. La ruta directa también debe respetar permisos.
7. El render del componente de módulo dentro del contenido de `App.tsx`.

Para navegación inferior, agrega una entrada con icono, etiqueta y permisos mínimos. `availableModules` y los permisos del usuario limitan qué puede abrir; no uses esta navegación como sustituto de autorización del backend.

Si una sesión recibe explícitamente la tarea de integrar un módulo, puede editar sus entradas centrales de ruta y navegación. Debe limitar esos cambios al id asignado, revisar el estado compartido antes de escribir y avisar si `App.tsx` o el shell ya tienen cambios concurrentes.

## Contrato de props

Entrega a cada vista datos normalizados y callbacks claros. Patrón orientativo:

```tsx
type ModuleViewProps = {
  items: ModuleItem[];
  loading: boolean;
  error?: string;
  canWrite: boolean;
  onOpenEntity: (item: ModuleItem) => void;
  onCreate?: () => void;
  onUpdate?: (item: ModuleItem, nextValue: string) => Promise<void>;
};
```

Usa los tipos reales ya definidos por la aplicación cuando sea posible. Las vistas no deben inventar una segunda fuente de datos ni copiar estado del servidor en un mock.

## Lenguaje visual

- Usa Agenda como referencia de materiales: fondo inmersivo, superficies de vidrio gris oscuro, translucidez, bordes suaves y acentos verdes.
- Conserva posición del título, ancho útil, márgenes y ritmo entre módulos.
- Deja el título del módulo como encabezado principal; elimina breadcrumbs, labels repetidos y kickers decorativos.
- Diseña tarjetas para mostrar una entidad o una idea completa, no como contenedores vacíos.
- Evita tarjetas blancas, bordes hasta el límite del contenido y formularios cuando la persona solo necesita consultar información.
- En móvil apila paneles, mantiene acciones visibles y evita desbordamiento horizontal.
- Usa transiciones cortas y respeta `prefers-reduced-motion`.
- Mantén nombres de clases encapsulados con prefijo del módulo; evita reglas globales para resolver un estilo local.

## Estados y accesibilidad

- Carga, error y vacío deben ser explícitos y conservar el tamaño general del layout.
- Cada control tiene nombre accesible, foco visible y operación por teclado.
- Las tarjetas que abren detalles deben anunciar el tipo de entidad y su nombre.
- Los diálogos deben tener `role="dialog"`, `aria-modal="true"`, un título accesible y cierre por teclado.
- Color, brillo y animación no son la única forma de comunicar estado.
- Los datos de muestra solo se usan cuando la tarea pide demo; se identifican como demo y nunca reemplazan la API.

## Flujo local de integración

- Checkout compartido: `/home/goodmorning/worktrees/arcoenergy-local-dev`.
- El CRM se sirve con hot reload en `http://localhost:18081/workspace`.
- Conserva el stack local compartido; no ejecutes `./dev down` ni reinicies servicios sin coordinar.
- No despliegues a DEV desde una tarea de UI local. La integración remota sigue el flujo de ramas, PR y CI del repo.
- Antes de editar, declara el módulo y archivos asignados. Después informa qué quedó integrado, dependencias centrales y verificaciones ejecutadas.
