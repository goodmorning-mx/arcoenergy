# ArcoEnergy

Solar sales and field operations for the ArcoEnergy team. The DEV product has three independent experiences on the GoodMorning Factory hybrid profile:

- Public SEO/GEO website: `/` — service information for Tampico, Ciudad Madero and Altamira.
- Mobile field and sales PWA: `/app/` — separate React app using `gm-pwa` and `gm-auth`.
- Desktop CRM: `/crm/` — separate React app using `gm-auth`.
- Shared FastAPI service: `/api/` — PostgreSQL, authentication, role permissions and ArcoEnergy domain endpoints.

The product uses authenticated user accounts and organization data; it does not seed sample customers, quotes, inventory or installations. Pricing and equipment mappings must be entered and approved by ArcoEnergy before commercial quotes can be issued.

## Integrations with pending configuration

PDFs can be generated and downloaded. Google Drive requires the customer's folder policy and credentials before documents are stored externally. WhatsApp opens a prefilled `wa.me` link for an employee to send. Contract templates, ID document handling, electronic signatures and facial verification need a selected provider and legal/security review. Automatic electricity bill analysis is a later phase.

## Local development

```bash
./dev up
```

- Site: <http://localhost:18081/>
- PWA: <http://localhost:18081/app/>
- CRM: <http://localhost:18081/crm/>
- API: <http://localhost:18081/api/health>

The command starts hot-reload servers for all three frontends and the API, waits for health checks, applies database migrations and inserts repeatable DEMO data. Local credentials are generated privately and can be read with `./dev credentials`. Use `./dev down` to stop the stack while preserving the database. See [local development](docs/local-development.md) for the shared session workflow and all commands.

DEV/PROD are separately managed Factory and Coolify resources. The product manifest in the Factory repository owns the hybrid routes, app resources, module pins and generated runtime bindings.

## Verify changes

```bash
cd frontend && npm ci && npm run typecheck && npm run build
cd crm && npm ci && npm run typecheck && npm run build
cd seo && npm ci && npm run typecheck && npm run build
cd backend && pip install -r requirements.txt && python -m pytest
docker compose --profile hybrid config
```

Read [architecture](docs/architecture.md), [development](docs/development.md), [deployment](docs/deployment.md) and [rollback](docs/rollback.md) for more detail. Changes target `dev` through reviewable feature branches; `main` remains production.
