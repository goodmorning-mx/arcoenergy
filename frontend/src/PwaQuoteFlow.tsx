import { useState } from "react";
import "./pwa-quote-flow.css";

export type PwaQuoteCustomer = {
  id: string;
  name: string;
  city: string;
};

export type PwaQuoteSelection = {
  customerId: string;
  panelCount: number;
  inverter: string;
  paymentMethod: "Contado" | "Crédito";
  total: number;
};

type Props = {
  customers: PwaQuoteCustomer[];
  onClose: () => void;
  onConfirm: (quote: PwaQuoteSelection) => void;
};

const money = (amount: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(amount);

const steps = ["Referencia", "Sistema", "Revisión"];

export default function PwaQuoteFlow({ customers, onClose, onConfirm }: Props) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [customerId, setCustomerId] = useState(customers[0]?.id || "");
  const [panelCount, setPanelCount] = useState(8);
  const [inverter, setInverter] = useState("Inversor residencial 5 kW");
  const [paymentMethod, setPaymentMethod] = useState<"Contado" | "Crédito">(
    "Contado",
  );
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");
  const selectedCustomer = customers.find((item) => item.id === customerId);
  const total =
    panelCount * 5550 + (inverter.includes("8 kW") ? 13500 : 9500) + 12000;

  const next = () => {
    setError("");
    setStep((current) => Math.min(2, current + 1));
  };

  const save = async () => {
    if (!customerId || !inverter) {
      setError("Elige el cliente y el sistema para continuar.");
      setStep(1);
      return;
    }
    setSaving(true);
    setError("");
    try {
      onConfirm({ customerId, panelCount, inverter, paymentMethod, total });
      setFinished(true);
    } catch {
      setError("No se pudo guardar la propuesta. Tus selecciones siguen aquí.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pwa-quote-flow-backdrop">
      <section
        className="pwa-quote-flow"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-quote-flow-title"
      >
        <header className="pwa-quote-flow-header">
          <button
            type="button"
            className="pwa-quote-flow-close"
            onClick={onClose}
            aria-label={finished ? "Volver a Home" : "Cerrar cotizador"}
          >
            {finished ? "←" : "×"}
          </button>
          <div className="pwa-quote-flow-brand">ARCOENERGY · COTIZADOR AI</div>
          <div
            className="pwa-quote-flow-progress"
            aria-label={`Paso ${finished ? 3 : step + 1} de 3`}
          >
            {steps.map((label, index) => (
              <span
                key={label}
                className={index <= (finished ? 2 : step) ? "is-active" : ""}
                aria-hidden="true"
              />
            ))}
          </div>
        </header>

        {finished ? (
          <main
            className="pwa-quote-flow-content is-finished"
            aria-live="polite"
          >
            <div className="pwa-quote-flow-success-mark" aria-hidden="true">
              ✓
            </div>
            <span className="pwa-quote-flow-kicker">PROPUESTA LISTA</span>
            <h1 id="pwa-quote-flow-title">Ya quedó guardada</h1>
            <p>
              La propuesta para {selectedCustomer?.name || "el cliente"} quedó
              en la actividad local. No se ha compartido con el cliente.
            </p>
            <div className="pwa-quote-flow-result">
              <span>
                {panelCount} paneles · {inverter}
              </span>
              <strong>{money(total)}</strong>
              {file && (
                <small>
                  {file.name} se mantuvo como referencia en esta sesión.
                </small>
              )}
            </div>
            <button
              className="pwa-quote-flow-primary"
              type="button"
              onClick={onClose}
            >
              Volver a Home <span aria-hidden="true">→</span>
            </button>
          </main>
        ) : (
          <>
            <main className="pwa-quote-flow-content" key={step}>
              <div className="pwa-quote-flow-agent" aria-live="polite">
                <span className="pwa-quote-flow-agent-mark" aria-hidden="true">
                  ✦
                </span>
                <p>
                  {step === 0
                    ? "¿Tienes un recibo o una referencia para esta propuesta? Puedes agregarlo ahora o seguir sin archivo."
                    : step === 1
                      ? "Ahora armemos el sistema. Puedes cambiar cada dato antes de revisar el importe."
                      : "Revisemos juntos el cliente, los componentes y la estimación antes de guardarla."}
                </p>
              </div>

              {step === 0 && (
                <section className="pwa-quote-flow-slide">
                  <span className="pwa-quote-flow-kicker">
                    PASO 1 · REFERENCIA
                  </span>
                  <h1 id="pwa-quote-flow-title">Empecemos con el contexto</h1>
                  <p className="pwa-quote-flow-description">
                    Selecciona un recibo o una imagen si quieres tenerlo a mano
                    durante la captura.
                  </p>
                  <label className="pwa-quote-file-picker">
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      onChange={(event) =>
                        setFile(event.target.files?.[0] || null)
                      }
                    />
                    <span className="pwa-quote-file-icon" aria-hidden="true">
                      ＋
                    </span>
                    <span>
                      <strong>
                        {file ? "Cambiar archivo" : "Elegir archivo"}
                      </strong>
                      <small>PDF o imagen · selección local</small>
                    </span>
                  </label>
                  {file && (
                    <div className="pwa-quote-file-selected" role="status">
                      <span aria-hidden="true">▤</span>
                      <span>
                        <strong>{file.name}</strong>
                        <small>
                          {Math.max(1, Math.round(file.size / 1024))} KB · vista
                          local
                        </small>
                      </span>
                      <button
                        type="button"
                        onClick={() => setFile(null)}
                        aria-label="Quitar archivo"
                      >
                        ×
                      </button>
                    </div>
                  )}
                  <p className="pwa-quote-flow-local-note">
                    El archivo se muestra solo como referencia en esta sesión.
                    Su contenido no se analiza ni se comparte.
                  </p>
                </section>
              )}

              {step === 1 && (
                <section className="pwa-quote-flow-slide">
                  <span className="pwa-quote-flow-kicker">
                    PASO 2 · SISTEMA
                  </span>
                  <h1 id="pwa-quote-flow-title">¿Qué vamos a cotizar?</h1>
                  {file && (
                    <div className="pwa-quote-flow-file-chip">
                      ▤ {file.name}
                    </div>
                  )}
                  <label className="pwa-quote-flow-field">
                    Cliente
                    <select
                      value={customerId}
                      onChange={(event) => setCustomerId(event.target.value)}
                    >
                      {customers.map((customer) => (
                        <option value={customer.id} key={customer.id}>
                          {customer.name} · {customer.city}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="pwa-quote-flow-field">
                    Cantidad de paneles
                    <div className="pwa-quote-stepper">
                      <button
                        type="button"
                        aria-label="Quitar un panel"
                        disabled={panelCount <= 4}
                        onClick={() =>
                          setPanelCount((count) => Math.max(4, count - 1))
                        }
                      >
                        −
                      </button>
                      <strong>{panelCount}</strong>
                      <button
                        type="button"
                        aria-label="Agregar un panel"
                        disabled={panelCount >= 20}
                        onClick={() =>
                          setPanelCount((count) => Math.min(20, count + 1))
                        }
                      >
                        ＋
                      </button>
                    </div>
                  </label>
                  <label className="pwa-quote-flow-field">
                    Inversor
                    <select
                      value={inverter}
                      onChange={(event) => setInverter(event.target.value)}
                    >
                      <option>Inversor residencial 5 kW</option>
                      <option>Inversor residencial 8 kW</option>
                    </select>
                  </label>
                  <label className="pwa-quote-flow-field">
                    Forma de pago
                    <select
                      value={paymentMethod}
                      onChange={(event) =>
                        setPaymentMethod(
                          event.target.value as "Contado" | "Crédito",
                        )
                      }
                    >
                      <option>Contado</option>
                      <option>Crédito</option>
                    </select>
                  </label>
                </section>
              )}

              {step === 2 && (
                <section className="pwa-quote-flow-slide">
                  <span className="pwa-quote-flow-kicker">
                    PASO 3 · REVISIÓN
                  </span>
                  <h1 id="pwa-quote-flow-title">Así va tu propuesta</h1>
                  <div className="pwa-quote-flow-review">
                    <div>
                      <span>Cliente</span>
                      <strong>
                        {selectedCustomer?.name || "Selecciona un cliente"}
                      </strong>
                      <small>{selectedCustomer?.city}</small>
                    </div>
                    <div>
                      <span>Sistema</span>
                      <strong>{panelCount} paneles solares</strong>
                      <small>{inverter}</small>
                    </div>
                    <div>
                      <span>Forma de pago</span>
                      <strong>{paymentMethod}</strong>
                    </div>
                    <div className="is-total">
                      <span>Importe estimado</span>
                      <strong>{money(total)}</strong>
                      <small>
                        Estimación local; revisa el alcance antes de compartir.
                      </small>
                    </div>
                    {file && (
                      <div>
                        <span>Referencia de esta sesión</span>
                        <strong>{file.name}</strong>
                        <small>El archivo no se agregó al registro.</small>
                      </div>
                    )}
                  </div>
                  <button
                    className="pwa-quote-flow-edit"
                    type="button"
                    onClick={() => setStep(1)}
                  >
                    Editar datos
                  </button>
                </section>
              )}
              {error && (
                <p className="pwa-quote-flow-error" role="alert">
                  {error}
                </p>
              )}
            </main>

            <footer className="pwa-quote-flow-footer">
              {step > 0 ? (
                <button
                  className="pwa-quote-flow-back"
                  type="button"
                  onClick={() => setStep((current) => current - 1)}
                >
                  Atrás
                </button>
              ) : (
                <button
                  className="pwa-quote-flow-back"
                  type="button"
                  onClick={onClose}
                >
                  Cancelar
                </button>
              )}
              <button
                className="pwa-quote-flow-primary"
                type="button"
                disabled={saving || (step === 1 && !customerId)}
                onClick={step < 2 ? next : save}
              >
                {saving
                  ? "Guardando…"
                  : step === 2
                    ? "Guardar propuesta"
                    : step === 0 && !file
                      ? "Continuar sin archivo"
                      : "Continuar"}
                <span aria-hidden="true">→</span>
              </button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}
