import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const origin = process.env.ARCOENERGY_AUTH_TEST_ORIGIN || 'http://127.0.0.1:18081';
const chromeBin = process.env.CHROME_BIN || 'google-chrome';
const timeoutMs = 20_000;
const commandTimeoutMs = 15_000;
const permissions = [
  'customers:read', 'customers:write', 'quotes:read', 'quotes:write',
  'installations:read', 'installations:write', 'inventory:read', 'inventory:write',
  'inventory:manage', 'inventory:issue', 'inventory:costs:read', 'expenses:read',
  'expenses:write', 'receivables:read', 'receivables:write', 'accounts:read',
  'accounts:write', 'accounts:manage', 'suppliers:read', 'suppliers:manage',
  'purchases:read', 'purchases:write', 'team:manage', 'sales:read',
  'sales:write', 'reports:read', 'history_cards:review',
];

function fail(message) { throw new Error(message); }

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
    if (child.exitCode !== null) fail(`Chrome exited with status ${child.exitCode}.`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return response.json();
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) { lastError = error; }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`Chrome DevTools did not become ready: ${lastError}`);
}

async function verifySurface(route) {
  const isReviewRoute = route === '/crm-review';
  const reviewPath = '/crm/story-cards/review';
  const loginPath = isReviewRoute ? '/crm/login' : `${route}/login`;
  const landingPath = isReviewRoute ? '/workspace/revisiones' : route === '/workspace' ? '/workspace' : `${route}/`;
  const port = await freePort();
  const profile = await mkdtemp(join(tmpdir(), 'arcoenergy-auth-chrome-'));
  const child = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-extensions',
    '--no-first-run', '--disable-background-networking', '--disable-sync',
    `--user-data-dir=${profile}`, '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${port}`, 'about:blank',
  ], { stdio: 'ignore' });
  let socket;
  let loginCount = 0;
  let refreshCount = 0;
  let failRefreshesRemaining = 0;
  let currentAccessToken = '';
  let expireNextFieldAction = false;
  const invalidAccessTokens = new Set();
  const fieldActionAttempts = [];
  let agentChatRequests = 0;
  const reviewPosts = [];
  const reviewRecords = [];
  try {
    const deadline = Date.now() + timeoutMs;
    await waitForJson(`http://127.0.0.1:${port}/json/version`, child, deadline);
    const targetResponse = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
    if (!targetResponse.ok) fail(`Chrome could not create a page for ${route}: HTTP ${targetResponse.status}.`);
    const target = await targetResponse.json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });

    let nextId = 0;
    const pending = new Map();
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method}: Chrome DevTools did not respond within ${commandTimeoutMs} ms.`));
      }, commandTimeoutMs);
      pending.set(id, {
        resolve(value) { clearTimeout(timer); resolve(value); },
        reject(error) { clearTimeout(timer); reject(error); },
        method,
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const request = pending.get(message.id);
        if (!request) return;
        pending.delete(message.id);
        if (message.error) request.reject(new Error(`${request.method}: ${message.error.message}`));
        else request.resolve(message.result || {});
        return;
      }
      if (message.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = message.params;
      const pathname = new URL(request.url).pathname;
      const complete = async (status, payload) => {
        try {
          await send('Fetch.fulfillRequest', {
            requestId, responseCode: status,
            responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
            body: payload === null ? '' : Buffer.from(JSON.stringify(payload)).toString('base64'),
          });
        } catch (error) {
          // Chrome can cancel an in-flight intercepted request during route changes.
          // Its interception ID is then stale; that is harmless to the browser test.
          if (!error.message.includes('Invalid InterceptionId')) throw error;
        }
      };
      if (pathname.endsWith('/auth/login')) {
        loginCount += 1;
        const tokens = tokenResponse(loginCount, route);
        currentAccessToken = tokens.access_token;
        void complete(200, tokens);
      } else if (pathname.endsWith('/auth/refresh')) {
        refreshCount += 1;
        if (failRefreshesRemaining > 0) {
          failRefreshesRemaining -= 1;
          void complete(503, { detail: 'Temporary test outage.' });
        }
        else {
          const tokens = tokenResponse(loginCount + refreshCount, route);
          currentAccessToken = tokens.access_token;
          void complete(200, tokens);
        }
      } else if (pathname.endsWith('/auth/logout')) {
        void complete(204, null);
      } else if (route === '/app' && pathname.endsWith('/v1/installations')) {
        void complete(200, [installationFixture]);
      } else if (route === '/app' && pathname.endsWith('/v1/inventory/movements')) {
        void complete(200, []);
      } else if (route === '/app' && pathname.endsWith('/v1/inventory')) {
        void complete(200, [inventoryFixture]);
      } else if (route === '/app' && pathname.endsWith('/v1/inventory/consume')) {
        const authorization = Object.entries(request.headers || {}).find(([name]) => name.toLowerCase() === 'authorization')?.[1] || '';
        fieldActionAttempts.push({ authorization, body: request.postData || '' });
        if (expireNextFieldAction) { invalidAccessTokens.add(currentAccessToken); expireNextFieldAction = false; }
        const token = authorization.replace(/^Bearer\s+/i, '');
        const invalid = invalidAccessTokens.has(token);
        void complete(invalid ? 401 : 201, invalid ? { detail: 'Expired access token.' } : { id: 'browser-check-movement' });
      } else if ((route === '/crm' || route === '/workspace') && pathname.endsWith('/v1/agent/chat')) {
        agentChatRequests += 1;
        void complete(200, route === '/workspace'
          ? { conversationId: 'browser-check-agent-conversation', content: 'Revisa el preview del paquete y dime qué quieres ajustar.' }
          : {
              conversationId: 'browser-check-agent-conversation',
              confirmation: {
                tool: 'arcoenergy.schedule_followup', arguments: { customer_id: 'browser-check-customer' },
                summary: 'Programar seguimiento de prueba', details: ['Cliente: Rosa de prueba', 'Fecha: 2026-11-20'],
                confirmation_token: 'browser-check-secret-token', intent_id: 'browser-check-intent',
                idempotency_key: 'browser-check-idempotency-key',
              },
            });
      } else if (isReviewRoute && pathname.endsWith('/v1/history-cards')) {
        void complete(200, reviewCardFixture);
      } else if (isReviewRoute && pathname.endsWith('/v1/history-card-reviews')) {
        void complete(200, reviewRecords);
      } else if (isReviewRoute && pathname.endsWith('/v1/history-cards/US-42/reviews') && request.method === 'POST') {
        const payload = JSON.parse(request.postData || '{}');
        reviewPosts.push(payload);
        const saved = {
          id: `browser-check-review-${reviewRecords.length + 1}`, story_id: 'US-42', history_card_id: 'browser-check-card',
          story_version: payload.story_version, review_version: reviewRecords.length + 1,
          checklist: payload.checklist, observations: payload.observations, finished: payload.finished ?? false, reviewed_by: 'elder.gonzalez@arcoenergy.mx',
          created_at: '2026-11-14T18:00:00Z',
        };
        reviewRecords.push(saved);
        void complete(201, saved);
      } else {
        void send('Fetch.continueRequest', { requestId }).catch(error => {
          if (!error.message.includes('Invalid InterceptionId')) throw error;
        });
      }
    });

    const evaluate = async expression => {
      let result;
      try { result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); }
      catch (error) { throw new Error(`Browser expression failed: ${expression.slice(0, 180)} (${error.message})`); }
      if (result.exceptionDetails) {
        const detail = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
        fail(`${detail || `Page evaluation failed on ${route}.`} [${expression.slice(0, 240)}]`);
      }
      return result.result?.value;
    };
    const waitFor = async (expression, description, matches = Boolean) => {
      let lastValue;
      while (Date.now() < deadline) {
        lastValue = await evaluate(expression);
        if (matches(lastValue)) return lastValue;
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      fail(`Timed out waiting for ${description} on ${route}; last state: ${JSON.stringify(lastValue)}.`);
    };
    const waitForRequestCount = async (count, description) => {
      while (Date.now() < deadline && refreshCount < count) await new Promise(resolve => setTimeout(resolve, 50));
      if (refreshCount < count) fail(`Timed out waiting for ${description} on ${route}; refresh count=${refreshCount}.`);
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*', requestStage: 'Request' }] });
    await send('Page.navigate', { url: `${origin}${isReviewRoute ? reviewPath : loginPath}` });
    await waitFor(`(() => {
      if (document.readyState !== 'complete') return false;
      const set = (name, value) => {
        const input = document.querySelector('input[name="' + name + '"]');
        if (!input) return false;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      };
      if (!set('email', 'session-check@arcoenergy.example') || !set('password', 'test-only-session-password')) return false;
      const remember = document.querySelector('input[name="remember_device"]');
      if (remember && !remember.checked) remember.click();
      document.querySelector('form')?.requestSubmit();
      return true;
    })()`, 'login form render and submit');
    try {
      await waitFor(`location.pathname.startsWith('${landingPath}') && !document.querySelector('input[name=password]')`, 'authenticated landing view after login');
    } catch (error) {
      const state = await evaluate("JSON.stringify({ path: location.pathname, loginVisible: Boolean(document.querySelector('input[name=password]')), tokens: localStorage.getItem('arcoenergy-auth-tokens')?.slice(0, 160), returnTo: sessionStorage.getItem('arcoenergy-return-to'), body: document.body?.innerText?.slice(0, 300) })");
      fail(`${error.message}; login calls=${loginCount}, refresh calls=${refreshCount}, browser state=${state}.`);
    }
    const storedRefreshToken = await waitFor("(() => { try { return JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.refresh_token || '' } catch { return '' } })()", 'persistent token storage', value => Boolean(value));
    if (loginCount !== 1) fail(`Expected one intercepted login on ${route}, received ${loginCount}.`);

    const refreshCountBeforeReload = refreshCount;
    if (isReviewRoute) await send('Page.reload');
    else await send('Page.navigate', { url: `${origin}${loginPath}` });
    try {
      if (!isReviewRoute) await waitForRequestCount(refreshCountBeforeReload + 1, `session refresh on ${route} reload`);
      await waitFor(`location.pathname.startsWith('${landingPath}') && !document.querySelector('input[name=password]') && (() => { try { const refresh = JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.refresh_token || ''; return refresh.startsWith('browser-check-refresh-') && ( ${isReviewRoute ? 'true' : `refresh !== ${JSON.stringify(storedRefreshToken)}`} ); } catch { return false } })()`, 'session renewal and authenticated route restoration after reload');
    } catch (error) {
      const state = await evaluate("JSON.stringify({ path: location.pathname, loginVisible: Boolean(document.querySelector('input[name=password]')), tokens: localStorage.getItem('arcoenergy-auth-tokens')?.slice(0, 160), body: document.body?.innerText?.slice(0, 300) })");
      fail(`${error.message}; login calls=${loginCount}, refresh calls=${refreshCount}, browser state=${state}.`);
    }
    let latestRefreshToken = await evaluate("JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.refresh_token || ''");
    if (!latestRefreshToken) fail(`The persistent session token was lost after reloading ${route}.`);
    if (!isReviewRoute && (refreshCount < 1 || latestRefreshToken === storedRefreshToken)) fail(`Refresh token was not rotated after reloading ${route}.`);
    if (route === '/app') {
      await waitFor("Array.from(document.querySelectorAll('button.rail-item, nav.mobile-nav button')).some(button => /Inventario|Stock/.test(button.textContent || ''))", 'installer inventory navigation');
      await evaluate("Array.from(document.querySelectorAll('button.rail-item, nav.mobile-nav button')).find(button => /Inventario|Stock/.test(button.textContent || ''))?.click()");
      await waitFor("Boolean(document.querySelector('.field-actions select[name=installation_id]')) && Boolean(document.querySelector('.field-actions select[name=item_id]'))", 'installer inventory action form');
      await evaluate(`(() => {
        const select = document.querySelector('.field-actions select[name="installation_id"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
        setter.call(select, 'browser-check-order');
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor("Array.from(document.querySelector('.field-actions select[name=item_id]').options).some(option => option.value === 'browser-check-item')", 'assigned item available for the installation');
      expireNextFieldAction = true;
      await evaluate(`(() => {
        const item = document.querySelector('.field-actions select[name="item_id"]');
        const selectSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
        selectSetter.call(item, 'browser-check-item');
        item.dispatchEvent(new Event('input', { bubbles: true }));
        item.dispatchEvent(new Event('change', { bubbles: true }));
        const quantity = document.querySelector('.field-actions input[name="quantity"]');
        const inputSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        inputSetter.call(quantity, '1');
        quantity.dispatchEvent(new Event('input', { bubbles: true }));
        quantity.dispatchEvent(new Event('change', { bubbles: true }));
        item.closest('form').requestSubmit();
      })()`);
      try {
        await waitFor("document.body.innerText.includes('Consumo registrado en la orden de trabajo.')", 'field action retry after access token renewal');
      } catch (error) {
        const state = await evaluate("JSON.stringify({body:document.body?.innerText?.slice(-900), actionRequests:" + JSON.stringify(fieldActionAttempts) + ", refreshCalls:" + refreshCount + ", form:document.querySelector('.field-actions form')?.innerText})");
        fail(`${error.message}; browser state=${state}.`);
      }
      if (refreshCount < 2 || fieldActionAttempts.length !== 2) fail(`Expected a 401, forced refresh and one action retry; refresh calls=${refreshCount}, field action requests=${fieldActionAttempts.length}.`);
      const firstAction = JSON.parse(fieldActionAttempts[0].body);
      const secondAction = JSON.parse(fieldActionAttempts[1].body);
      const savedAccessToken = await evaluate("JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.access_token || ''");
      if (fieldActionAttempts[0].authorization === fieldActionAttempts[1].authorization || fieldActionAttempts[1].authorization !== `Bearer ${savedAccessToken}`) fail(`Field action did not retry with the rotated access token: ${JSON.stringify(fieldActionAttempts.map(attempt => attempt.authorization))}.`);
      if (!firstAction.operation_id || firstAction.operation_id !== secondAction.operation_id) fail('Field action retry did not preserve its idempotency identifier.');
      latestRefreshToken = await evaluate("JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.refresh_token || ''");
      if (latestRefreshToken === storedRefreshToken) fail('Field action renewal did not persist its rotated refresh token.');

      const queuedAttemptStart = fieldActionAttempts.length;
      const refreshCountBeforeQueue = refreshCount;
      failRefreshesRemaining = 2;
      expireNextFieldAction = true;
      await evaluate(`(() => {
        const item = document.querySelector('.field-actions select[name="item_id"]');
        const selectSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
        selectSetter.call(item, 'browser-check-item');
        item.dispatchEvent(new Event('input', { bubbles: true }));
        item.dispatchEvent(new Event('change', { bubbles: true }));
        const quantity = document.querySelector('.field-actions input[name="quantity"]');
        const inputSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        inputSetter.call(quantity, '1');
        quantity.dispatchEvent(new Event('input', { bubbles: true }));
        quantity.dispatchEvent(new Event('change', { bubbles: true }));
        item.closest('form').requestSubmit();
      })()`);
      const queuedActions = await waitFor(`new Promise(resolve => {
        const request = indexedDB.open('arcoenergy-field-cache');
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction('actions-queue', 'readonly');
          const rows = transaction.objectStore('actions-queue').getAll();
          rows.onsuccess = () => { const own = rows.result.filter(row => row.owner === 'session-check@arcoenergy.example'); database.close(); resolve(own.map(row => ({ operation_id: row.operation_id, summary: row.summary }))); };
          rows.onerror = () => { database.close(); resolve([]); };
        };
        request.onerror = () => resolve([]);
      })`, 'field action retained after renewal failure', rows => Array.isArray(rows) && rows.length > 0);
      await waitForRequestCount(refreshCountBeforeQueue + 2, 'queued operation refresh retry after a temporary failure');
      const queuedId = queuedActions[0].operation_id;
      const queuedAttempts = fieldActionAttempts.slice(queuedAttemptStart);
      if (refreshCount < refreshCountBeforeQueue + 2 || queuedAttempts.length < 2) fail(`Expected failed refresh attempts and a queued field action; refresh calls=${refreshCount}, action retries=${queuedAttempts.length}.`);
      if (queuedAttempts.some(attempt => JSON.parse(attempt.body).operation_id !== queuedId)) fail('Failed-refresh retry changed or lost the queued action identifier.');
      if (queuedActions.length !== 1) fail(`Expected one pending field action after refresh failure, received ${queuedActions.length}.`);
    } else if (route === '/workspace') {
      await waitFor("Boolean(document.querySelector('button[aria-label=\"Cotizador AI\"]'))", 'Cotizador AI action on workspace home');
      await evaluate("document.querySelector('button[aria-label=\"Cotizador AI\"]')?.click()");
      await waitFor("Boolean(document.querySelector('section[role=dialog][aria-labelledby=sp-agent-focus-title] textarea[aria-label=\"Mensaje para el cotizador\"]'))", 'agentic quote workspace with chat and preview');
      await evaluate(`(() => {
        const input = document.querySelector('textarea[aria-label="Mensaje para el cotizador"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(input, 'Recomienda un paquete para revisar');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.closest('form').requestSubmit();
      })()`);
      await waitFor("document.body.innerText.includes('Revisa el preview del paquete')", 'agent response in cotizador preview');
      if (agentChatRequests !== 1) fail(`Expected one simulated cotizador agent request, received ${agentChatRequests}.`);
      if (!await evaluate("Boolean(document.querySelector('section[aria-label=\"Vista previa de cotización\"]'))")) fail('The cotizador did not show its spatial preview.');
      latestRefreshToken = await evaluate("JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.refresh_token || ''");
    } else if (route === '/crm') {
      await evaluate("document.querySelector('button.agent-launcher')?.click()");
      await waitFor("Boolean(document.querySelector('section[aria-label=\"¿Qué necesitas resolver?\"] input[aria-label=Mensaje]'))", 'CRM agent chat panel');
      await evaluate(`(() => {
        const input = document.querySelector('section[aria-label="¿Qué necesitas resolver?"] input[aria-label="Mensaje"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, 'Programa seguimiento de prueba');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.closest('form').requestSubmit();
      })()`);
      await waitFor("document.body.innerText.includes('Programar seguimiento de prueba')", 'agent confirmation preview');
      if (agentChatRequests !== 1) fail(`Expected one simulated agent request, received ${agentChatRequests}.`);
      const storageKey = await evaluate("Object.keys(sessionStorage).find(key => key.startsWith('arcoenergy-agent:')) || ''");
      const storedChat = await evaluate(`sessionStorage.getItem(${JSON.stringify(storageKey)}) || ''`);
      if (!storageKey || storedChat.includes('browser-check-secret-token') || storedChat.includes('browser-check-idempotency-key')) fail('The CRM chat did not persist under the user key or stored confirmation credentials.');
      await send('Page.reload');
      await waitFor("document.querySelector('button.agent-launcher') && document.querySelector('input[name=password]') === null", 'CRM after authenticated agent chat reload');
      await evaluate("document.querySelector('button.agent-launcher')?.click()");
      await waitFor("document.body.innerText.includes('Programar seguimiento de prueba') && document.body.innerText.includes('La confirmación anterior venció')", 'restored CRM chat with expired confirmation');
      const confirmButtons = await evaluate("Array.from(document.querySelectorAll('[aria-label=\"Confirmación de operación\"] button')).filter(button => button.textContent.includes('Confirmar y ejecutar')).length");
      if (confirmButtons !== 0) fail('A restored CRM confirmation remained executable after reload.');
      const savedChat = await evaluate(`sessionStorage.getItem(${JSON.stringify(storageKey)}) || ''`);
      if (agentChatRequests !== 1 || savedChat.includes('browser-check-secret-token')) fail('Reload lost the conversation or persisted a confirmation credential.');
      latestRefreshToken = await evaluate("JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.refresh_token || ''");
    } else if (isReviewRoute) {
      await waitFor("Boolean(document.querySelector('.story-review-page h2') && document.querySelector('.story-review-table tbody tr'))", 'story-card review table');
      const tableState = await evaluate("({text:document.body.innerText.slice(-1800),headers:Array.from(document.querySelectorAll('.story-review-table th')).map(node=>node.innerText),rows:document.querySelectorAll('.story-review-table tbody tr').length})");
      if (!tableState.headers.map(value => value.toLocaleUpperCase()).includes('N.º STORYCARD') || !tableState.headers.map(value => value.toLocaleUpperCase()).includes('STORYCARD REAL') || !tableState.headers.map(value => value.toLocaleUpperCase()).includes('STORYCARD INTERPRETADO') || !tableState.headers.map(value => value.toLocaleUpperCase()).includes('FINISHED') || !tableState.headers.map(value => value.toLocaleUpperCase()).includes('COMMENTS') || !tableState.text.includes('US-42') || !tableState.text.includes('Mario Groso')) fail(`The collaborative review route did not render the requested storycard columns and author: ${JSON.stringify(tableState)}`);
      await evaluate(`(() => {
        const filter = document.querySelector('[aria-label="Filtrar por autor"]');
        filter.value = 'Mario Groso';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor("document.querySelectorAll('.story-review-table tbody tr').length === 1 && document.body.innerText.includes('US-42')", 'filter story cards by requester');
      await evaluate(`(() => {
        const filter = document.querySelector('[aria-label="Filtrar por autor"]');
        filter.value = 'todas';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await evaluate("Array.from(document.querySelectorAll('.story-review-table tbody tr')).find(row => row.innerText.includes('US-42'))?.querySelectorAll('.finish-radios input[type=radio]').length && Array.from(Array.from(document.querySelectorAll('.story-review-table tbody tr')).find(row => row.innerText.includes('US-42')).querySelectorAll('.finish-radios input[type=radio]')).find(input => input.parentElement.innerText.includes('Terminada'))?.click()");
      const radioClick = await evaluate(`(() => { const row = Array.from(document.querySelectorAll('.story-review-table tbody tr')).find(item => item.innerText.includes('US-42')); const input = Array.from(row?.querySelectorAll('.finish-radios input[type=radio]') || []).find(item => item.parentElement.innerText.includes('Terminada')); if (!input) return 'missing'; input.click(); return JSON.stringify({checked:input.checked, disabled:input.disabled, label:input.parentElement.innerText}); })()`);
      const reviewDeadline = Date.now() + 8_000;
      while (reviewPosts.length < 1 && Date.now() < reviewDeadline) await new Promise(resolve => setTimeout(resolve, 100));
      if (!reviewPosts.length) fail(`Finished radio did not post a review: ${radioClick}; UI=${await evaluate("document.body.innerText.slice(-500)")}`);
      await waitFor("document.body.innerText.includes('Se guardó US-42 · revisión 1.') || Boolean(document.querySelector('.story-review-alert'))", 'finished status save response');
      if (!await evaluate("document.body.innerText.includes('Se guardó US-42 · revisión 1.')")) fail(`Finished status save returned an error: ${await evaluate("document.body.innerText.slice(-500)")}`);
      await evaluate("Array.from(document.querySelectorAll('.story-review-table tbody tr')).find(row => row.innerText.includes('US-42'))?.querySelector('.comment-cell .text-button')?.click()");
      await waitFor("Boolean(document.querySelector('.review-modal textarea'))", 'storycard comments modal');
      await evaluate(`(() => {
        const textarea = document.querySelector('.review-modal textarea');
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(textarea, 'Validado en la sesión Chrome de revisión.');
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        textarea.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.review-modal form button.button-primary')?.click();
      })()`);
      await waitFor("document.body.innerText.includes('Se guardó US-42 · revisión 2.')", 'saved append-only stakeholder comment');
      if (reviewPosts.length !== 2 || reviewPosts[0].finished !== true || reviewPosts[1].observations !== 'Validado en la sesión Chrome de revisión.' || reviewPosts[1].finished !== true) fail(`Unexpected review payloads: ${JSON.stringify(reviewPosts)}.`);
      await send('Page.reload');
      await waitFor("document.querySelector('.story-review-page') && document.body.innerText.includes('Validado en la sesión Chrome de revisión.')", 'persisted status and comments after reload');
      const restored = await evaluate("(() => { const row = Array.from(document.querySelectorAll('.story-review-table tbody tr')).find(item => item.innerText.includes('US-42')); return {finished:Array.from(row?.querySelectorAll('.finish-radios input[type=radio]') || []).find(input => input.parentElement.innerText.includes('Terminada'))?.checked, comment:document.body.innerText.includes('Validado en la sesión Chrome de revisión.'), reviewer:document.body.innerText.includes('elder.gonzalez@arcoenergy.mx')}; })()");
      if (!restored?.finished || !restored.comment || !restored.reviewer) fail(`Review state did not persist after reload: ${JSON.stringify(restored)}.`);
      latestRefreshToken = await evaluate("JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.refresh_token || ''");
    }
    const failedRefreshExpected = refreshCount + 1;
    failRefreshesRemaining = 5;
    await evaluate(`(() => {
      const saved = JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null');
      saved.expires_at = Date.now() + 30_000;
      const value = JSON.stringify(saved);
      localStorage.setItem('arcoenergy-auth-tokens', value);
      window.dispatchEvent(new StorageEvent('storage', { key: 'arcoenergy-auth-tokens', newValue: value }));
      window.dispatchEvent(new Event('online'));
      document.dispatchEvent(new Event('visibilitychange'));
    })()`);
    await waitForRequestCount(failedRefreshExpected, 'temporary refresh retry request');
    const retainedRefreshToken = await evaluate("JSON.parse(localStorage.getItem('arcoenergy-auth-tokens') || 'null')?.refresh_token || ''");
    if (retainedRefreshToken !== latestRefreshToken) fail(`A temporary refresh outage discarded the saved session on ${route}.`);
    await waitFor(`!document.querySelector('input[name=password]') && Boolean(localStorage.getItem('arcoenergy-auth-tokens'))`, 'session retention through temporary refresh outage');
    if (route === '/workspace' || route === '/crm-review') {
      await evaluate("document.querySelector('button[aria-label=\"Opciones de cuenta\"]')?.click()");
      await waitFor("Boolean(document.querySelector('button[title=\"Cerrar sesión\"]'))", 'workspace account menu');
    }
    await evaluate("document.querySelector('button[title=\"Cerrar sesión\"]')?.click()");
    await waitFor(`location.pathname.endsWith('/login') && Boolean(document.querySelector('input[name=password]')) && !localStorage.getItem('arcoenergy-auth-tokens')`, 'explicit logout clearing the saved session');
    failRefreshesRemaining = 0;
    await waitFor("Boolean(document.querySelector('input[name=email]')) && Boolean(document.querySelector('input[name=password]'))", 'login form restored after logout');
    await evaluate(`(() => {
      const set = (name, value) => {
        const input = document.querySelector('input[name="' + name + '"]');
        if (!input) return false;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      };
      const remember = document.querySelector('input[name="remember_device"]');
      if (remember?.checked) remember.click();
      if (!set('email', 'session-check@arcoenergy.example') || !set('password', 'test-only-session-password')) throw new Error('CRM login inputs were not available');
      document.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`);
    try {
      await waitFor("Boolean(sessionStorage.getItem('arcoenergy-auth-tokens')) && !localStorage.getItem('arcoenergy-auth-tokens')", 'session-only token storage when remember-device is unchecked');
    } catch (error) {
      fail(`${error.message}; second login calls=${loginCount}, state=${await evaluate("JSON.stringify({path:location.pathname,loginVisible:Boolean(document.querySelector('input[name=password]')),email:document.querySelector('input[name=email]')?.value,passwordLength:document.querySelector('input[name=password]')?.value.length,buttonDisabled:document.querySelector('form button[type=submit]')?.disabled,remember:document.querySelector('input[name=remember_device]')?.checked,local:localStorage.getItem('arcoenergy-auth-tokens'),session:sessionStorage.getItem('arcoenergy-auth-tokens'),body:document.body.innerText.slice(0,500)})")}`);
    }
    await send('Page.reload');
    try {
      await waitFor(`!document.querySelector('input[name=password]') && Boolean(sessionStorage.getItem('arcoenergy-auth-tokens'))`, 'session-only login restored after page reload');
    } catch (error) {
      fail(`${error.message}; refresh calls=${refreshCount}; state=${await evaluate("JSON.stringify({path:location.pathname,loginVisible:Boolean(document.querySelector('input[name=password]')),remember:document.querySelector('input[name=remember_device]')?.checked,local:localStorage.getItem('arcoenergy-auth-tokens'),session:sessionStorage.getItem('arcoenergy-auth-tokens'),body:document.body.innerText.slice(0,500)})")}`);
    }
  } finally {
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    child.kill('SIGTERM');
    await new Promise(resolve => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 3000).unref();
    });
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  }
}

const installationFixture = {
  id: 'browser-check-order', folio: 'AE-CHECK-1', scheduled_at: null,
  lead_installer: 'session-check@arcoenergy.example', assigned_installers: ['session-check@arcoenergy.example'],
  confirmed_installers: [], status: 'assigned', notes: '',
  customer: { id: 'browser-check-customer', name: 'Cliente de verificación', city: 'Tampico', address: 'Tampico' },
  checklist: [], materials: [{ item_id: 'browser-check-item', item_name: 'Panel de verificación', requested_quantity: 1, preissued_quantity: 0, consumed_quantity: 0, remaining_quantity: 1, remaining_to_issue: 0, available_for_order: 2, shortage_quantity: 0 }],
};
const inventoryFixture = { id: 'browser-check-item', name: 'Panel de verificación', category: 'Paneles', unit: 'pieza', quantity: 2, reserved_quantity: 0, available_quantity: 2, minimum_quantity: 0, unit_cost: 1, barcode: null };
const reviewCardFixture = [{
  id: 'browser-check-card', story_id: 'US-42', version: 11, iteration: 'Iteración de Chrome', stakeholder: 'Elder Gonzalez',
  requested_by: 'Mario Groso',
  source_literal: 'Conserva el relato original de la user story card.', source_type: 'WhatsApp', source_reference: 'history-cards.md#US-42',
  source_attribution: 'Elder Gonzalez', source_confidence: 'verbatim', normalized_story: 'Revisar las tarjetas con su stakeholder.',
  acceptance_criteria: ['El checklist aparece para revisión.', 'Las observaciones se conservan por iteración.'],
  unresolved_questions: ['La validación final corresponde al stakeholder.'], linked_cards: [], created_at: '2026-11-14T18:00:00Z',
}, {
  id: 'browser-check-card-other', story_id: 'US-40', version: 1, iteration: 'Iteración de Chrome', stakeholder: 'Equipo',
  requested_by: 'Goito Profugo', source_literal: 'Otra solicitud.', source_type: 'WhatsApp', source_reference: 'history-cards.md#US-40',
  source_attribution: 'Goito Profugo', source_confidence: 'verbatim', normalized_story: 'Tarjeta de otra persona solicitante.',
  acceptance_criteria: ['No aparece al filtrar por Mario.'], unresolved_questions: [], linked_cards: [], created_at: '2026-11-14T18:00:00Z',
}];

function tokenResponse(sequence, route) {
  const installerPermissions = ['installations:read', 'inventory:read', 'inventory:write', 'expenses:write'];
  return {
    access_token: `browser-check-access-${sequence}`,
    refresh_token: `browser-check-refresh-${sequence}`,
    token_type: 'bearer', expires_in: 900,
    identity: {
      user_id: 'browser-check-user', organization_id: 'arcoenergy',
      roles: route === '/app' ? ['instalador'] : route === '/crm-review' ? ['marketing'] : ['administrador'],
      permissions: route === '/app' ? installerPermissions : permissions,
      email: 'session-check@arcoenergy.example', name: 'Browser Session Check',
    },
  };
}

for (const route of ['/app', '/workspace', '/crm-review']) {
  await verifySurface(route);
  console.log(route === '/app'
    ? '/app login, saved-session and expired-access field-action checks passed.'
    : route === '/crm-review'
      ? '/crm/story-cards/review table, author filter, finished radio, comment modal and persistence checks passed.'
      : `${route} login and saved-session browser checks passed.`);
}
