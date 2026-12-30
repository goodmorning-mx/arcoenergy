import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const origin = process.env.ARCOENERGY_CASH_TEST_ORIGIN || 'http://127.0.0.1:18081';
const chromeBin = process.env.CHROME_BIN || 'google-chrome';
const timeoutMs = Number(process.env.ARCOENERGY_CASH_TEST_TIMEOUT_MS || 20_000);
const commandTimeoutMs = 15_000;
const permissions = ['customers:read','customers:write','quotes:read','quotes:write','installations:read','installations:write','inventory:read','inventory:write','inventory:manage','inventory:issue','inventory:costs:read','expenses:read','expenses:write','receivables:read','receivables:write','accounts:read','accounts:write','accounts:manage','suppliers:read','suppliers:manage','purchases:read','purchases:write','team:manage','sales:read','sales:write','reports:read'];
const fail = message => { throw new Error(message); };

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}
async function waitForJson(url, child, deadline) {
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) fail(`Chrome exited with status ${child.exitCode}.`);
    try { const response = await fetch(url, { signal: AbortSignal.timeout(1000) }); if (response.ok) return response.json(); lastError = new Error(`HTTP ${response.status}`); }
    catch (error) { lastError = error; }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  fail(`Chrome DevTools did not become ready: ${lastError}`);
}
const tokenResponse = () => ({
  access_token: 'cash-demo-qa-access', refresh_token: 'cash-demo-qa-refresh', token_type: 'bearer', expires_in: 900,
  identity: { user_id: 'cash-demo-qa', organization_id: 'arcoenergy', roles: ['administrador'], permissions, email: 'qa-cash@arcoenergy.example', name: 'QA Cash Demo' },
});

const port = await freePort();
const profile = await mkdtemp(join(tmpdir(), 'arcoenergy-cash-chrome-'));
const child = spawn(chromeBin, ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-extensions','--no-first-run','--disable-background-networking','--disable-sync',`--user-data-dir=${profile}`,'--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${port}`,'about:blank'], { stdio: 'ignore' });
let socket;
const apiPaths = [];
const errors = [];
const consoleErrors = [];
let loginCount = 0;
try {
  const deadline = Date.now() + timeoutMs;
  await waitForJson(`http://127.0.0.1:${port}/json/version`, child, deadline);
  const targetResponse = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  if (!targetResponse.ok) fail(`Chrome could not create a page: HTTP ${targetResponse.status}.`);
  const target = await targetResponse.json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let nextId = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method}: Chrome DevTools did not respond within ${commandTimeoutMs} ms.`)); }, commandTimeoutMs);
    pending.set(id, { resolve(value) { clearTimeout(timer); resolve(value); }, reject(error) { clearTimeout(timer); reject(error); }, method });
    socket.send(JSON.stringify({ id, method, params }));
  });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) { const item = pending.get(message.id); if (!item) return; pending.delete(message.id); if (message.error) item.reject(new Error(`${item.method}: ${message.error.message}`)); else item.resolve(message.result || {}); return; }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') consoleErrors.push(message.params.args.map(arg => arg.value || arg.description || '').join(' '));
    if (message.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = message.params;
    const pathname = new URL(request.url).pathname;
    apiPaths.push(pathname);
    const body = (status, payload) => send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: payload === null ? '' : Buffer.from(JSON.stringify(payload)).toString('base64') }).catch(error => { if (!error.message.includes('Invalid InterceptionId')) throw error; });
    if (pathname.endsWith('/auth/session/login')) { loginCount++; void body(200, tokenResponse()); }
    else if (pathname.endsWith('/auth/session/refresh')) void body(loginCount ? 200 : 401, loginCount ? tokenResponse() : { detail: 'No QA session.' });
    else if (pathname.endsWith('/auth/session/logout')) void body(204, null);
    else { void body(599, { detail: `Unexpected API request in local cash QA: ${pathname}` }); }
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) fail(result.exceptionDetails.text);
    return result.result?.value;
  };
  const waitFor = async (expression, label) => {
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    fail(`Timed out waiting for ${label}.`);
  };
  await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*', requestStage: 'Request' }] });
  await send('Page.enable');
  await send('Page.navigate', { url: `${origin}/workspace` });
  await waitFor("Boolean(document.querySelector('input[type=email],input[name=email]')) || location.pathname==='/workspace' && Boolean(document.querySelector('.sp-primary-nav'))", 'Workspace login or authenticated demo shell');
  const needsLogin = await evaluate("Boolean(document.querySelector('input[type=email],input[name=email]'))");
  if (needsLogin) {
    await evaluate("(() => { const email=document.querySelector('input[type=email],input[name=email]'); const password=document.querySelector('input[type=password]'); const set=(el,value)=>{const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value');d.set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};set(email,'qa-cash@arcoenergy.example');if(password)set(password,'demo-only-not-a-real-password');const form=email.closest('form');form?.requestSubmit(); })()");
    await waitFor("location.pathname==='/workspace' && Boolean(document.querySelector('.sp-primary-nav'))", 'authenticated Workspace');
  }
  await evaluate("document.querySelector('button[aria-label=\"Opciones de cuenta\"]')?.click()");
  await waitFor("Boolean(document.querySelector('.sp-demo-profile-switch button'))", 'DEMO role selector');
  await evaluate("[...document.querySelectorAll('.sp-demo-profile-switch button')].find(button=>button.innerText.trim().startsWith('Dueño'))?.click()");
  await waitFor("document.querySelector('.sp-demo-profile-switch button.active')?.innerText.trim().startsWith('Dueño')", 'owner DEMO role');
  await evaluate("document.querySelector('button[aria-label=\"Opciones de cuenta\"]')?.click();document.querySelector('button.sp-module-menu-trigger')?.click()");
  await waitFor("Boolean(document.querySelector('.sp-module-drawer[aria-label=\"Módulos de ArcoEnergy\"]'))", 'activity drawer');
  await evaluate("[...document.querySelectorAll('.sp-module-drawer button')].find(button=>button.innerText.trim().includes('Caja / bancos'))?.click()");
  await waitFor("Boolean(document.querySelector('.sp-cash-accounts .sp-cash-demo-card')) && Boolean(document.querySelector('.sp-cash-accounts form'))", 'cash and bank accounts');
  const initial = await evaluate("(() => { const cards=[...document.querySelectorAll('.metric-card')]; const balance=card=>Number(card.querySelector('strong')?.innerText.replace(/[^0-9.-]/g,'')||0); return {cards:cards.map(card=>({name:card.querySelector('b')?.innerText.trim(),balance:balance(card)})),selected:document.querySelector('.table-surface:nth-of-type(2) .table-toolbar strong')?.innerText}; })()");
  if (!initial.cards || initial.cards.length < 2) fail(`Expected at least two selectable DEMO cash accounts, got ${JSON.stringify(initial)}.`);
  const selectedName = await evaluate("document.querySelector('.dashboard-grid .metric-card.selected b')?.innerText.trim()");
  const source = initial.cards.find(account => account.name === selectedName) || initial.cards[0];
  const destination = initial.cards.find(account => account.name !== source.name);
  const setField = (form, name, value) => `(() => {const el=document.querySelector(${JSON.stringify(form)}).elements.namedItem(${JSON.stringify(name)});const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set;setter.call(el,${JSON.stringify(String(value))});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`;
  const readAccountState = async () => evaluate("(() => ({cards:[...document.querySelectorAll('.metric-card')].map(card=>({name:card.querySelector('b')?.innerText.trim(),balance:Number(card.querySelector('strong')?.innerText.replace(/[^0-9.-]/g,'')||0)})),movementText:document.querySelector('.data-table tbody')?.innerText||''}))()");
  const movementAmount = 1250;
  await evaluate(setField('.table-surface:nth-of-type(2) form', 'direction', 'in'));
  await evaluate(setField('.table-surface:nth-of-type(2) form', 'occurred_on', '2026-12-28'));
  await evaluate(setField('.table-surface:nth-of-type(2) form', 'amount', movementAmount));
  await evaluate(setField('.table-surface:nth-of-type(2) form', 'category', 'Cobranza QA'));
  await evaluate(setField('.table-surface:nth-of-type(2) form', 'description', 'Cobranza local de prueba'));
  await evaluate("[...document.querySelectorAll('.table-surface:nth-of-type(2) form button')].find(button=>button.innerText.includes('Registrar movimiento'))?.click()");
  await waitFor("document.querySelector('.data-table tbody')?.innerText.includes('Cobranza local de prueba')", 'movement history update after DEMO entry');
  const afterMovement = await readAccountState();
  const sourceAfterEntry = afterMovement.cards.find(account => account.name === source.name);
  if (!sourceAfterEntry || sourceAfterEntry.balance !== source.balance + movementAmount) fail(`DEMO entry did not change ${source.name} by +${movementAmount}: before=${source.balance}, after=${JSON.stringify(afterMovement.cards)}.`);

  const transferAmount = 500;
  const transferForm = '.table-surface:nth-of-type(2) form:nth-of-type(2)';
  await evaluate(setField(transferForm, 'destination_account_id', destination.name));
  const destinationId = await evaluate(`(() => [...document.querySelectorAll(${JSON.stringify(`${transferForm} select[name=destination_account_id] option`)})].find(option=>option.innerText.trim()===${JSON.stringify(destination.name)})?.value)()`);
  await evaluate(setField(transferForm, 'destination_account_id', destinationId));
  await evaluate(setField(transferForm, 'occurred_on', '2026-12-28'));
  await evaluate(setField(transferForm, 'amount', transferAmount));
  await evaluate(setField(transferForm, 'description', 'Traspaso DEMO QA'));
  await evaluate("[...document.querySelectorAll('.table-surface:nth-of-type(2) form button')].find(button=>button.innerText.includes('Transferir desde'))?.click()");
  await waitFor("document.querySelector('.data-table tbody')?.innerText.includes('Traspaso DEMO QA')", 'transfer record in movement history');
  const afterTransfer = await readAccountState();
  const sourceAfterTransfer = afterTransfer.cards.find(account => account.name === source.name);
  const destinationAfterTransfer = afterTransfer.cards.find(account => account.name === destination.name);
  if (sourceAfterTransfer?.balance !== source.balance + movementAmount - transferAmount || destinationAfterTransfer?.balance !== destination.balance + transferAmount) fail(`DEMO transfer did not update both balances correctly: ${JSON.stringify(afterTransfer.cards)}.`);
  const nonAuthRequests = apiPaths.filter(path => !path.endsWith('/auth/session/login') && !path.endsWith('/auth/session/refresh') && !path.endsWith('/auth/session/logout'));
  if (nonAuthRequests.length) fail(`Cash demo made unexpected API calls: ${JSON.stringify(nonAuthRequests)}.`);
  if (errors.length || consoleErrors.length) fail(`Browser errors were reported: ${JSON.stringify({ errors, consoleErrors })}.`);
  console.log(JSON.stringify({ result: 'PASS', loginIntercepted: loginCount, initialBalances: initial.cards, afterEntry: afterMovement.cards, afterTransfer: afterTransfer.cards, movementHistoryShowsEntry: afterMovement.movementText.includes('Cobranza local de prueba'), movementHistoryShowsTransfer: afterTransfer.movementText.includes('Traspaso DEMO QA'), nonAuthApiCalls: nonAuthRequests }, null, 2));
} finally {
  try { if (socket?.readyState === WebSocket.OPEN) socket.close(); } catch {}
  child.kill('SIGTERM');
  await new Promise(resolve => {
    if (child.exitCode !== null) return resolve();
    child.once('exit', resolve);
    setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 3000).unref();
  });
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
}
