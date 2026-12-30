import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const baseUrl = process.env.ARCOENERGY_PWA_DEMO_URL || 'http://127.0.0.1:18081/app/?demo=1&profile=admin';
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
    const clickSelector = async selector => {
      const rect = await evaluate(`(() => {const element=document.querySelector(${JSON.stringify(selector)});if(!element)return null;const box=element.getBoundingClientRect();return{x:box.x+box.width/2,y:box.y+box.height/2};})()`);
      if (!rect) fail(`Could not find visible element ${selector}.`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
      await new Promise(resolve => setTimeout(resolve, 200));
    };
    const selectModule = async label => {
      const selected = await evaluate(`(() => {const button=[...document.querySelectorAll('.pwa-demo-module-nav-scroll button')].find(item=>item.innerText.trim()===${JSON.stringify(label)});if(!button)return false;button.click();return true;})()`);
      if (!selected) fail(`Could not select module ${label} from top navigation: ${await evaluate("JSON.stringify({title:document.querySelector('.pwa-demo-module-heading h1')?.innerText,buttons:[...document.querySelectorAll('.pwa-demo-module-nav-scroll button')].map(item=>item.innerText),body:document.body.innerText.slice(0,280)})")}.`);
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
      if (!fieldType) {
        const inputs = await evaluate("JSON.stringify([...document.querySelectorAll('.pwa-workflow-slide input,.pwa-workflow-slide select,.pwa-workflow-slide textarea')].map(item=>({id:item.id,type:item.type,label:item.closest('label')?.innerText})))");
        const screen = await evaluate("document.querySelector('.pwa-workflow-slide')?.innerText");
        fail(`Could not fill ${selector}; inputs=${inputs}; screen=${screen}.`);
      }
      if (fieldType === 'text') {
        await evaluate(`(() => {
          const element = document.querySelector(${JSON.stringify(selector)});
          if (!element) return false;
          const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, ${literal});
          element.dispatchEvent(new Event('input', { bubbles: true }));
          element.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        })()`);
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
    await evaluate(`localStorage.setItem('arcoenergy-pwa-demo-drafts-v1', JSON.stringify({
      'chat-create-customer-review': {id:'chat-create-customer-review',kind:'chat',state:'proposal',messages:[{id:'review-person',role:'person',text:'Quiero agregar un cliente',time:'10:00'},{id:'review-agent',role:'agent',text:'Revisa esta propuesta antes de confirmar.',time:'10:00'}],confirmation:{tool:'arcoenergy.create_customer',arguments:{name:'Ana López',phone:'8331234567',email:'ana@example.com',city:'Altamira',address:'Calle Sol 123'},summary:'Registrar a Ana López como cliente.',details:['Nombre y ciudad confirmados.'],intent_id:'demo-intent',confirmation_token:'demo-token',idempotency_key:'demo-idempotency'},composer:'',checklist:{},action:'checklist',materialId:'',quantity:'',returnCondition:'usable',amount:'',category:'Viáticos',description:'',receiptName:'',customerId:'',panelCount:8,inverter:'Inversor residencial 5 kW',paymentMethod:'Contado'}
    }))`);
    await send('Page.reload');
    await waitFor("document.readyState === 'complete' && document.body?.innerText.includes('¿Qué necesitas resolver?')", 'home render with local chat fixture');
    if (await evaluate("document.querySelector('.pwa-agentic-welcome')?.innerText.includes('DEMO')")) fail('PWA Agentical welcome exposes the internal DEMO marker in visible copy.');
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

    // Agentical empty Workbench follows the selected module's JSON suggestions.
    await clickSelector('.pwa-demo-home-composer textarea');
    await waitFor("Boolean(document.querySelector('.pwa-agentic-conversation-empty'))", 'empty Home Workbench');
    const homeSuggestionCount = await evaluate("document.querySelectorAll('.pwa-agentic-conversation-suggestions button').length");
    if (homeSuggestionCount < 2) fail(`Home Workbench did not render its prompt examples: ${homeSuggestionCount}.`);
    const emptyWorkbenchWidths = [];
    for (const width of [320, 390, 430]) {
      await setViewport(width);
      emptyWorkbenchWidths.push(await evaluate('({viewport: innerWidth, body: document.body.scrollWidth, document: document.documentElement.scrollWidth})'));
    }
    await setViewport(390);
    if (emptyWorkbenchWidths.some(item => item.body > item.viewport || item.document > item.viewport)) fail(`Empty Workbench has horizontal overflow: ${JSON.stringify(emptyWorkbenchWidths)}.`);
    const keyboardFit = await (async () => {
      await setViewport(390, 520);
      const result = await evaluate(`(() => {
        const conversation = document.querySelector('.pwa-agentic-conversation')?.getBoundingClientRect();
        const composer = document.querySelector('.pwa-demo-home-composer')?.getBoundingClientRect();
        return {height:innerHeight,conversationBottom:conversation?.bottom,composerTop:composer?.top,composerBottom:composer?.bottom,composerVisible:Boolean(composer&&composer.top>=0&&composer.bottom<=innerHeight),documentWidth:document.documentElement.scrollWidth};
      })()`);
      await setViewport(390);
      if (!result.composerVisible || result.documentWidth > 390) fail(`Empty Workbench does not fit a keyboard-height viewport: ${JSON.stringify(result)}.`);
      return result;
    })();
    await checkpoint('workbench-vacio-home');
    await click('Cerrar chat agentic');

    await selectModule('Ventas');
    await clickSelector('.pwa-demo-home-composer textarea');
    await waitFor("Boolean(document.querySelector('.pwa-agentic-conversation-empty')) && document.body.innerText.includes('Preparar cotización')", 'sales-specific Workbench prompts');
    const salesSuggestionCount = await evaluate("document.querySelectorAll('.pwa-agentic-conversation-suggestions button').length");
    if (salesSuggestionCount !== 1) fail(`Ventas Workbench should show only the Ventas suggestions: ${salesSuggestionCount}; nav=${await evaluate("JSON.stringify({title:document.querySelector('.pwa-demo-agentic-nav-title')?.innerText,active:[...document.querySelectorAll('.pwa-demo-module-nav-scroll button[aria-current=page]')].map(item=>item.innerText)})")}; ${await evaluate("document.body.innerText.slice(-500)")}.`);
    await click('Cerrar chat agentic');

    // A saved pre-contract workflow is upgraded in place instead of being hidden.
    await evaluate(`(() => {
      const legacy = {id:'legacy-customer-contact',title:'Contacto anterior',version:1,home:{label:'Rescatar actividad antigua',summary:'Revisar datos de un contacto guardado',icon:'◎'},slides:[{id:'details',title:'Datos del contacto',prompt:'Completa los datos del contacto.',fields:[{id:'legacy-name',type:'text',label:'Nombre',required:true},{id:'legacy-city',type:'text',label:'Ciudad',required:true}],tasks:[{id:'details-task',title:'Datos',fieldIds:['legacy-name','legacy-city']}]}],output:{kind:'document',title:'Contacto revisado',templateId:'legacy-contact',fields:{name:'legacy-name'}}};
      localStorage.setItem('arcoenergy-pwa-module-activities-v1:demo',JSON.stringify({clientes:[legacy]}));
      window.dispatchEvent(new Event('arcoenergy-pwa-activities-updated'));
      return true;
    })()`);

    await selectModule('Clientes');
    await clickSelector('.pwa-demo-home-composer textarea');
    await waitFor("Boolean(document.querySelector('.pwa-agentic-conversation-empty')) && document.body.innerText.includes('Registrar cliente')", 'customer-specific Workbench prompts');
    if (await evaluate("document.querySelectorAll('.pwa-agentic-conversation-suggestions button').length") !== 2) fail('Clientes Workbench did not show only its two module suggestions.');
    await click('Cerrar chat agentic');

    // PWA-01: client registration advances one field per screen to a separate editable review.
    const initialDocumentCount = (await currentStore()).documents.length;
    await click('Registrar cliente');
    await waitFor("Boolean(document.querySelector('.pwa-workflow[role=dialog]'))", 'register-customer workflow');
    const customerInputTypes = [];
    for (let step = 1; step <= 5; step += 1) {
      const current = await evaluate(`(() => ({fields:document.querySelectorAll('.pwa-workflow-slide .pwa-workflow-field').length,input:document.querySelector('.pwa-workflow-slide .pwa-workflow-field input')?.type||null}))()`);
      if (current.fields !== 1 || current.input !== 'text') fail(`Customer input screen ${step} should show one text field: ${JSON.stringify(current)}.`);
      customerInputTypes.push(current.input);
      if (step === 1) {
        await fill('#register-customer-name', 'Ana López');
        if (await evaluate("document.querySelector('#register-customer-name')?.value") !== 'Ana López') fail('Customer name did not update before review.');
      }
      if (step === 4) {
        await fill('#register-customer-city', 'Altamira');
        if (await evaluate("document.querySelector('#register-customer-city')?.value") !== 'Altamira') fail('Customer city did not update before review.');
      }
      await clickSelector('.pwa-workflow-primary');
      await waitFor(`Number(document.querySelector('.pwa-workflow-progress')?.getAttribute('aria-valuenow')) === ${step + 1}`, `customer workflow step ${step + 1}`);
    }
    const customerReview = await evaluate(`(() => ({fields:document.querySelectorAll('.pwa-workflow-slide .pwa-workflow-field').length,rows:document.querySelectorAll('.pwa-workflow-review-row').length,editButtons:document.querySelectorAll('.pwa-workflow-review-row button').length,action:document.querySelector('.pwa-workflow-primary')?.innerText}))()`);
    if (customerReview.fields !== 0 || customerReview.rows !== 5 || customerReview.editButtons !== 5 || !customerReview.action?.includes('Aceptar')) fail(`Customer registration review is incomplete: ${JSON.stringify(customerReview)}.`);
    await checkpoint('pwa-01-customer-field-by-field-review');
    await evaluate("document.querySelector('.pwa-workflow-close')?.click()");
    await waitFor("!document.querySelector('.pwa-workflow[role=dialog]')", 'customer registration cancel');
    if ((await currentStore()).documents.length !== initialDocumentCount) fail('Opening or cancelling the customer activity wrote a local document.');

    await click('Contacto anterior');
    await waitFor("Boolean(document.querySelector('.pwa-workflow[role=dialog]'))", 'legacy workflow migration');
    let legacyFields = await evaluate("document.querySelectorAll('.pwa-workflow-slide .pwa-workflow-field').length");
    if (legacyFields !== 1) fail(`Legacy workflow did not split its first screen: ${legacyFields}.`);
    await fill('#legacy-customer-contact-legacy-name', 'Luis Pérez');
    await clickSelector('.pwa-workflow-primary');
    await waitFor("Number(document.querySelector('.pwa-workflow-progress')?.getAttribute('aria-valuenow')) === 2", 'legacy workflow second field');
    legacyFields = await evaluate("document.querySelectorAll('.pwa-workflow-slide .pwa-workflow-field').length");
    if (legacyFields !== 1) fail(`Legacy workflow did not split its second screen: ${legacyFields}.`);
    await fill('#legacy-customer-contact-legacy-city', 'Tampico');
    await clickSelector('.pwa-workflow-primary');
    await waitFor("Number(document.querySelector('.pwa-workflow-progress')?.getAttribute('aria-valuenow')) === 3", 'legacy workflow review');
    const legacyReview = await evaluate("JSON.stringify({fields:document.querySelectorAll('.pwa-workflow-slide .pwa-workflow-field').length,rows:document.querySelectorAll('.pwa-workflow-review-row').length})");
    if (JSON.parse(legacyReview).fields !== 0 || JSON.parse(legacyReview).rows !== 2) fail(`Legacy workflow did not preserve its unmapped output in review: ${legacyReview}.`);
    await evaluate("document.querySelector('.pwa-workflow-close')?.click()");
    await waitFor("!document.querySelector('.pwa-workflow[role=dialog]')", 'legacy workflow cancel');

    await click('Abrir historial de chats');
    await click('Quiero agregar un cliente');
    await waitFor("Boolean(document.querySelector('.pwa-agentic-confirmation'))", 'chat action review');
    if (await evaluate("document.querySelectorAll('.pwa-agentic-confirmation-fields input').length") !== 5) fail('GM Agent confirmation arguments were not exposed as editable review fields.');
    await click('Editar con actividad');
    await waitFor("Boolean(document.querySelector('.pwa-workflow[role=dialog]'))", 'prefilled customer edit activity');
    const prefilledName = await evaluate("document.querySelector('#register-customer-name')?.value");
    if (prefilledName !== 'Ana López') fail(`Chat confirmation did not prefill the client activity: ${prefilledName}.`);
    await checkpoint('pwa-02-chat-confirmation-edit-activity');
    await evaluate("document.querySelector('.pwa-workflow-close')?.click()");
    await waitFor("!document.querySelector('.pwa-workflow[role=dialog]')", 'prefilled customer edit cancel');

    const apiRequests = requests.filter(url => {
      try { return new URL(url).pathname === '/api' || new URL(url).pathname.startsWith('/api/'); } catch { return false; }
    });
    if (apiRequests.length) fail(`DEMO mode made API requests: ${apiRequests.join(', ')}.`);
    if (errors.length) fail(`Browser exceptions: ${errors.join(' | ')}.`);
    console.log(JSON.stringify({
      result: 'PASS',
      url: baseUrl,
      scenarios: ['module-specific empty Workbench prompts', 'mobile empty Workbench layout', 'customer registration one field per step and editable review without local write', 'legacy multi-field workflow migration without data loss', 'GM Agent customer confirmation review and prefilled edit activity'],
      homeViewports: homeWidths,
      workbenchViewports: emptyWorkbenchWidths,
      customerInputTypes,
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
