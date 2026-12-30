# Desarrollo local de Arco Energy

## Inicio rápido

Requisito: Docker Engine con Docker Compose v2 y conexión a Internet la primera vez. Desde la raíz del repositorio:

```bash
./dev up
```

El primer inicio construye las imágenes y descarga dependencias; las siguientes veces reutiliza las imágenes y los volúmenes de dependencias. Los cambios en `frontend`, `crm`, `seo` y `backend` se reflejan en caliente. El comando espera que todos los servicios estén sanos y aplica automáticamente el conjunto de datos DEMO idempotente.

| Experiencia | URL |
| --- | --- |
| Sitio público SEO/GEO | <http://localhost:18081/> |
| Workspace | <http://localhost:18081/workspace> |
| PWA | <http://localhost:18081/app/> |
| CRM | <http://localhost:18081/crm/> |
| API | <http://localhost:18081/api/health> |

`./dev up` imprime las direcciones efectivas de este checkout. `.env.local` puede asignar un puerto o bind local distinto al predeterminado `18081`.

En el servidor Vite de desarrollo, `/app/?demo=1` conserva el recorrido DEMO local. `/app/?auth=1` abre el mismo Home Agentical con sesión para probar GM Agent y el catálogo de actividades por organización; `/app/?auth=app` abre la aplicación autenticada estándar. La sesión local se inicia con las credenciales que imprime `./dev credentials`.

Las credenciales locales se generan al primer inicio y se muestran con `./dev credentials`. El usuario es ficticio (`demo@arcoenergy.test`) y solo existe en la base de datos local. `.env.local` y `.local-credentials` tienen permisos privados y están ignorados por Git.

## Comandos de trabajo

```bash
./dev status       # salud de servicios
./dev logs         # logs del stack
./dev logs backend # logs de un servicio
./dev seed         # vuelve a aplicar las filas DEMO de forma idempotente
./dev down         # detiene servicios y conserva la base de datos
```

La base de datos usa un volumen Docker llamado `arcoenergy-local_postgres_data`. El dataset agrega únicamente filas identificadas como DEMO y usa IDs estables; volver a ejecutar `./dev seed` actualiza esa fixture, no borra ni reemplaza registros existentes.

## Flujo compartido para sesiones de desarrollo

Todas las sesiones de Codex deben trabajar desde la raíz de este mismo checkout y usar `./dev up` para la vista local. No deben crear cuentas en DEV, usar datos reales ni desplegar mientras construyen un módulo. El CRM, PWA, web y API comparten una sola base local para que los módulos relacionados puedan revisarse juntos. Antes de integrar, cada cambio sigue el flujo habitual: rama desde `dev`, revisión/CI y PR hacia `dev`; el entorno remoto sirve para comprobar la integración final.

Si varias sesiones editan archivos distintos, el servidor actualiza la vista al guardar. Para revisar una rama aislada, se cambia el checkout compartido a esa rama de forma coordinada; no se levanta una segunda instancia sobre los mismos puertos.

## Alternativa de integración

`compose.yaml` continúa siendo la composición de ejecución compilada, y `compose.local.yaml` aporta servidores de desarrollo con HMR. Para comprobar imágenes de producción localmente se puede usar la composición base:

```bash
docker compose --profile hybrid up --build
```

Esto no despliega ni modifica Coolify/DEV. Las credenciales externas de Drive, WhatsApp, agente u otros servicios no se copian al entorno local; la aplicación conserva sus rutas de fallback cuando esas integraciones no están configuradas.
