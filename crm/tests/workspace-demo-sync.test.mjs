import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const channels = new Set();
const storage = new Map();
const storageListeners = new Set();
globalThis.window = {
  localStorage: {
    getItem(key) { return storage.get(key) ?? null; },
    setItem(key, value) { const oldValue=storage.get(key)??null; storage.set(key,String(value)); for (const listener of storageListeners) listener({key,newValue:String(value),oldValue}); },
  },
  addEventListener(type, listener) { if(type==='storage')storageListeners.add(listener); },
  removeEventListener(type, listener) { if(type==='storage')storageListeners.delete(listener); },
};
globalThis.BroadcastChannel = class FakeBroadcastChannel {
  constructor(name) { this.name=name; this.listeners=new Set(); channels.add(this); }
  addEventListener(type, listener) { if(type==='message')this.listeners.add(listener); }
  postMessage(data) { for(const channel of channels){if(channel!==this&&channel.name===this.name)queueMicrotask(()=>{for(const listener of channel.listeners)listener({data});});} }
  close() { channels.delete(this); }
};

const crmSource = await readFile(new URL('../src/workspace-demo-sync.ts', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const pwaAppSource = await readFile(new URL('../../frontend/src/PwaDemoApp.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(crmSource, { compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext} }).outputText;
const sync = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const pwaSource = await readFile(new URL('../../frontend/src/pwa-demo-store.ts', import.meta.url), 'utf8');
const pwaCompiled = ts.transpileModule(pwaSource.replace(/^import \{ useSyncExternalStore \} from 'react';\s*/m,''), { compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext} }).outputText;
const pwa = await import(`data:text/javascript;base64,${Buffer.from(pwaCompiled).toString('base64')}`);

test('Workspace usa la misma clave, canal y versión de contrato que PWA', () => {
  assert.match(crmSource, /const KEY = 'arcoenergy-spatial-demo-v1'/);
  assert.match(crmSource, /const CHANNEL = 'arcoenergy-spatial-demo-v1'/);
  assert.match(crmSource, /schemaVersion: 1/);
  assert.match(pwaSource, /PWA_DEMO_STORAGE_KEY = 'arcoenergy-spatial-demo-v1'/);
  assert.match(pwaSource, /PWA_DEMO_CHANNEL_NAME = 'arcoenergy-spatial-demo-v1'/);
  assert.match(pwaSource, /PWA_DEMO_SCHEMA_VERSION = 1/);
  assert.match(pwaAppSource, /item\.assignedTo === "Instalador DEMO"/);
  assert.match(appSource, /assignedTo:'Instalador DEMO'/);
  assert.match(appSource, /onInventory=\{rows=>\{setInventory\(rows\);if\(isSpatialWorkspace\)syncWorkspaceInventoryToPwaDemo\(rows\);\}\}/);
  assert.match(pwaSource, /assignedTo: 'Instalador DEMO'/);
});

test('el seed DEMO contiene las colecciones que consume PWA', () => {
  storage.clear();
  const state=sync.readSharedPwaDemoState();
  assert.equal(state.schemaVersion,1);
  for(const key of ['customers','projects','installations','materials','quotes','expenses','activities','operations'])assert.ok(Array.isArray(state[key]),`${key} debe ser un array`);
  assert.ok(state.installations.some(row=>row.id==='installation-demo-paola'));
  assert.ok(state.materials.some(row=>row.id==='material-demo-panel-550w'));
});

test('los cambios DEMO incrementan revisión y conservan colecciones no modificadas', () => {
  storage.clear();
  const before=sync.readSharedPwaDemoState();
  const next=sync.writeSharedPwaDemoPatch({expenses:[{id:'expense-qa-1',operationId:'qa-1',projectId:before.projects[0].id,installationId:before.installations[0].id,amount:750,category:'Viáticos',description:'Prueba QA',createdAt:'2026-12-28T18:00:00.000Z',syncState:'local',label:'DEMO'}]});
  assert.equal(next.revision,before.revision+1);
  assert.equal(sync.readSharedPwaDemoState().expenses[0].id,'expense-qa-1');
  assert.equal(next.installations.length,before.installations.length);
  assert.equal(next.materials.length,before.materials.length);
});

test('compras y movimientos Workspace comparten existencias actualizadas y materiales nuevos con PWA', () => {
  storage.clear();
  const before=sync.readSharedPwaDemoState();
  const current=before.materials.find(row=>row.id==='material-demo-panel-550w');
  const next=sync.syncWorkspaceInventoryToPwaDemo([
    {id:'material-demo-panel-550w',name:'Panel solar 550 W',unit:'pzas',quantity:41,available_quantity:41,reserved_quantity:30,minimum_quantity:8},
    {id:'demo-stock-qa-cable',name:'Cable DEMO',unit:'m',quantity:22,available_quantity:22,reserved_quantity:0,minimum_quantity:3},
  ]);
  assert.equal(next.revision,before.revision+1);
  assert.deepEqual(next.materials.find(row=>row.id==='material-demo-panel-550w'),{...current,availableQuantity:41,reservedQuantity:30,minimumQuantity:8});
  assert.deepEqual(next.materials.find(row=>row.id==='demo-stock-qa-cable'),{id:'demo-stock-qa-cable',name:'Cable DEMO',unit:'m',availableQuantity:22,reservedQuantity:0,minimumQuantity:3,label:'DEMO'});
});

test('salida confirmada conserva una sola resta y registra consumo en la instalación PWA', () => {
  storage.clear();
  const initial=sync.readSharedPwaDemoState();
  const material=initial.materials.find(row=>row.id==='material-demo-panel-550w');
  const installation=initial.installations.find(row=>row.id==='installation-demo-paola');
  const nextInventory=sync.syncWorkspaceInventoryToPwaDemo([{id:material.id,name:material.name,unit:material.unit,quantity:32,available_quantity:32,reserved_quantity:material.reservedQuantity,minimum_quantity:material.minimumQuantity}]);
  const afterExit=sync.recordWorkspaceInventoryExitInPwaDemo({id:'qa-exit-1',item_id:material.id,item_name:material.name,unit:material.unit,quantity:2,installation_id:installation.id,created_at:'2026-12-28T18:00:00.000Z',created_by:'QA'});
  assert.equal(afterExit.materials.find(row=>row.id===material.id).availableQuantity,32,'la salida no debe descontarse dos veces');
  assert.equal(afterExit.installations.find(row=>row.id===installation.id).materials.find(row=>row.materialId===material.id).consumedQuantity,2);
  assert.equal(afterExit.operations.find(row=>row.id==='workspace-qa-exit-1').status,'local');
  assert.equal(afterExit.revision,nextInventory.revision+1);
});

test('BroadcastChannel y storage notifican suscriptores de otra vista y permiten cancelar la escucha', async () => {
  storage.clear();
  sync.readSharedPwaDemoState();
  const received=[];
  const unsubscribe=sync.subscribeSharedPwaDemo(state=>received.push(state.revision));
  sync.writeSharedPwaDemoPatch({activities:[{id:'activity-qa',operationId:'qa',kind:'expense',title:'QA',summary:'Evento compartido',projectId:'project-demo-paola',createdAt:'2026-12-28T18:00:00.000Z',actor:'QA',syncState:'local',label:'DEMO'}]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(received.length>=1,'el canal debe notificar al suscriptor');
  const count=received.length;
  unsubscribe();
  sync.writeSharedPwaDemoPatch({activities:[]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(received.length,count,'no debe notificar después de cancelar');
});

test('operaciones de PWA se leen desde Workspace y escrituras Workspace llegan al store PWA', async () => {
  storage.clear();
  const initial=sync.readSharedPwaDemoState();
  pwa.getPwaDemoSnapshot();
  pwa.applyPwaDemoOperation({operationId:'qa-consumption-1',kind:'consumption',installationId:'installation-demo-paola',materialId:'material-demo-panel-550w',quantity:2,actor:'Instalador DEMO'});
  await new Promise(resolve=>setImmediate(resolve));
  const fromPwa=sync.readSharedPwaDemoState();
  assert.equal(fromPwa.materials.find(item=>item.id==='material-demo-panel-550w').availableQuantity,32);
  assert.equal(fromPwa.installations.find(item=>item.id==='installation-demo-paola').materials[0].consumedQuantity,2);
  assert.equal(fromPwa.operations.find(item=>item.id==='qa-consumption-1').status,'local');

  const operationId='workspace-qa-expense';
  const activityId='activity-workspace-qa-expense';
  sync.writeSharedPwaDemoPatch({
    expenses:[{id:'expense-workspace-qa-expense',operationId,projectId:initial.projects[0].id,installationId:initial.installations[0].id,accountId:'demo-account-caja',accountName:'Caja operativa DEMO',amount:750,category:'Viáticos',description:'Gasto desde Workspace',createdAt:'2026-12-28T18:00:00.000Z',syncState:'local',label:'DEMO'}],
    activities:[...fromPwa.activities,{id:activityId,operationId,kind:'expense',title:'Gasto de campo',summary:'Viáticos · QA',projectId:initial.projects[0].id,installationId:initial.installations[0].id,createdAt:'2026-12-28T18:00:00.000Z',actor:'Coordinación DEMO',syncState:'local',label:'DEMO'}],
    operations:[...fromPwa.operations,{id:operationId,kind:'expense',status:'local',createdAt:'2026-12-28T18:00:00.000Z',updatedAt:'2026-12-28T18:00:00.000Z',activityId}],
  });
  await new Promise(resolve=>setImmediate(resolve));
  const fromWorkspace=pwa.getPwaDemoSnapshot();
  assert.ok(fromWorkspace.expenses.some(item=>item.id==='expense-workspace-qa-expense'));
  const expense=fromWorkspace.expenses.find(item=>item.id==='expense-workspace-qa-expense');
  assert.equal(expense.accountId,'demo-account-caja');
  assert.equal(expense.accountName,'Caja operativa DEMO');
  assert.ok(fromWorkspace.activities.some(item=>item.id===activityId));
  assert.equal(fromWorkspace.operations.find(item=>item.id===operationId).status,'local');

  const correctionId='expense-workspace-qa-correction';
  sync.writeSharedPwaDemoPatch({expenses:[...fromWorkspace.expenses,{...expense,id:correctionId,operationId:`workspace-${correctionId}`,amount:-750,description:'Corrección DEMO QA',reversalOfId:expense.id,createdAt:'2026-12-28T19:00:00.000Z'}]});
  const afterCorrection=pwa.getPwaDemoSnapshot();
  const correction=afterCorrection.expenses.find(item=>item.id===correctionId);
  assert.equal(correction?.amount,-750);
  assert.equal(correction?.reversalOfId,expense.id);
  assert.equal(correction?.accountId,'demo-account-caja');
});
