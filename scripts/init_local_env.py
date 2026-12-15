#!/usr/bin/env python3
"""Create private, disposable local credentials from .env.example."""

from pathlib import Path
import secrets

root = Path(__file__).resolve().parents[1]
env_path = root / ".env.local"
credentials_path = root / ".local-credentials"

if env_path.exists():
    raise SystemExit(0)

values = {
    "APP_ENV": "development",
    "AUTH_JWT_SECRET": secrets.token_urlsafe(48),
    "ADMIN_BOOTSTRAP_EMAIL": "demo@arcoenergy.test",
    "ADMIN_BOOTSTRAP_PASSWORD": secrets.token_urlsafe(18),
    "CORS_ORIGINS": "http://localhost:18081",
}
lines = (root / ".env.example").read_text().splitlines()
seen = set()
for index, line in enumerate(lines):
    if "=" not in line or line.lstrip().startswith("#"):
        continue
    key = line.split("=", 1)[0]
    if key in values:
        lines[index] = f"{key}={values[key]}"
        seen.add(key)
lines.extend(f"{key}={value}" for key, value in values.items() if key not in seen)
env_path.write_text("\n".join(lines) + "\n")
env_path.chmod(0o600)
credentials_path.write_text(
    "Cuenta local ficticia de desarrollo (solo para esta base de datos local)\n"
    f"Correo: {values['ADMIN_BOOTSTRAP_EMAIL']}\n"
    f"Contraseña: {values['ADMIN_BOOTSTRAP_PASSWORD']}\n"
)
credentials_path.chmod(0o600)
print("Configuración local creada en .env.local y credenciales en .local-credentials")
