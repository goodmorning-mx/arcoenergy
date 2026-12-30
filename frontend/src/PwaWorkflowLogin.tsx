import { useEffect, useRef, useState, type FormEvent } from "react";
import "./pwa-workflow-login.css";

type Props = {
  busy?: boolean;
  error?: string;
  onSubmit: (email: string, password: string) => void;
  onCancel: () => void;
};

export default function PwaWorkflowLogin({
  busy = false,
  error = "",
  onSubmit,
  onCancel,
}: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const emailInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    emailInput.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, onCancel]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!busy && email.trim() && password) onSubmit(email.trim(), password);
  };

  return (
    <div className="pwa-workflow-login-backdrop">
      <section
        className="pwa-workflow-login"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-workflow-login-title"
        aria-describedby="pwa-workflow-login-description"
      >
        <header className="pwa-workflow-login-header">
          <span className="pwa-workflow-login-mark" aria-hidden="true">✦</span>
          <div>
            <h1 id="pwa-workflow-login-title">Inicia sesión</h1>
            <p id="pwa-workflow-login-description">
              Entra para diseñar actividades con GM Agent.
            </p>
          </div>
          <button
            className="pwa-workflow-login-close"
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Cerrar inicio de sesión"
          >
            ×
          </button>
        </header>

        <form className="pwa-workflow-login-form" onSubmit={submit}>
          <label htmlFor="pwa-workflow-login-email">Correo de trabajo</label>
          <input
            ref={emailInput}
            id="pwa-workflow-login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={busy}
          />

          <label htmlFor="pwa-workflow-login-password">Contraseña</label>
          <input
            id="pwa-workflow-login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={busy}
          />

          {error && <p className="pwa-workflow-login-error" role="alert">{error}</p>}

          <footer className="pwa-workflow-login-actions">
            <button
              className="pwa-workflow-login-cancel"
              type="button"
              onClick={onCancel}
              disabled={busy}
            >
              Cancelar
            </button>
            <button
              className="pwa-workflow-login-submit"
              type="submit"
              disabled={busy || !email.trim() || !password}
            >
              {busy ? "Entrando…" : "Continuar"}
              {!busy && <span aria-hidden="true">→</span>}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
