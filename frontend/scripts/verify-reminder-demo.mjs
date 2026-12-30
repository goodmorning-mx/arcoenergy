import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';

const origin=process.env.ARCOENERGY_REMINDER_TEST_ORIGIN||'http://127.0.0.1:18081';
const chromeBin=process.env.CHROME_BIN||'google-chrome';
const timeoutMs=Number(process.env.ARCOENERGY_REMINDER_TEST_TIMEOUT_MS||20000);
const permissions=['customers:read','customers:write','quotes:read','quotes:write','installations:read','installations:write','inventory:read','inventory:write','inventory:manage','inventory:issue','inventory:costs:read','expenses:read','expenses:write','receivables:read','receivables:write','accounts:read','accounts:write','accounts:manage','suppliers:read','suppliers:manage','purchases:read','purchases:write','team:manage','sales:read','sales:write','reports:read'];
const fail=message=>{throw new Error(message);};
async function freePort(){const server=createServer();await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));const port=server.address().port;await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));return port;}
async function waitJson(url,child,deadline){let last;while(Date.now()<deadline){if(child.exitCode!==null)fail(`Chrome exited with ${child.exitCode}.`);try{const response=await fetch(url,{signal:AbortSignal.timeout(1000)});if(response.ok)return response.json();last=new Error(`HTTP ${response.status}`);}catch(error){last=error;}await new Promise(resolve=>setTimeout(resolve,120));}fail(`Chrome DevTools did not start: ${last}`);}
const profile=await mkdtemp(join(tmpdir(),'arcoenergy-reminder-chrome-'));
const port=await freePort();
const child=spawn(chromeBin,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-extensions','--no-first-run','--disable-background-networking','--disable-sync',`--user-data-dir=${profile}`,'--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${port}`,'about:blank'],{stdio:'ignore'});
let socket;const apiPaths=[];const errors=[];const consoleErrors=[];const externalUrls=[];let loginCount=0;let newTargets=0;
try{
  const deadline=Date.now()+timeoutMs;await waitJson(`http://127.0.0.1:${port}/json/version`,child,deadline);
  const created=await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'});if(!created.ok)fail(`Chrome could not create page: ${created.status}`);const target=await created.json();
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let nextId=0;const pending=new Map();
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++nextId;const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`${method} timed out`));},15000);pending.set(id,{resolve(value){clearTimeout(timer);resolve(value);},reject(error){clearTimeout(timer);reject(error);},method});socket.send(JSON.stringify({id,method,params}));});
  socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.id){const item=pending.get(message.id);if(!item)return;pending.delete(message.id);if(message.error)item.reject(new Error(`${item.method}: ${message.error.message}`));else item.resolve(message.result||{});return;}if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.text);if(message.method==='Runtime.consoleAPICalled'&&message.params.type==='error')consoleErrors.push(message.params.args.map(arg=>arg.value||arg.description||'').join(' '));if(message.method==='Page.windowOpen')externalUrls.push(message.params.url);if(message.method==='Target.targetCreated')newTargets++;if(message.method!=='Fetch.requestPaused')return;const {requestId,request}=message.params;const pathname=new URL(request.url).pathname;apiPaths.push(pathname);const respond=(status,payload)=>send('Fetch.fulfillRequest',{requestId,responseCode:status,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:payload===null?'':Buffer.from(JSON.stringify(payload)).toString('base64')}).catch(error=>{if(!error.message.includes('Invalid InterceptionId'))throw error;});const tokens={access_token:'reminder-demo-qa-access',refresh_token:'reminder-demo-qa-refresh',token_type:'bearer',expires_in:900,identity:{user_id:'reminder-demo-qa',organization_id:'arcoenergy',roles:['administrador'],permissions,email:'qa-reminder@arcoenergy.example',name:'QA Reminder Demo'}};if(pathname.endsWith('/auth/session/login')){loginCount++;void respond(200,tokens);}else if(pathname.endsWith('/auth/session/refresh'))void respond(loginCount?200:401,loginCount?tokens:{detail:'No QA session.'});else if(pathname.endsWith('/auth/session/logout'))void respond(204,null);else void respond(599,{detail:`Unexpected reminder QA API request: ${pathname}`});});
  const evaluate=async expression=>{const response=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(response.exceptionDetails)fail(response.exceptionDetails.text);return response.result?.value;};
  const waitFor=async(expression,label)=>{while(Date.now()<deadline){if(await evaluate(expression))return;await new Promise(resolve=>setTimeout(resolve,100));}fail(`Timed out waiting for ${label}.`);};
  const point=async(selector,text)=>{const result=await evaluate(`(()=>{const candidates=[...document.querySelectorAll(${JSON.stringify(selector)})];const el=${text?`candidates.find(item=>item.innerText.trim().includes(${JSON.stringify(text)}))`:'candidates[0]'};if(!el)return null;el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,disabled:el.disabled||false,label:el.innerText.trim()}})()`);if(!result)fail(`Missing ${text?`button ${JSON.stringify(text)} in `:''}${selector}.`);if(result.disabled)fail(`Button is disabled: ${result.label}`);return result;};
  const clickPoint=async p=>{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});};
  const click=async(selector,text)=>clickPoint(await point(selector,text));
  await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*://*/api/*',requestStage:'Request'}]});await send('Page.enable');await send('Target.setDiscoverTargets',{discover:true});await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:`${origin}/workspace/login`});
  await waitFor("Boolean(document.querySelector('input[name=email]'))||Boolean(document.querySelector('.sp-primary-nav'))",'Workspace login or authenticated surface');
  if(await evaluate("Boolean(document.querySelector('input[name=email]'))")){await evaluate("(()=>{const set=(name,value)=>{const el=document.querySelector(`input[name=${name}]`);const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};set('email','qa-reminder@arcoenergy.example');set('password','demo-only-not-a-real-password');document.querySelector('form')?.requestSubmit();})()");await waitFor("location.pathname==='/workspace'&&Boolean(document.querySelector('.sp-primary-nav'))",'authenticated Workspace');}
  await new Promise(resolve=>setTimeout(resolve,150));const targetBaseline=newTargets;
  await click('button[aria-label="Opciones de cuenta"]');await waitFor("Boolean(document.querySelector('.sp-demo-profile-switch button'))",'DEMO role selector');
  await click('.sp-demo-profile-switch button','Dueño');await waitFor("document.querySelector('.sp-demo-profile-switch button.active')?.innerText.trim().startsWith('Dueño')",'owner role');
  await click('button[aria-label="Opciones de cuenta"]');await click('button.sp-module-menu-trigger');await waitFor("Boolean(document.querySelector('.sp-module-drawer'))",'activity drawer');await click('.sp-module-drawer button','Cobranza');
  await waitFor("location.pathname.includes('/workspace/cobranza')&&Boolean(document.querySelector('.sp-receivables'))",'Cobranza activity');
  await waitFor("Boolean(document.querySelector('.sr-group.overdue .sr-card'))&&Boolean(document.querySelector('.sr-group.fortnight .sr-card'))",'overdue and upcoming demo payments');
  const prepOne=async(groupSelector,expectedKind,expectedTitle)=>{
    const customer=await evaluate(`document.querySelector(${JSON.stringify(`${groupSelector} .sr-card h4`)})?.innerText.trim()`);if(!customer)fail(`No customer in ${groupSelector}.`);
    await click(`${groupSelector} .sr-card button`,'Preparar aviso');
    await waitFor("Boolean(document.querySelector('.sr-reminder-activity'))",`${expectedKind} reminder composer`);
    const preview=await evaluate("({kind:document.querySelector('.sr-reminder-activity .sr-reminder-eyebrow')?.innerText,customer:document.querySelector('.sr-reminder-activity header h3')?.innerText,message:document.querySelector('.sr-reminder-message-field textarea')?.value,channel:document.querySelector('.sr-reminder-edit-grid select')?.selectedOptions[0]?.textContent.trim(),date:document.querySelector('.sr-reminder-edit-grid input[type=date]')?.value,button:[...document.querySelectorAll('.sr-reminder-activity footer button')].find(button=>button.innerText.includes('Marcar mensaje preparado'))?.disabled})");
    if(!preview.kind?.includes(expectedTitle)||preview.customer!==customer||!preview.message?.includes(customer)||preview.button)fail(`${expectedKind} reminder preview is incomplete or disabled: ${JSON.stringify(preview)}.`);
    await click('.sr-reminder-activity footer button','Marcar mensaje preparado');
    await waitFor("document.querySelector('.sr-reminder-result h3')?.innerText.includes('Recordatorio preparado')",`${expectedKind} local reminder confirmation`);
    const confirmation=await evaluate("({text:document.querySelector('.sr-reminder-result')?.innerText,channel:[...document.querySelectorAll('.sr-reminder-facts dd')].map(el=>el.innerText).find(text=>text.includes('solo preparar')||text.includes('nota local')),noSend:document.querySelector('.sr-reminder-activity')?.innerText.includes('No se envió al cliente.')})");
    if(!confirmation.noSend||!confirmation.channel)fail(`${expectedKind} reminder did not confirm safe preparation: ${JSON.stringify(confirmation)}.`);
    await click('.sr-reminder-activity footer button','Listo');await waitFor("!document.querySelector('.sr-reminder-activity')",`${expectedKind} composer close`);
    await waitFor(`document.querySelector(${JSON.stringify(`${groupSelector} .sr-card`)})?.innerText.includes('Recordatorio preparado · DEMO')`,`${expectedKind} prepared reminder chip`);
    return{customer,preview,confirmation};
  };
  const overdue=await prepOne('.sr-group.overdue','overdue','PAGO ATRASADO');
  const upcoming=await prepOne('.sr-group.fortnight','upcoming','PAGO PRÓXIMO');
  const nonAuth=apiPaths.filter(path=>!path.endsWith('/auth/session/login')&&!path.endsWith('/auth/session/refresh')&&!path.endsWith('/auth/session/logout'));
  if(nonAuth.length)fail(`Unexpected backend API calls: ${JSON.stringify(nonAuth)}.`);
  if(externalUrls.length||newTargets>targetBaseline)fail(`Reminder unexpectedly opened another target: urls=${JSON.stringify(externalUrls)}, targetCount=${newTargets}, baseline=${targetBaseline}.`);
  if(await evaluate('location.origin')!==new URL(origin).origin)fail(`Reminder navigated away from Workspace: ${await evaluate('location.href')}.`);
  if(errors.length||consoleErrors.length)fail(`Browser errors: ${JSON.stringify({errors,consoleErrors})}.`);
  console.log(JSON.stringify({result:'PASS',loginIntercepted:loginCount,overdue,upcoming,nonAuthApiCalls:nonAuth,externalUrls,additionalTargets:newTargets-targetBaseline,activityPersistence:'The prepared reminder chip is local component state; callback also appends a Workspace activity in memory. No durable storage is asserted.'},null,2));
}finally{
  try{if(socket?.readyState===WebSocket.OPEN)socket.close();}catch{}
  child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);setTimeout(()=>{child.kill('SIGKILL');resolve();},3000).unref();});await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:100});
}
