import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const origin = process.env.ARCOENERGY_FOLLOWUPS_URL || 'http://127.0.0.1:18081';
const chromeBin = process.env.CHROME_BIN || 'google-chrome';
const timeoutMs = Number(process.env.ARCOENERGY_FOLLOWUPS_TIMEOUT_MS || 20_000);

function fail(message) { throw new Error(message); }

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function main() {
  const port = await freePort();
  const profile = await mkdtemp(join(tmpdir(), 'arcoenergy-followups-chrome-'));
  const child = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-extensions',
    '--no-first-run', '--disable-background-networking', '--disable-sync',
    `--user-data-dir=${profile}`, '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${port}`, 'about:blank',
  ], { stdio: 'ignore' });
  let socket;
  const deadline = Date.now() + timeoutMs;
  const pending = new Map();
  const requests = [];
  const errors = [];
  let nextId = 0;
  let loginCount = 0;
  let authenticated = false;

  const devtools = `http://127.0.0.1:${port}`;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) fail(`Chrome exited with status ${child.exitCode}.`);
    try {
      const response = await fetch(`${devtools}/json/version`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) break;
    } catch { /* wait for DevTools */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  try {
    const targetResponse = await fetch(`${devtools}/json/new?about:blank`, { method: 'PUT' });
    if (!targetResponse.ok) fail(`Chrome could not create a page: HTTP ${targetResponse.status}.`);
    const target = await targetResponse.json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });

    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const command = pending.get(message.id);
        if (!command) return;
        pending.delete(message.id);
        if (message.error) command.reject(new Error(message.error.message));
        else command.resolve(message.result || {});
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
      if (message.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = message.params;
      const path = new URL(request.url).pathname;
      requests.push(path);
      const complete = (status, payload) => send('Fetch.fulfillRequest', {
        requestId,
        responseCode: status,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: payload === null ? '' : Buffer.from(JSON.stringify(payload)).toString('base64'),
      }).catch(error => {
        if (!error.message.includes('Invalid InterceptionId')) throw error;
      });
      if (path.endsWith('/auth/session/refresh')) {
        if (!authenticated) void complete(401, { detail: 'No saved QA session.' });
        else void complete(200, {
          access_token: `followup-qa-access-${loginCount}-renewed`,
          refresh_token: `followup-qa-refresh-${loginCount}-renewed`,
          token_type: 'bearer', expires_in: 900,
          identity: {
            user_id: 'followup-qa-user', organization_id: 'arcoenergy', roles: ['administrador'],
            permissions: ['customers:read', 'customers:write', 'quotes:read', 'installations:read', 'accounts:read', 'expenses:read'],
            email: 'followup-qa@arcoenergy.example', name: 'QA Seguimientos',
          },
        });
      }
      else if (path.endsWith('/auth/session/login')) {
        loginCount += 1;
        authenticated = true;
        void complete(200, {
          access_token: `followup-qa-access-${loginCount}`,
          refresh_token: `followup-qa-refresh-${loginCount}`,
          token_type: 'bearer', expires_in: 900,
          identity: {
            user_id: 'followup-qa-user', organization_id: 'arcoenergy', roles: ['administrador'],
            permissions: ['customers:read', 'customers:write', 'installations:read', 'accounts:read', 'expenses:read'],
            email: 'followup-qa@arcoenergy.example', name: 'QA Seguimientos',
          },
        });
      } else void send('Fetch.continueRequest', { requestId }).catch(() => {});
    });

    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) fail(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result?.value;
    };
    const waitFor = async (expression, description) => {
      let last;
      while (Date.now() < deadline) {
        last = await evaluate(expression);
        if (last) return last;
        await new Promise(resolve => setTimeout(resolve, 120));
      }
      fail(`Timed out waiting for ${description}; last=${JSON.stringify(last)}; diagnostics=${await evaluate("JSON.stringify([...document.querySelectorAll('.sf-view,.sf-create')].map(item=>({tag:item.tagName,rect:item.getBoundingClientRect().toJSON(),display:getComputedStyle(item).display})))")}; trigger=${await evaluate("document.querySelector('.sp-module-menu-trigger')?.outerHTML||''")}; body=${await evaluate('document.body?.innerText?.slice(-1200)')}; requests=${JSON.stringify(requests)}; browser errors=${JSON.stringify(errors)}.`);
    };
    const click = async selector => {
      const point = await evaluate(`(() => {const element=[...document.querySelectorAll(${JSON.stringify(selector)})].find(item=>!item.disabled&&item.getClientRects().length);if(!element)return null;const rect=element.getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};})()`);
      if (!point) fail(`Could not find visible enabled control ${selector}: ${await evaluate(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(selector)})].map(item=>({html:item.outerHTML,rect:item.getBoundingClientRect().toJSON(),display:getComputedStyle(item).display,visibility:getComputedStyle(item).visibility})))`)}.`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await new Promise(resolve => setTimeout(resolve, 150));
    };
    const clickText = async text => {
      const clicked = await evaluate(`(() => {const element=[...document.querySelectorAll('button')].find(button=>button.innerText.trim()===${JSON.stringify(text)}&&!button.disabled&&button.getClientRects().length);if(!element)return false;element.click();return true;})()`);
      if (!clicked) fail(`Could not click button “${text}”.`);
      await new Promise(resolve => setTimeout(resolve, 150));
    };
    const setValue = async (selector, value, type) => {
      if (type === 'text') {
        await evaluate(`(() => {const element=document.querySelector(${JSON.stringify(selector)});if(!element)return false;element.focus();element.select?.();return true;})()`);
        await send('Input.insertText', { text: String(value) });
      } else {
        const set = await evaluate(`(() => {const element=document.querySelector(${JSON.stringify(selector)});if(!element)return false;Object.getOwnPropertyDescriptor(${type === 'select' ? 'HTMLSelectElement' : 'HTMLInputElement'}.prototype,'value').set.call(element,${JSON.stringify(String(value))});element.dispatchEvent(new Event('input',{bubbles:true}));element.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
        if (!set) fail(`Could not set ${selector}.`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*', requestStage: 'Request' }] });
    await send('Page.navigate', { url: `${origin}/workspace/login` });
    await waitFor("document.readyState==='complete'&&Boolean(document.querySelector('input[name=email]'))", 'Workspace login');
    await setValue('input[name=email]', 'followup-qa@arcoenergy.example', 'text');
    await setValue('input[name=password]', 'test-only-followup-password', 'text');
    await evaluate("document.querySelector('input[name=remember_device]')?.click()");
    await evaluate("document.querySelector('form')?.requestSubmit()");
    await waitFor("location.pathname.startsWith('/workspace')&&!document.querySelector('input[name=password]')", 'authenticated Workspace');
    if (loginCount !== 1) fail(`Expected one intercepted QA login, received ${loginCount}.`);

    await send('Page.navigate', { url: `${origin}/workspace/seguimientos` });
    await waitFor("location.pathname.endsWith('/workspace/seguimientos')&&Boolean(document.querySelector('.sf-view'))&&Boolean(document.querySelector('.sf-create'))", 'Spatial Followups');
    const createReady = await evaluate("(() => {const button=document.querySelector('.sf-create');const rect=button?.getBoundingClientRect();return {exists:Boolean(button),disabled:Boolean(button?.disabled),rect:rect?.toJSON()}})()");
    if (!createReady.exists || createReady.disabled || !createReady.rect?.width || !createReady.rect?.height) fail(`Follow-up create action is not a visible enabled hit target: ${JSON.stringify(createReady)}.`);
    await click('.sf-create');
    await waitFor("Boolean(document.querySelector('.sf-agentic-workbench .sf-editor'))", 'follow-up composer');

    const initialNote = 'QA seguimiento: retomar propuesta en siete días';
    const updatedNote = 'QA seguimiento reprogramado: validar financiamiento';
    const customer = await evaluate("document.querySelector('.sf-editor select')?.options[1]?.value||''");
    if (!customer) fail('The follow-up composer has no customer option.');
    await setValue('.sf-editor select', customer, 'select');
    await clickText('7 días');
    const initialDate = await evaluate("document.querySelector('.sf-editor input[type=date]')?.value||''");
    await setValue('.sf-editor textarea', initialNote, 'text');
    await setValue('.sf-editor input:not([type=date])', 'QA Operaciones', 'text');
    await clickText('Programar seguimiento');
    await waitFor(`(() => [...document.querySelectorAll('.sf-card')].some(card=>card.innerText.includes(${JSON.stringify(initialNote)})))()`, 'created follow-up visible in the list');
    const afterCreate = await evaluate(`(() => {const rows=[...document.querySelectorAll('.sf-card')].filter(card=>card.innerText.includes(${JSON.stringify(initialNote)}));return {count:rows.length,text:rows[0]?.innerText||'',date:rows[0]?.querySelector('.sf-date b')?.innerText||''};})()`);
    if (afterCreate.count !== 1 || !afterCreate.text.includes('QA Operaciones')) fail(`Created follow-up is missing or duplicated: ${JSON.stringify(afterCreate)}.`);

    const reprogram = await evaluate(`(() => {const card=[...document.querySelectorAll('.sf-card')].find(item=>item.innerText.includes(${JSON.stringify(initialNote)}));const button=[...card?.querySelectorAll('button')||[]].find(item=>item.innerText.trim()==='Reprogramar');button?.click();return Boolean(button);})()`);
    if (!reprogram) fail('The created follow-up has no Reprogramar action.');
    await waitFor("Boolean(document.querySelector('.sf-agentic-workbench .sf-editor'))", 'follow-up reschedule composer');
    await clickText('15 días');
    const updatedDate = await evaluate("document.querySelector('.sf-editor input[type=date]')?.value||''");
    if (!updatedDate || updatedDate === initialDate) fail(`Reprogramming did not change the selected date: ${initialDate} → ${updatedDate}.`);
    await setValue('.sf-editor textarea', updatedNote, 'text');
    await clickText('Guardar nueva fecha');
    await waitFor(`(() => [...document.querySelectorAll('.sf-card')].some(card=>card.innerText.includes(${JSON.stringify(updatedNote)})))()`, 'reprogrammed follow-up visible');
    const afterReschedule = await evaluate(`(() => {const rows=[...document.querySelectorAll('.sf-card')].filter(card=>card.innerText.includes(${JSON.stringify(updatedNote)}));return {count:rows.length,text:rows[0]?.innerText||'',oldNoteVisible:[...document.querySelectorAll('.sf-card')].some(card=>card.innerText.includes(${JSON.stringify(initialNote)})),date:rows[0]?.querySelector('.sf-date')?.innerText||''};})()`);
    if (afterReschedule.count !== 1 || afterReschedule.oldNoteVisible) fail(`Reprogramming did not update one existing follow-up: ${JSON.stringify(afterReschedule)}.`);
    const apiRequests = requests.filter(path => path !== '/api/auth/session/login' && path !== '/api/auth/session/refresh');
    if (apiRequests.length) fail(`Follow-up DEMO called external API routes: ${JSON.stringify(apiRequests)}.`);
    if (errors.length) fail(`Browser exceptions: ${JSON.stringify(errors)}.`);
    console.log(JSON.stringify({ result: 'PASS', loginCalls: loginCount, createHitTarget: createReady, createClickedBy: 'CDP mouse coordinates from the visible bounding box', initialDate, updatedDate, created: afterCreate, reprogrammed: afterReschedule, nonAuthApiRequests: apiRequests.length, browserExceptions: errors.length }, null, 2));
  } finally {
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise(resolve => {
        if (child.exitCode !== null) return resolve();
        const hardKill = setTimeout(() => child.kill('SIGKILL'), 1500);
        child.once('exit', () => { clearTimeout(hardKill); resolve(); });
      });
    }
    await rm(profile, { recursive: true, force: true });
  }
}

await main();
