import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const origin = process.env.ARCOENERGY_INVENTORY_TEST_ORIGIN || 'http://127.0.0.1:18081';
const chromeBin = process.env.CHROME_BIN || 'google-chrome';
const timeoutMs = Number(process.env.ARCOENERGY_INVENTORY_TEST_TIMEOUT_MS || 25000);
const permissions = ['customers:read','customers:write','quotes:read','quotes:write','installations:read','installations:write','inventory:read','inventory:write','inventory:manage','inventory:issue','inventory:costs:read','expenses:read','expenses:write','receivables:read','receivables:write','accounts:read','accounts:write','accounts:manage','suppliers:read','suppliers:manage','purchases:read','purchases:write','team:manage','sales:read','sales:write','reports:read'];
const storeKey = 'arcoenergy-spatial-demo-v1';

function fail(message) { throw new Error(message); }
async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}
async function waitJson(url, child, deadline) {
  let last;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) fail(`Chrome exited with ${child.exitCode}.`);
    try { const response = await fetch(url, { signal: AbortSignal.timeout(1000) }); if (response.ok) return response.json(); last = `HTTP ${response.status}`; }
    catch (error) { last = error.message; }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  fail(`Chrome DevTools did not start: ${last}`);
}

const port = await freePort();
const profile = await mkdtemp(join(tmpdir(), 'arcoenergy-inventory-chrome-'));
const child = spawn(chromeBin, ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-extensions','--no-first-run','--disable-background-networking','--disable-sync',`--user-data-dir=${profile}`,'--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${port}`,'about:blank'], { stdio: 'ignore' });
let socket;
let loginCount = 0;
const network = [];
const browserErrors = [];
const deadline = Date.now() + timeoutMs;
try {
  await waitJson(`http://127.0.0.1:${port}/json/version`, child, deadline);
  const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  if (!response.ok) fail(`Could not create Chrome target: ${response.status}`);
  const target = await response.json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const commandId = ++id;
    const timer = setTimeout(() => { pending.delete(commandId); reject(new Error(`${method} timed out`)); }, 15000);
    pending.set(commandId, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); }, method });
    socket.send(JSON.stringify({ id: commandId, method, params }));
  });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const item = pending.get(message.id); if (!item) return; pending.delete(message.id);
      if (message.error) item.reject(new Error(`${item.method}: ${message.error.message}`)); else item.resolve(message.result || {});
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails.text);
    if (message.method !== 'Fetch.requestPaused') return;
    const { requestId, request } = message.params;
    const pathname = new URL(request.url).pathname;
    network.push(`${request.method} ${pathname}`);
    const complete = async (status, payload) => {
      try { await send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: payload === null ? '' : Buffer.from(JSON.stringify(payload)).toString('base64') }); }
      catch (error) { if (!error.message.includes('Invalid InterceptionId')) throw error; }
    };
    if (pathname.endsWith('/auth/session/login')) {
      loginCount += 1;
      void complete(200, { access_token: 'inventory-qa-access', refresh_token: 'inventory-qa-refresh', token_type: 'bearer', expires_in: 900, identity: { user_id: 'inventory-qa-user', organization_id: 'arcoenergy', roles: ['administrador'], permissions, email: 'inventory-qa@arcoenergy.example', name: 'Inventory QA DEMO' } });
    } else if (pathname.endsWith('/auth/session/refresh')) {
      if (!loginCount) void complete(401, { detail: 'No saved QA session.' });
      else void complete(200, { access_token: 'inventory-qa-access-refresh', refresh_token: 'inventory-qa-refresh-2', token_type: 'bearer', expires_in: 900, identity: { user_id: 'inventory-qa-user', organization_id: 'arcoenergy', roles: ['administrador'], permissions, email: 'inventory-qa@arcoenergy.example', name: 'Inventory QA DEMO' } });
    } else if (pathname.endsWith('/auth/session/logout')) void complete(204, null);
    else void send('Fetch.continueRequest', { requestId }).catch(error => { if (!error.message.includes('Invalid InterceptionId')) throw error; });
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) fail(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result?.value;
  };
  const waitFor = async (expression, label, accept = Boolean) => {
    let last;
    while (Date.now() < deadline) {
      last = await evaluate(expression);
      if (accept(last)) return last;
      await new Promise(resolve => setTimeout(resolve, 180));
    }
    const state = await evaluate(`JSON.stringify({path:location.pathname,body:document.body?.innerText?.slice(-900),modal:document.querySelector('.im-modal')?.innerText,drawer:document.querySelector('.sp-module-menu-trigger')?.getAttribute('aria-expanded'),spatialButtons:[...document.querySelectorAll('button')].map(button=>({text:button.innerText,aria:button.getAttribute('aria-label'),className:button.className})).slice(0,30),store:localStorage.getItem(${JSON.stringify(storeKey)})})`);
    fail(`Timed out waiting for ${label}; got ${JSON.stringify(last)}; state=${state}; network=${JSON.stringify(network)}; exceptions=${JSON.stringify(browserErrors)}`);
  };
  const click = async selector => {
    const point = await waitFor(`(() => {const element=document.querySelector(${JSON.stringify(selector)});if(!element)return null;element.scrollIntoView({block:'center',inline:'center'});const rect=element.getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2,width:rect.width,height:rect.height};})()`, `visible element ${selector}`, value => Boolean(value && Number.isFinite(value.x) && Number.isFinite(value.y)));
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      const diagnostic = await evaluate(`JSON.stringify({path:location.pathname,body:document.body?.innerText?.slice(0,400),hasTrigger:Boolean(document.querySelector('button.sp-module-menu-trigger')),html:document.querySelector('main')?.className})`);
      fail(`Cannot click missing/hidden element ${selector}: ${JSON.stringify(point)}; page=${diagnostic}.`);
    }
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*', requestStage: 'Request' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${origin}/workspace/login` });
  await waitFor(`(() => { if (!document.querySelector('input[name=email]')) return false; const set=(name,value)=>{const input=document.querySelector('input[name="'+name+'"]');const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};set('email','inventory-qa@arcoenergy.example');set('password','qa-only-no-real-credential');document.querySelector('input[name=remember_device]')?.click();document.querySelector('form')?.requestSubmit();return true;})()`, 'intercepted DEMO login');
  await waitFor(`location.pathname.startsWith('/workspace') && !document.querySelector('input[name=password]')`, 'Workspace after intercepted login');
  if (loginCount !== 1) fail(`Expected exactly one intercepted login; received ${loginCount}.`);
  await waitFor(`(() => {try{return Boolean(JSON.parse(localStorage.getItem(${JSON.stringify(storeKey)}))?.materials?.length)}catch{return false}})()`, 'shared PWA DEMO inventory state');
  await waitFor(`Boolean(document.querySelector('button.sp-module-menu-trigger'))`, 'Workspace landing view after auth settle');

  const baseline = await evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(storeKey)}))`);
  const materialId = 'material-demo-panel-550w';
  const initialMaterial = baseline.materials.find(item => item.id === materialId);
  const installationId = 'installation-demo-paola';
  const initialInstallation = baseline.installations.find(item => item.id === installationId);
  if (!initialMaterial || !initialInstallation) fail(`Seed DEMO store lacks test fixtures: material=${Boolean(initialMaterial)}, installation=${Boolean(initialInstallation)}.`);

  // Navigate through the visible Workspace activity menu, then use the inventory workbench.
  await click('button.sp-module-menu-trigger');
  await waitFor(`Boolean(document.querySelector('.sp-module-drawer'))`, 'Workspace activity drawer');
  await evaluate(`[...document.querySelectorAll('.sp-module-drawer button')].find(button=>button.innerText.includes('Inventario'))?.click()`);
  await waitFor(`Boolean(document.querySelector('.spatial-operations[aria-label="Inventario Arco Energy"]'))`, 'Workspace inventory activity');

  // Save a stock receipt and verify the Workspace kardex and browser shared state.
  await evaluate(`document.querySelector('.sop-actions button:not(.sop-primary)')?.click()`);
  await waitFor(`document.querySelector('.inventory-page-title h2')?.innerText==='Entradas'`, 'inventory entries workbench');
  await evaluate(`[...document.querySelectorAll('.inventory-title-actions button')].find(button=>button.innerText.includes('Nueva Entrada'))?.click()`);
  await waitFor(`document.querySelector('.im-modal h2')?.innerText==='Registrar entrada'`, 'inventory entry composer');
  await evaluate(`(() => {const form=document.querySelector('.im-modal form');const set=(selector,value,proto)=>{const input=form.querySelector(selector);const setter=Object.getOwnPropertyDescriptor(proto,'value').set;setter.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};set('select[name=item_id]',${JSON.stringify(materialId)},HTMLSelectElement.prototype);set('input[name=quantity]','2',HTMLInputElement.prototype);set('input[name=unit_cost]','1000',HTMLInputElement.prototype);set('input[name=invoice]','QA-INV-ENTRY-001',HTMLInputElement.prototype);set('input[name=reason]','Compra DEMO QA inventario',HTMLInputElement.prototype);form.requestSubmit();})()`);
  await waitFor(`!document.querySelector('.im-modal') && JSON.parse(localStorage.getItem(${JSON.stringify(storeKey)})).materials.find(item=>item.id===${JSON.stringify(materialId)}).availableQuantity===${Number(initialMaterial.availableQuantity) + 2}`, 'saved entry reflected in shared PWA DEMO stock');
  const afterEntry = await evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(storeKey)}))`);
  if (afterEntry.materials.find(item => item.id === materialId).availableQuantity !== Number(initialMaterial.availableQuantity) + 2) fail('Inventory receipt did not add exactly two units to PWA shared stock.');
  await waitFor(`document.querySelector('.inventory-page-title h2')?.innerText==='Entradas'`, 'Workspace entries view after save');
  const entryText = await evaluate(`document.querySelector('.im-table-card')?.innerText || document.body.innerText`);
  if (!entryText.includes('QA-INV-ENTRY-001') && !entryText.includes('Compra DEMO QA inventario')) fail(`Workspace entry movement is not visible in Entradas: ${entryText.slice(0,500)}.`);
  await evaluate(`[...document.querySelectorAll('button')].find(button=>button.innerText.includes('Salidas'))?.click()`);
  await waitFor(`document.querySelector('.inventory-page-title h2')?.innerText==='Salidas'`, 'Workspace inventory exits section');
  await evaluate(`[...document.querySelectorAll('.inventory-title-actions button')].find(button=>button.innerText.includes('Nueva Salida'))?.click()`);
  await waitFor(`document.querySelector('.im-modal h2')?.innerText==='Registrar salida'`, 'project exit composer');
  const options = await evaluate(`({items:[...document.querySelector('.im-modal select[name=item_id]').options].map(option=>({value:option.value,text:option.text})),installations:[...document.querySelector('.im-modal select[name=installation_id]').options].map(option=>({value:option.value,text:option.text}))})`);
  if (!options.items.some(item => item.value === materialId) || !options.installations.some(item => item.value === installationId)) fail(`Project exit form lacks shared stock / assigned installation: ${JSON.stringify(options)}.`);
  await evaluate(`(() => {const form=document.querySelector('.im-modal form');const set=(selector,value,proto)=>{const input=form.querySelector(selector);const setter=Object.getOwnPropertyDescriptor(proto,'value').set;setter.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};set('select[name=item_id]',${JSON.stringify(materialId)},HTMLSelectElement.prototype);set('input[name=quantity]','1',HTMLInputElement.prototype);set('select[name=installation_id]',${JSON.stringify(installationId)},HTMLSelectElement.prototype);set('input[name=department]','Instalación DEMO',HTMLInputElement.prototype);set('input[name=reason]','Consumo asignado QA proyecto',HTMLInputElement.prototype);form.requestSubmit();})()`);
  await waitFor(`!document.querySelector('.im-modal') && JSON.parse(localStorage.getItem(${JSON.stringify(storeKey)})).materials.find(item=>item.id===${JSON.stringify(materialId)}).availableQuantity===${Number(initialMaterial.availableQuantity) + 1}`, 'project exit deducted once from shared stock');
  const finalState = await evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(storeKey)}))`);
  const finalMaterial = finalState.materials.find(item => item.id === materialId);
  const finalInstallation = finalState.installations.find(item => item.id === installationId);
  const consumed = finalInstallation.materials.find(item => item.materialId === materialId)?.consumedQuantity;
  const newOperations = finalState.operations.filter(item => !baseline.operations.some(previous => previous.id === item.id));
  const newActivities = finalState.activities.filter(item => !baseline.activities.some(previous => previous.id === item.id));
  if (finalMaterial.availableQuantity !== Number(initialMaterial.availableQuantity) + 1) fail(`Expected final available stock ${Number(initialMaterial.availableQuantity) + 1}; received ${finalMaterial.availableQuantity}.`);
  if (consumed !== Number(initialInstallation.materials.find(item => item.materialId === materialId)?.consumedQuantity || 0) + 1) fail(`Installation consumption did not increase exactly once: ${consumed}.`);
  if (newOperations.length !== 1 || newOperations[0].kind !== 'consumption' || newOperations[0].status !== 'local' || newActivities.length !== 1 || newActivities[0].kind !== 'consumption') fail(`Project exit did not produce exactly one local consumption operation/activity: operations=${JSON.stringify(newOperations)}, activities=${JSON.stringify(newActivities)}.`);

  // The Workspace stock table and kardex should expose the DEMO receipt and exit.
  await waitFor(`document.querySelector('.inventory-page-title h2')?.innerText==='Salidas'`, 'Workspace exits view after save');
  const exitText = await evaluate(`document.querySelector('.im-table-card')?.innerText || document.body.innerText`);
  if (!exitText.includes('Sistema solar · Paola Méndez') || !exitText.includes('-1 pzas')) fail(`Workspace project exit movement is not visible in Salidas: ${exitText.slice(0,500)}.`);
  await evaluate(`[...document.querySelectorAll('button')].find(button=>button.innerText.includes('Kardex'))?.click()`);
  await waitFor(`document.querySelector('.inventory-page-title h2')?.innerText==='Kardex'`, 'Workspace Kardex');
  const kardexText = await evaluate(`document.querySelector('.im-table-card')?.innerText || document.body.innerText`);
  if (!kardexText.includes('Compra DEMO QA inventario') && !kardexText.includes('Consumo asignado QA proyecto')) fail(`Workspace Kardex did not show the recorded movement(s): ${kardexText.slice(0,700)}.`);

  const apiCalls = network.filter(entry => !entry.includes('/auth/session/'));
  if (apiCalls.length) fail(`Inventory flow unexpectedly reached non-auth API endpoints: ${JSON.stringify(apiCalls)}.`);
  if (browserErrors.length) fail(`Browser exceptions during inventory QA: ${JSON.stringify(browserErrors)}.`);
  console.log(JSON.stringify({ result: 'PASS', loginCount, initialStock: initialMaterial.availableQuantity, afterEntry: initialMaterial.availableQuantity + 2, afterProjectExit: finalMaterial.availableQuantity, installationId, consumedQuantity: consumed, operationsAdded: newOperations.length, activitiesAdded: newActivities.length, nonAuthApiCalls: apiCalls.length }, null, 2));
} catch (error) {
  console.error(`INVENTORY DEMO QA FAILED: ${error.stack || error}`);
  process.exitCode = 1;
} finally {
  try { socket?.close(); } catch { /* best effort */ }
  if (child.exitCode === null) {
    child.kill('SIGKILL');
    await new Promise(resolve => child.once('exit', resolve));
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try { await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); break; }
    catch (error) { if (attempt === 4) console.warn(`Could not remove temporary Chrome profile: ${error.message}`); }
  }
}
