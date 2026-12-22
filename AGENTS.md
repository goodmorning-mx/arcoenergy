# GoodMorning MVP Template Agent Instructions

## Arco Energy Spatial UI
- Before changing CRM Spatial UI, read [`docs/design/spatial-workspace-contract.md`](docs/design/spatial-workspace-contract.md) and [`docs/design/spatial-ui-ux-agent.md`](docs/design/spatial-ui-ux-agent.md).
- Treat `SpatialWorkspace` as the operating-system shell: it owns shared navigation, module title placement, global agent controls, and transitions. Module views provide their own data surfaces and callbacks.
- Use `SpatialEntityModal` for existing-record details. Its close control belongs to the shell layer outside the entity card. Keep agentic chat/preview as a separate action surface.
- When assigned a module, declare its component/style files first. Navigation and routing are shared integration points; edit only the assigned module's entries and coordinate if `App.tsx` or the shell has concurrent changes.
- Work in the shared local checkout and preserve hot reload. Do not stop or restart the shared stack while other sessions may be using it.

## Branching and pull requests
- `main` is production and must remain deployable.
- `dev` is the integrated development branch.
- Create feature branches from `dev`.
- Open normal pull requests toward `dev`.
- Open release pull requests from `dev` to `main`.
- Do not push directly to `main`.

## Verification and reporting
- Run the relevant checks before reporting work as complete.
- Report every command run and its result.
- Call out any check that could not run and explain the environment limitation.
- Confirm that no real secrets, credentials, tokens, or production identifiers were added.

## Safety and approvals
- Do not perform destructive operations without explicit approval.
- Do not run production operations, migrations, deploys, rollbacks, or infrastructure changes without explicit approval.
- Do not fabricate infrastructure details, credentials, application IDs, server names, or deployment status.
