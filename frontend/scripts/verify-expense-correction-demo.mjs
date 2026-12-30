import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const origin = process.env.ARCOENERGY_EXPENSES_URL || 'http://127.0.0.1:18081';
const chromeBin = process.env.CHROME_BIN || 'google-chrome';
const timeoutMs = Number(process.env.ARCOENERGY_EXPENSES_TIMEOUT_MS || 20_000);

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
  const profile = await mkdtemp(join(tmpdir(), 'arcoenergy-expenses-chrome-'));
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
        requestId, responseCode: status,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: payload === null ? '' : Buffer.from(JSON.stringify(payload)).toString('base64'),
      }).catch(() => {});
      if (path.endsWith('/auth/session/refresh')) {
        if (!authenticated) void complete(401, { detail: 'No saved QA session.' });
        else void complete(200, {
          access_token: 'expense-qa-renewed', refresh_token: 'expense-qa-refresh-renewed',
          token_type: 'bearer', expires_in: 900,
          identity: {
            user_id: 'expense-qa-user', organization_id: 'arcoenergy', roles: ['administrador'],
            permissions: ['expenses:read', 'expenses:write', 'accounts:read', 'customers:read'],
            email: 'expense-qa@arcoenergy.example', name: 'QA Gastos',
          },
        });
      } else if (path.endsWith('/auth/session/login')) {
        loginCount += 1;
        authenticated = true;
        void complete(200, {
          access_token: 'expense-qa-access', refresh_token: 'expense-qa-refresh',
          token_type: 'bearer', expires_in: 900,
          identity: {
            user_id: 'expense-qa-user', organization_id: 'arcoenergy', roles: ['administrador'],
            permissions: ['expenses:read', 'expenses:write', 'accounts:read', 'customers:read'],
            email: 'expense-qa@arcoenergy.example', name: 'QA Gastos',
          },
        });
      } else void send('Fetch.continueRequest', { requestId }).catch(() => {});
    });

    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) fail(result.result?.exception?.description || result.exceptionDetails.text);
      return result.result?.value;
    };
    const waitFor = async (expression, description) => {
      let last;
      while (Date.now() < deadline) {
        last = await evaluate(expression);
        if (last) return last;
        await new Promise(resolve => setTimeout(resolve, 120));
      }
      fail(`Timed out waiting for ${description}; last=${JSON.stringify(last)}; body=${await evaluate('document.body?.innerText?.slice(-1600)')}; requests=${JSON.stringify(requests)}.`);
    };
    const click = async selector => {
      const point = await evaluate(`(() => {const element=[...document.querySelectorAll(${JSON.stringify(selector)})].find(item=>!item.disabled&&item.getClientRects().length);if(!element)return null;const rect=element.getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};})()`);
      if (!point) fail(`No visible enabled control found for ${selector}.`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await new Promise(resolve => setTimeout(resolve, 120));
    };
    const clickText = async text => {
      const selector = `button`;
      const point = await evaluate(`(() => {const element=[...document.querySelectorAll(${JSON.stringify(selector)})].find(item=>item.innerText.trim()===${JSON.stringify(text)}&&!item.disabled&&item.getClientRects().length);if(!element)return null;const rect=element.getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};})()`);
      if (!point) fail(`No visible enabled button found with text “${text}”.`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await new Promise(resolve => setTimeout(resolve, 120));
    };
    const clickNth = async (selector, index) => {
      const point = await evaluate(`(() => {const element=[...document.querySelectorAll(${JSON.stringify(selector)})].filter(item=>!item.disabled&&item.getClientRects().length)[${index}];if(!element)return null;const rect=element.getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};})()`);
      if (!point) fail(`No visible enabled control found at ${selector}[${index}].`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await new Promise(resolve => setTimeout(resolve, 120));
    };
    const clickContaining = async (containerSelector, text) => {
      const point = await evaluate(`(() => {const element=[...document.querySelectorAll(${JSON.stringify(`${containerSelector} button`)})].find(item=>item.innerText.includes(${JSON.stringify(text)})&&!item.disabled&&item.getClientRects().length);if(!element)return null;const rect=element.getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};})()`);
      if (!point) fail(`No visible enabled button containing “${text}” in ${containerSelector}.`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await new Promise(resolve => setTimeout(resolve, 120));
    };
    const setValue = async (selector, value, kind) => {
      if (kind === 'text') {
        const focused = await evaluate(`(() => {const element=[...document.querySelectorAll(${JSON.stringify(selector)})].find(item=>item.getClientRects().length);if(!element)return false;element.focus();element.select?.();return true;})()`);
        if (!focused) fail(`Could not focus visible field ${selector}.`);
        await send('Input.insertText', { text: String(value) });
      } else {
        const set = await evaluate(`(() => {const element=[...document.querySelectorAll(${JSON.stringify(selector)})].find(item=>item.getClientRects().length);if(!element)return false;const type=${JSON.stringify(kind)};const prototype=type==='select'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(element,${JSON.stringify(String(value))});element.dispatchEvent(new Event('input',{bubbles:true}));element.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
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
    for (const [selector, value] of [['input[name=email]', 'expense-qa@arcoenergy.example'], ['input[name=password]', 'qa-only-expense-password']]) {
      await evaluate(`(() => {const element=document.querySelector(${JSON.stringify(selector)});element.focus();element.select?.();return true;})()`);
      await send('Input.insertText', { text: value });
    }
    await evaluate("document.querySelector('input[name=remember_device]')?.click()");
    await evaluate("document.querySelector('form')?.requestSubmit()");
    await waitFor("location.pathname.startsWith('/workspace')&&!document.querySelector('input[name=password]')", 'authenticated Workspace');
    if (loginCount !== 1) fail(`Expected one intercepted QA login, received ${loginCount}.`);

    await send('Page.navigate', { url: `${origin}/workspace/gastos` });
    await waitFor("location.pathname.endsWith('/workspace/gastos')&&Boolean(document.querySelector('.sp-expenses .se-expense-card'))", 'Workspace expenses');
    const note = 'QA E2E expense correction original';
    const reason = 'QA E2E linked correction validation';
    const amount = 1234.5;
    await click('.sp-expenses .se-create');
    await waitFor("Boolean(document.querySelector('input[name=amount]'))", 'new expense composer');
    await setValue('select[name=category]', 'Otro', 'select');
    await setValue('select[name=expense_type]', 'variable', 'select');
    await setValue('input[name=description]', note, 'text');
    await setValue('input[name=amount]', amount, 'input');
    const projectId = await evaluate("document.querySelector('select[name=project_id]')?.options[1]?.value||''");
    if (projectId) await setValue('select[name=project_id]', projectId, 'select');
    await click('.account-picker-trigger');
    await waitFor("Boolean(document.querySelector('.account-picker-option'))", 'account picker');
    const selectedAccount = await evaluate("(() => {const option=document.querySelector('.account-picker-option');return {id:option?.getAttribute('data-account-id')||'',name:option?.querySelector('b')?.innerText||'',balance:option?.querySelector('strong')?.innerText||''}})()");
    if (!selectedAccount.name || !selectedAccount.balance) fail(`No selectable DEMO account with a visible balance: ${JSON.stringify(selectedAccount)}.`);
    await clickNth('.account-picker-option', 0);
    await clickText('Registrar gasto');
    await waitFor(`(() => [...document.querySelectorAll('.sp-expenses .se-expense-card')].some(row=>row.innerText.includes(${JSON.stringify(note)})))()`, 'new expense visible');
    const original = await evaluate(`(() => {const rows=[...document.querySelectorAll('.sp-expenses .se-expense-card')].filter(row=>row.innerText.includes(${JSON.stringify(note)}));return {count:rows.length,text:rows[0]?.innerText||'',amount:rows[0]?.querySelector('.se-expense-title strong')?.innerText||'',accountId:document.querySelector('input[name=account_id]')?.value||''}})()`);
    if (original.count !== 1 || !original.text.includes(selectedAccount.name) || !original.text.includes('Corregir movimiento')) fail(`Created expense or its correction action is missing: ${JSON.stringify(original)}.`);
    const expenseId = await evaluate(`(() => {const state=JSON.parse(localStorage.getItem('arcoenergy-spatial-demo-v1')||'{}');return state.expenses?.find(row=>row.description===${JSON.stringify(note)})?.id||''})()`);
    if (!expenseId) fail('Created expense was not appended to the shared PWA DEMO store.');
    const correctionButton = await evaluate(`(() => {const row=[...document.querySelectorAll('.sp-expenses .se-expense-card')].find(item=>item.innerText.includes(${JSON.stringify(note)}));const button=[...row?.querySelectorAll('button')||[]].find(item=>item.innerText.includes('Corregir movimiento'));if(!button)return false;button.click();return true})()`);
    if (!correctionButton) fail('Created expense row does not expose a correction button.');
    await waitFor("document.querySelector('.sp-aw-window')?.innerText.includes('Corregir gasto')&&Boolean(document.querySelector('.sp-aw-window textarea'))", 'expense correction composer');
    await evaluate("[...document.querySelectorAll('.sp-aw-window')].at(-1)?.querySelector('textarea[name=reason]')?.focus()");
    await evaluate("[...document.querySelectorAll('.sp-aw-window')].at(-1)?.querySelector('textarea[name=reason]')?.select()");
    await send('Input.insertText', { text: reason });
    const beforeSubmit = await evaluate("(() => {window.__expenseCorrectionSubmits=0;document.addEventListener('submit',event=>{if(event.target?.querySelector('textarea[name=reason]'))window.__expenseCorrectionSubmits++},true);const windows=[...document.querySelectorAll('.sp-aw-window')];const active=windows.at(-1);return {windowCount:windows.length,activeTitle:active?.querySelector('h2')?.innerText||'',forms:[...active?.querySelectorAll('form')||[]].map(form=>({valid:form.checkValidity(),reason:form.querySelector('textarea[name=reason]')?.value,submit:[...form.querySelectorAll('button[type=submit],button:not([type])')].map(button=>({text:button.innerText,disabled:button.disabled,rect:button.getBoundingClientRect().toJSON(),topmost:button.contains(document.elementFromPoint(button.getBoundingClientRect().x+button.getBoundingClientRect().width/2,button.getBoundingClientRect().y+button.getBoundingClientRect().height/2))||document.elementFromPoint(button.getBoundingClientRect().x+button.getBoundingClientRect().width/2,button.getBoundingClientRect().y+button.getBoundingClientRect().height/2)?.closest('.sp-aw-window')===active}))}))}})()");
    const activeFormValid = beforeSubmit.forms[0]?.valid && beforeSubmit.forms[0]?.reason === reason;
    if (!beforeSubmit.windowCount || !activeFormValid) fail(`Topmost correction form is invalid or the reason was not entered: ${JSON.stringify(beforeSubmit)}.`);
    const submitRect = beforeSubmit.forms[0].submit[0].rect;
    const submitPoint = { x: submitRect.x + submitRect.width / 2, y: submitRect.y + submitRect.height / 2 };
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...submitPoint });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...submitPoint, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...submitPoint, button: 'left', clickCount: 1 });
    await new Promise(resolve=>setTimeout(resolve,500));
    const afterSubmitDebug = await evaluate(`(() => ({submitEvents:window.__expenseCorrectionSubmits||0,windows:document.querySelectorAll('.sp-aw-window').length,reason:[...document.querySelectorAll('.sp-aw-window textarea[name=reason]')].map(item=>item.value),rows:[...document.querySelectorAll('.sp-expenses .se-expense-card')].map(item=>item.innerText.slice(0,220))}))()`);
    const reversalLabel = `Corrección: ${reason}`;
    if (!afterSubmitDebug.rows.some(text=>text.includes(reversalLabel))) fail(`Correction submit did not create a visible reversal. Before=${JSON.stringify(beforeSubmit)}; after=${JSON.stringify(afterSubmitDebug)}.`);
    const correction = await evaluate(`(() => {const rows=[...document.querySelectorAll('.sp-expenses .se-expense-card')];const originals=rows.filter(row=>row.innerText.includes(${JSON.stringify(note)}));const reversals=rows.filter(row=>row.innerText.includes(${JSON.stringify(`Corrección: ${reason}`)}));return {originalCount:originals.length,originalText:originals[0]?.innerText||'',originalAmount:originals[0]?.querySelector('.se-expense-title strong')?.innerText||'',reversalCount:reversals.length,reversalText:reversals[0]?.innerText||'',reversalAmount:reversals[0]?.querySelector('.se-expense-title strong')?.innerText||'',negativeClass:Boolean(reversals[0]?.querySelector('.se-expense-title strong.se-negative'))}})()`);
    if (correction.originalCount !== 1 || !correction.originalText.includes(note) || correction.reversalCount !== 1 || !correction.reversalText.includes(reason) || !correction.negativeClass) fail(`Original and linked negative reversal were not both shown: ${JSON.stringify(correction)}.`);
    const sharedLink = await evaluate(`(() => {const state=JSON.parse(localStorage.getItem('arcoenergy-spatial-demo-v1')||'{}');const original=state.expenses?.find(row=>row.id===${JSON.stringify(expenseId)});const reversal=state.expenses?.find(row=>row.reversalOfId===${JSON.stringify(expenseId)});return {original:original&&{id:original.id,amount:original.amount,description:original.description},reversal:reversal&&{id:reversal.id,amount:reversal.amount,description:reversal.description,reversalOfId:reversal.reversalOfId,operationId:reversal.operationId}}})()`);
    if (!sharedLink.original || !sharedLink.reversal || sharedLink.reversal.reversalOfId !== sharedLink.original.id || Number(sharedLink.reversal.amount) !== -amount) fail(`Shared DEMO store does not contain a linked append-only reversal: ${JSON.stringify(sharedLink)}.`);

    await send('Page.navigate', { url: `${origin}/workspace/caja-bancos` });
    await waitFor("location.pathname.endsWith('/workspace/caja-bancos')", 'Workspace cash accounts route');
    await waitFor("[...document.querySelectorAll('.metric-card')].some(card=>card.innerText.includes('Banco DEMO 4421'))", 'account balances after correction');
    const restoredAccount = await evaluate(`(() => {const card=[...document.querySelectorAll('.metric-card')].find(item=>item.innerText.includes(${JSON.stringify(selectedAccount.name)}));return {name:card?.querySelector('b')?.innerText||'',balance:card?.querySelector('strong')?.innerText||'',text:card?.innerText||''}})()`);
    const toNumber = value => Number(String(value).replace(/[^0-9.-]/g, ''));
    if (!restoredAccount.name || toNumber(restoredAccount.balance) !== toNumber(selectedAccount.balance)) fail(`Correction did not restore account balance ${selectedAccount.balance} → ${restoredAccount.balance}.`);
    const apiRequests = requests.filter(path => path !== '/api/auth/session/login' && path !== '/api/auth/session/refresh');
    if (apiRequests.length) fail(`Expense DEMO called non-auth API routes: ${JSON.stringify(apiRequests)}.`);
    if (errors.length) fail(`Browser exceptions: ${JSON.stringify(errors)}.`);
    console.log(JSON.stringify({ result: 'PASS', loginCalls: loginCount, original, correction, sharedLink, accountBalanceBeforeCorrection: selectedAccount.balance, accountBalanceAfterCorrection: restoredAccount.balance, nonAuthApiRequests: apiRequests.length, browserExceptions: errors.length }, null, 2));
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
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

await main();
