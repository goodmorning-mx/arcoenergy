# QA automatizado DEMO: Workspace ↔ PWA

Fecha de ejecución: 28 de diciembre de 2026. Alcance: prototipo de usabilidad con datos DEMO en el servidor local, actualmente `127.0.0.1:18082` según `.env.local`. En la auditoría final se reejecutaron las suites PWA, Workspace, Caja, gastos, corrección, seguimientos, inventario y cobranza; todas terminaron PASS.

## Resultado

| Área | Resultado | Evidencia |
| --- | --- | --- |
| Contrato compartido y store PWA/Workspace | PASS | `npm test --prefix /tmp/arcoenergy-crm-check` · 11/11 |
| Flujos móviles DEMO PWA | PASS | `npm run verify:demo --prefix frontend` · Chrome headless, 0 requests API y 0 excepciones de navegador. |
| TypeScript frontend PWA | PASS | `./node_modules/.bin/tsc --noEmit` · ejecutado desde `frontend`. |
| Build frontend PWA | PASS | `./node_modules/.bin/vite build --outDir /tmp/arcoenergy-pwa-demo-build`. |
| TypeScript Workspace | PASS | `npm run typecheck --prefix /tmp/arcoenergy-crm-check` |
| Build Workspace | PASS | `npm run build --prefix /tmp/arcoenergy-crm-check` |
| HTTP de rutas locales | PASS | `/workspace` y `/app/?demo=1` responden 200 |
| Chrome E2E autenticado de Workspace | PASS | `npm run verify:workspace-demo --prefix frontend` · login interceptado con identidad QA temporal y sin credenciales reales. |
| Acceso local DEMO | PASS | `./dev up` carga `.env.local`, crea el administrador local y pasa login real HTTP 200; E2E comprueba correo y contraseña precargados en Workspace. |
| Navegación spatial horizontal | PASS | E2E a 390 px: `overflow-x:auto`, 895 px de contenido en 374 px de viewport, gradiente translúcido y `backdrop-filter` blur. |
| Caja / bancos DEMO en Chrome | PASS | `frontend/scripts/verify-cash-demo.mjs` · entrada de $1,250 y traspaso de $500 actualizan saldo e historial; 0 llamadas API no-auth. |
| Seguimientos DEMO en Chrome | PASS | `frontend/scripts/verify-followups-demo.mjs` · crea y reprograma una tarjeta con clic CDP real; 0 llamadas API no-auth y 0 excepciones. |
| Inventario DEMO en Chrome | PASS | `frontend/scripts/verify-inventory-demo.mjs` · entrada +2, salida de proyecto −1, instalación y Kardex reflejan los cambios; 0 llamadas API no-auth. |
| Gasto DEMO de Workspace en Chrome | PASS | `frontend/scripts/verify-expense-demo.mjs` · guarda $777 en proyecto/cuenta y conserva cuenta + actividad/operación en store compartido; 0 llamadas API no-auth. |
| Corrección de gasto DEMO en Chrome | PASS | `frontend/scripts/verify-expense-correction-demo.mjs` · añade reversa de -$1,234.50 enlazada al original por `reversalOfId`, mantiene ambos movimientos, restaura el saldo de la cuenta y registra operación; 0 llamadas API no-auth y 0 excepciones. |
| Recordatorios de cobranza DEMO en Chrome | PASS con límite local | `frontend/scripts/verify-reminder-demo.mjs` · prepara vencido y próximo; no envía ni abre canal externo. El estado preparado no persiste al recargar. |

## Recorridos PWA ejecutados en Chrome headless

- Instalación asignada: materiales, checklist y consumo de existencias.
- Gasto: cancelar, revisar y confirmar.
- Offline/reconexión: retener, recuperar y resolver estado de sincronización.
- Cotización: revisar y confirmar propuesta DEMO.
- Carga, error y recuperación de estado vacío.
- Más herramientas abre desde Hoy; el estado de carga ofrece una salida visible de vuelta a Hoy.
- Anchos 320, 390 y 430 px, más teclado móvil; no hubo overflow horizontal.
- 0 requests API y 0 excepciones de navegador en la suite DEMO PWA.
- Los formularios de texto y cantidad se escriben con teclado CDP real para activar el mismo ciclo de eventos controlados que usa una persona; los selects se cambian con eventos DOM.

## Contrato cubierto por pruebas

- Workspace y PWA usan `arcoenergy-spatial-demo-v1`, schema 1 y colecciones alineadas.
- Una operación de consumo creada por el store PWA actualiza existencias, instalación y cola; Workspace la puede leer.
- Un gasto, su actividad y su operación escritos por Workspace aparecen en el store PWA con estado local.
- El formulario de gasto ignora un `File` vacío al validar MIME y conserva `accountId/accountName` en el contrato PWA compartido.
- Compras y movimientos Workspace actualizan existencias DEMO compartidas; un material nuevo también se agrega al store PWA.
- Una salida de inventario comparte el saldo descontado exactamente una vez y agrega consumo, actividad y operación local a la instalación asociada.
- BroadcastChannel/storage notifican cambios y la suscripción se puede cancelar.
- La instalación DEMO compartida queda asignada a `Instalador DEMO`, para que el rol de campo la encuentre.
- Workspace pasa datos de tarjetas DEMO a Caja / bancos y un callback local para preparar recordatorios de cobranza; el callback agrega actividad DEMO sin enviar mensajes.

## Recorridos Workspace ejecutados en Chrome headless

- Login con identidad de prueba interceptada; no se usa una cuenta real.
- Cotizador AI: abre su actividad, resuelve una propuesta local de 12 paneles desde catálogo DEMO y entrega cliente/paquete/pago al compositor de cotización; cancelar vuelve al Workspace.
- Cambio de permisos DEMO para Ventas, Instalador y Dueño: cada perfil muestra las actividades esperadas y oculta las que no corresponden.
- Drawer espacial muestra Cotizaciones, Gastos, Instalaciones y Caja / bancos.
- Caja / bancos enseña dos tarjetas DEMO con disponible, saldo en uso, MSI y próxima fecha de pago; la vista incluye cuentas y traspasos.
- Registrar gasto guarda un movimiento DEMO desde el Workspace, rebaja la cuenta seleccionada y muestra proyecto/cuenta en la actividad. El movimiento, actividad y operación quedan en el store PWA compartido.
- Coordinación asigna una instalación con cliente, cuadrilla y fecha; se guarda en el store compartido con responsable `Instalador DEMO` y operación local.
- Instalador ve la acción Salida y no Entrada; la salida abre con artículo, cantidad, motivo y proyecto.
- El agente cotizador no hace llamadas API (`agentApiRequests: 0`).
- Login, cotizador y permisos no hicieron llamadas a servicios de agente; el login quedó interceptado en Chrome por la identidad temporal de QA.

## Límite de sincronización

La sincronización es local al mismo origen mediante `localStorage`, `BroadcastChannel` y estados DEMO. No prueba ni representa sincronización con servidor, Google Drive, WhatsApp, CFDI, firma electrónica, bancos ni dispositivos remotos. Datos de cuentas, cartera e impuestos permanecen dentro del Workspace porque el esquema PWA no define esas entidades.

## Alcance completado y límites pendientes

Los recorridos DEMO automatizados de Workspace y PWA listados arriba están completos. Caja / bancos confirma altas y traspasos en estado DEMO interno del Workspace; sus cuentas no están enlazadas al modelo PWA. Recordatorios de cobranza se preparan localmente, pero la marca preparada no persiste al recargar. Seguimientos confirma crear y reprogramar con clic físico; se corrigió el encabezado invisible que ocultaba el área de acción. Inventario confirma alta, salida asociada a proyecto, saldo compartido con PWA y vistas de historial. Gasto confirma guardado, cuenta elegida, proyecto, operación compartida y corrección append-only con reversa vinculada; el validador ignora el File vacío y el mapeo PWA preserva la cuenta elegida.

## Notas del entorno de verificación

- El E2E confirma que la preparación de recordatorio cambia la tarjeta y agrega una actividad en la sesión; su marca preparada se mantiene en estado de componente, no sobrevive recarga.
- `InventoryModuleView` recibe `demoMode`, `initialMovements`, `onItems` y `onMovements` desde Workspace. E2E confirma aumento de compra, descuento único, consumo asociado a instalación y vistas de Entradas/Salidas/Kardex.
- `npm run verify:workspace-demo` limita el test de sesión persistente al Workspace y pasó. La ejecución sin alcance de `verify-persistent-auth.mjs` también incluye `/app` y revisión; la ruta `/app` expiró en una espera de persistencia. La PWA DEMO se valida por separado con `verify:demo`, que volvió a pasar en esta auditoría.
- El build de Workspace compiló desde `/tmp/arcoenergy-crm-check`. Para la PWA, Vite generó el bundle en `/tmp/arcoenergy-pwa-demo-build`; el build estándar no pudo limpiar `frontend/dist` porque ese directorio generado pertenece a `root` (`EACCES`). Es una limitación de permisos del entorno local.
