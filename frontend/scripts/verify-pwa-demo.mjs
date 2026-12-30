import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const baseUrl = process.env.ARCOENERGY_PWA_DEMO_URL || 'http://127.0.0.1:18081/app/?demo=1';
const chromeBin = process.env.CHROME_BIN || 'google-chrome';
const timeoutMs = Number(process.env.PWA_DEMO_TIMEOUT_MS || 30_000);
const cdpEndpoint = process.env.PWA_DEMO_CDP_URL;
const reuseTarget = process.env.PWA_DEMO_REUSE_TARGET === '1';
const resetDemoStore = process.env.PWA_DEMO_RESET === '1';
const screenshotsEnabled = process.argv.includes('--screenshots');
const artifactsDirArg = process.argv.indexOf('--artifacts-dir');
const artifactsDir = artifactsDirArg >= 0
  ? process.argv[artifactsDirArg + 1]
  : '/tmp/arcoenergy-pwa-demo-artifacts';

function fail(message) {
  throw new Error(message);
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function waitForJson(url, child, deadline) {
  let lastError;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) fail(`Chrome exited with status ${child.exitCode}.`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return response.json();
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  fail(`Chrome DevTools did not become ready: ${lastError}`);
}

async function main() {
  const port = cdpEndpoint ? null : await freePort();
  const profile = cdpEndpoint ? null : await mkdtemp(join(tmpdir(), 'arcoenergy-pwa-demo-chrome-'));
  const child = cdpEndpoint ? null : spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-extensions',
    '--no-first-run', '--disable-background-networking', '--disable-sync',
    `--user-data-dir=${profile}`, '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${port}`, 'about:blank',
  ], { stdio: 'ignore' });
  let socket;
  try {
    const deadline = Date.now() + timeoutMs;
    const devtoolsUrl = cdpEndpoint || `http://127.0.0.1:${port}`;
    await waitForJson(`${devtoolsUrl}/json/version`, child, deadline);
    let target;
    if (reuseTarget) {
      const targetsResponse = await fetch(`${devtoolsUrl}/json/list`);
      const targets = targetsResponse.ok ? await targetsResponse.json() : [];
      const expected = new URL(baseUrl);
      target = targets.find(item => {
        if (item.type !== 'page') return false;
        try {
          const candidate = new URL(item.url);
          return candidate.origin === expected.origin
            && candidate.pathname.startsWith(expected.pathname)
            && candidate.searchParams.get('demo') === '1';
        } catch { return false; }
      });
      if (!target) fail(`No open PWA DEMO page found at ${expected.origin}${expected.pathname}. Launch the installed DEMO app first.`);
    } else {
      const targetResponse = await fetch(`${devtoolsUrl}/json/new?about:blank`, { method: 'PUT' });
      if (!targetResponse.ok) fail(`Chrome could not create a DevTools page: HTTP ${targetResponse.status}.`);
      target = await targetResponse.json();
    }
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });

    let nextId = 0;
    const pending = new Map();
    const requests = [];
    const errors = [];
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (!message.id) {
        if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
        if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
        return;
      }
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result || {});
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) fail(result.exceptionDetails.text || 'Page evaluation failed.');
      return result.result?.value;
    };
    const waitFor = async (expression, description) => {
      const waitDeadline = Date.now() + timeoutMs;
      let lastValue;
      while (Date.now() < waitDeadline) {
        lastValue = await evaluate(expression);
        if (lastValue) return lastValue;
        await new Promise(resolve => setTimeout(resolve, 120));
      }
      const page = await evaluate("JSON.stringify({path:location.pathname,status:document.querySelector('.pwa-demo-workbench-status')?.outerHTML,fields:[...document.querySelectorAll('.pwa-demo-workbench-activity-content select,.pwa-demo-workbench-activity-content input')].map(item=>({value:item.value,checked:item.checked})),body:document.body?.innerText?.slice(-900),details:document.querySelector('.pwa-demo-workbench-details-toggle')?.outerHTML})");
      fail(`Timed out waiting for ${description}; last page state: ${JSON.stringify(lastValue)}; page: ${page}.`);
    };
    const click = async text => {
      const literal = JSON.stringify(text);
      const found = await evaluate(`(() => {
        const buttons = [...document.querySelectorAll('button')];
        const button = buttons.find(item => (item.innerText.trim().includes(${literal}) || item.getAttribute('aria-label')?.includes(${literal})) && !item.disabled && item.getClientRects().length);
        if (!button) return false;
        button.click();
        return true;
      })()`);
      if (!found) fail(`Could not click an enabled visible button containing “${text}”; buttons=${await evaluate("JSON.stringify([...document.querySelectorAll('button')].filter(button=>button.getClientRects().length).map(button=>({text:button.innerText.trim(),disabled:button.disabled})).slice(-16))")}; body=${await evaluate("document.body?.innerText?.slice(-800)")}.`);
      await new Promise(resolve => setTimeout(resolve, 200));
    };
    const clickActivityTab = async () => {
      const rect = await evaluate("(() => {const button=document.querySelector('.pwa-demo-workbench-details-toggle');if(!button)return null;const box=button.getBoundingClientRect();return{x:box.x+box.width/2,y:box.y+box.height/2};})()");
      if (!rect) fail('The activity details control was not available in the workbench.');
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
      await new Promise(resolve => setTimeout(resolve, 120));
      if (!await evaluate("Boolean(document.querySelector('.pwa-demo-workbench-activity-content'))")) await evaluate("document.querySelector('.pwa-demo-workbench-details-toggle')?.click()");
      await waitFor("Boolean(document.querySelector('.pwa-demo-workbench-activity-content'))", 'activity details expansion');
    };
    const fill = async (selector, value) => {
      const literal = JSON.stringify(String(value));
      const fieldType = await evaluate(`(() => {
        const element = document.querySelector(${JSON.stringify(selector)});
        if (!element) return null;
        if (element instanceof HTMLSelectElement) {
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(element, ${literal});
          element.dispatchEvent(new Event('input', { bubbles: true }));
          element.dispatchEvent(new Event('change', { bubbles: true }));
          return 'select';
        }
        element.focus();
        if (typeof element.select === 'function') element.select();
        return 'text';
      })()`);
      if (!fieldType) fail(`Could not fill ${selector}.`);
      if (fieldType === 'text') {
        await send('Input.insertText', { text: String(value) });
        await new Promise(resolve => setTimeout(resolve, 120));
      }
    };
    const setViewport = (width, height = 844) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    const currentStore = () => evaluate("JSON.parse(localStorage.getItem('arcoenergy-spatial-demo-v1') || 'null')");
    const capturedScreenshots = [];
    const checkpoint = async (name) => {
      console.log(`[${name}] listo`);
      if (!screenshotsEnabled) return;
      await mkdir(artifactsDir, { recursive: true });
      const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      const filename = `${name.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.png`;
      const path = join(artifactsDir, filename);
      await writeFile(path, Buffer.from(screenshot.data, 'base64'));
      capturedScreenshots.push(path);
      console.log(`  captura: ${path}`);
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Network.setExtraHTTPHeaders', { headers: { 'ngrok-skip-browser-warning': 'true' } });
    await setViewport(390);
    if (resetDemoStore) await evaluate("localStorage.removeItem('arcoenergy-spatial-demo-v1'); localStorage.removeItem('arcoenergy-pwa-demo-drafts-v1')");
    await send('Page.navigate', { url: baseUrl });
    await waitFor("document.readyState === 'complete' && document.body?.innerText.includes('¿Qué necesitas resolver?')", 'home render');
    if (await evaluate("document.body.innerText.includes('DEMO')")) fail('PWA home exposes the internal DEMO marker in visible copy.');
    await waitFor("document.querySelector('link[rel=manifest]')?.href.includes('manifest.demo.webmanifest')", 'install manifest');
    const installManifest = await evaluate("fetch(document.querySelector('link[rel=manifest]').href).then(response => response.json()).then(manifest => ({startUrl: manifest.start_url, display: manifest.display, name: manifest.name}))");
    if (installManifest.startUrl !== '/app/' || installManifest.display !== 'standalone') fail(`DEMO install manifest is not standalone: ${JSON.stringify(installManifest)}.`);
    await checkpoint('inicio-hoy-demo');

    const homeWidths = [];
    for (const width of [320, 390, 430]) {
      await setViewport(width);
      homeWidths.push(await evaluate('({viewport: innerWidth, body: document.body.scrollWidth, document: document.documentElement.scrollWidth})'));
    }
    await setViewport(390);
    if (homeWidths.some(item => item.body > item.viewport || item.document > item.viewport)) fail(`Home has horizontal overflow: ${JSON.stringify(homeWidths)}.`);

    // PWA-01: assigned installation, materials, checklist, and consumption.
    await fill('.pwa-demo-home-composer textarea', 'Ayúdame a revisar la instalación');
    const submittedHomePrompt = await evaluate("(() => { const button=document.querySelector('.pwa-demo-home-composer button[type=submit]'); if (!button || button.disabled) return false; button.click(); return true; })()");
    if (!submittedHomePrompt) fail('Home agent composer did not accept the installation prompt.');
    await waitFor("document.body.innerText.includes('Trabajo de instalación')", 'installation workbench');
    if (await evaluate("document.body.innerText.includes('DEMO')")) fail('Installation conversation exposes the internal DEMO marker in visible copy.');
    if (await evaluate("Boolean(document.querySelector('.pwa-demo-nav'))")) fail('Bottom navigation remained available behind the workbench.');
    const workbenchWidths = [];
    for (const width of [320, 390, 430]) {
      await setViewport(width);
      workbenchWidths.push(await evaluate('({viewport: innerWidth, body: document.body.scrollWidth, document: document.documentElement.scrollWidth})'));
    }
    await setViewport(390);
    if (workbenchWidths.some(item => item.body > item.viewport || item.document > item.viewport)) fail(`Workbench has horizontal overflow: ${JSON.stringify(workbenchWidths)}.`);
    const keyboardFit = await (async () => {
      await setViewport(390, 520);
      const result = await evaluate(`(() => {
        const composer = document.querySelector('.pwa-demo-workbench-composer-wrap')?.getBoundingClientRect();
        const footer = document.querySelector('.pwa-demo-workbench-footer')?.getBoundingClientRect();
        const viewportTolerance = 1;
        return { height: innerHeight, visualHeight: visualViewport?.height, composerRect: composer ? { top: composer.top, bottom: composer.bottom } : null, footerRect: footer ? { top: footer.top, bottom: footer.bottom } : null, composerVisible: Boolean(composer && composer.top >= -viewportTolerance && composer.bottom <= innerHeight + viewportTolerance), footerVisible: Boolean(footer && footer.top >= -viewportTolerance && footer.bottom <= innerHeight + viewportTolerance), documentWidth: document.documentElement.scrollWidth };
      })()`);
      await setViewport(390);
      if (!result.composerVisible || !result.footerVisible || result.documentWidth > 390) fail(`Workbench controls do not fit a keyboard-height viewport: ${JSON.stringify(result)}.`);
      return result;
    })();
    await clickActivityTab();
    const materialsVisible = await evaluate("document.body.innerText.includes('Verificar materiales') && document.body.innerText.includes('Faltante')");
    if (!materialsVisible) fail('Assigned materials and the shortage state were not shown.');
    const checked = await evaluate(`(() => {
      const input = [...document.querySelectorAll('.pwa-demo-checklist input')].find(item => !item.checked);
      if (!input) return false;
      input.click();
      return true;
    })()`);
    if (!checked) fail('No pending installation checklist step was available.');
    await fill('.pwa-demo-field select', 'consumption');
    await fill('.pwa-demo-field input[type="number"]', '2');
    await click('Revisar cambios');
    await waitFor("document.querySelector('.pwa-demo-workbench-status')?.dataset.state === 'proposal'", 'installation proposal');
    await checkpoint('pwa-01-instalacion-propuesta');
    await click('Editar propuesta');
    await waitFor("document.querySelector('.pwa-demo-workbench-status')?.dataset.state === 'ready'", 'installation proposal returned to edit');
    await click('Revisar cambios');
    await waitFor("document.querySelector('.pwa-demo-workbench-status')?.dataset.state === 'proposal'", 'edited installation proposal');
    await click('Confirmar propuesta');
    await waitFor("document.body.innerText.includes('Resultado guardado en este dispositivo')", 'installation result');
    const installationState = await currentStore();
    if (!installationState.operations.some(item => item.kind === 'consumption') || !installationState.operations.some(item => item.kind === 'checklist')) fail('Installation confirmation did not persist checklist and consumption operations.');
    if (installationState.materials.find(item => item.id === 'material-demo-panel-550w')?.availableQuantity !== 32) fail('The DEMO stock quantity did not update after consumption.');
    await checkpoint('pwa-01-instalacion-confirmada');
    await click('Volver al contexto');
    await waitFor("document.body.innerText.includes('Tu operación')", 'return to Today');

    // PWA-02: an expense can be cancelled without writing, then reviewed and confirmed.
    await click('Registrar gasto');
    await clickActivityTab();
    await fill('.pwa-demo-field input[type="number"]', '260');
    await fill('.pwa-demo-field textarea', 'Compra de cable de prueba');
    await click('Cancelar');
    await waitFor("document.body.innerText.includes('La propuesta se canceló')", 'expense cancellation');
    if ((await currentStore()).expenses.length !== 0) fail('Cancelling an expense changed the DEMO store.');
    await click('Volver al contexto');
    await click('Registrar gasto');
    await clickActivityTab();
    await fill('.pwa-demo-field input[type="number"]', '260');
    await fill('.pwa-demo-field textarea', 'Compra de cable de prueba');
    await click('Revisar gasto');
    await waitFor("document.querySelector('.pwa-demo-workbench-status')?.dataset.state === 'proposal'", 'expense proposal');
    await checkpoint('pwa-02-gasto-propuesta');
    await click('Confirmar propuesta');
    await waitFor("document.body.innerText.includes('Resultado guardado en este dispositivo')", 'expense result');
    if ((await currentStore()).expenses.length !== 1) fail('Confirmed field expense is missing from the DEMO store.');
    await checkpoint('pwa-02-gasto-confirmado');
    await click('Volver al contexto');

    // PWA-04: sales profile prepares a manually editable mobile quote.
    await fill('.pwa-demo-profile select', 'ventas');
    await click('Preparar cotización');
    await clickActivityTab();
    await fill('.pwa-demo-field input[type="number"]', '12');
    await click('Preparar propuesta');
    await waitFor("document.querySelector('.pwa-demo-workbench-status')?.dataset.state === 'proposal' && document.body.innerText.includes('Altamira')", 'quote proposal and location');
    await checkpoint('pwa-04-cotizacion-propuesta');
    await click('Confirmar propuesta');
    await waitFor("document.body.innerText.includes('Resultado guardado en este dispositivo')", 'quote result');
    if ((await currentStore()).quotes.length !== 3) fail('Confirmed quote is missing from the DEMO quote list.');
    await checkpoint('pwa-04-cotizacion-confirmada');
    await click('Volver al contexto');

    // PWA-03: local queue, reconnect, and recoverable conflict.
    await fill('.pwa-demo-profile select', 'instalador');
    await click('Simular sin conexión');
    await click('Abrir trabajo');
    await clickActivityTab();
    await fill('.pwa-demo-field select', 'consumption');
    await fill('.pwa-demo-field input[type="number"]', '1');
    await click('Revisar cambios');
    await waitFor("document.querySelector('.pwa-demo-workbench-status')?.dataset.state === 'proposal'", 'offline operation proposal');
    await click('Confirmar propuesta');
    await waitFor("document.body.innerText.includes('Resultado guardado en este dispositivo')", 'offline operation result');
    await click('Volver al contexto');
    if (!(await currentStore()).operations.some(item => item.status === 'pending')) fail('Offline operation did not remain pending.');
    await click('Recuperar conexión');
    await waitFor("!JSON.parse(localStorage.getItem('arcoenergy-spatial-demo-v1')).operations.some(item => item.status === 'pending')", 'sync state after reconnect');
    await click('Más');
    await click('Simular conflicto recuperable');
    await waitFor("document.body.innerText.includes('Hay dos versiones de esta captura')", 'recoverable conflict panel');
    await click('Conservar captura local');
    await waitFor("!document.body.innerText.includes('Hay dos versiones de esta captura')", 'conflict resolution');

    // PWA-06: loading/error/empty recovery controls remain reachable.
    await click('Simular error');
    await waitFor("document.body.innerText.includes('No se pudo abrir esta vista')", 'error state');
    await click('Reintentar');
    await waitFor("document.body.innerText.includes('Tu operación')", 'error retry');
    await click('Más');
    await click('Simular vacío');
    await waitFor("document.body.innerText.includes('Sin actividades en esta vista')", 'empty state');
    await click('Ir a Hoy');
    await waitFor("document.body.innerText.includes('Tu operación')", 'empty-state recovery');
    await click('Más');
    await click('Simular carga');
    await waitFor("document.body.innerText.includes('Cargando actividad')", 'loading state');
    await click('Volver a Hoy');
    await waitFor("document.body.innerText.includes('Tu operación')", 'loading-state exit');

    const apiRequests = requests.filter(url => {
      try { return new URL(url).pathname === '/api' || new URL(url).pathname.startsWith('/api/'); } catch { return false; }
    });
    if (apiRequests.length) fail(`DEMO mode made API requests: ${apiRequests.join(', ')}.`);
    if (errors.length) fail(`Browser exceptions: ${errors.join(' | ')}.`);
    console.log(JSON.stringify({
      result: 'PASS',
      url: baseUrl,
      scenarios: ['PWA-01 installation/materials/checklist/consumption', 'PWA-02 expense cancel/review/confirm', 'PWA-03 offline/reconnect/conflict', 'PWA-04 quote review/confirm', 'PWA-06 loading/error/empty recovery'],
      homeViewports: homeWidths,
      workbenchViewports: workbenchWidths,
      keyboardFit,
      apiRequests: apiRequests.length,
      browserExceptions: errors.length,
      screenshots: capturedScreenshots,
    }, null, 2));
  } finally {
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    if (child) {
      child.kill('SIGTERM');
      await new Promise(resolve => {
        if (child.exitCode !== null) return resolve();
        child.once('exit', resolve);
        setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 3000).unref();
      });
    }
    if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  }
}

main().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
