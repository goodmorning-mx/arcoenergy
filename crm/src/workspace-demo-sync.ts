const KEY = 'arcoenergy-spatial-demo-v1';
const CHANNEL = 'arcoenergy-spatial-demo-v1';

export type SharedPwaDemoState = {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  profile: 'instalador' | 'ventas' | 'coordinacion';
  customers: Array<Record<string, any>>;
  projects: Array<Record<string, any>>;
  installations: Array<Record<string, any>>;
  materials: Array<Record<string, any>>;
  quotes: Array<Record<string, any>>;
  expenses: Array<Record<string, any>>;
  activities: Array<Record<string, any>>;
  operations: Array<Record<string, any>>;
};

function seed(): SharedPwaDemoState {
  return {
    schemaVersion:1, revision:0, updatedAt:'2026-12-28T09:00:00.000Z', profile:'instalador',
    customers:[
      {id:'customer-demo-paola',name:'Paola Méndez',city:'Altamira',address:'Av. de la Industria 184, Altamira',phone:'833 555 0142',email:'paola.demo@example.test',label:'DEMO'},
      {id:'customer-demo-ernesto',name:'Ernesto Castillo',city:'Tampico',address:'Col. Petrolera, Tampico',phone:'833 555 0187',email:'ernesto.demo@example.test',label:'DEMO'},
      {id:'customer-demo-lucia',name:'Lucía Torres',city:'Ciudad Madero',address:'Zona Centro, Ciudad Madero',phone:'833 555 0129',email:'lucia.demo@example.test',label:'DEMO'},
    ],
    projects:[
      {id:'project-demo-paola',customerId:'customer-demo-paola',name:'Sistema solar · Paola Méndez',address:'Av. de la Industria 184, Altamira',status:'in_progress',label:'DEMO'},
      {id:'project-demo-ernesto',customerId:'customer-demo-ernesto',name:'Sistema solar · Ernesto Castillo',address:'Col. Petrolera, Tampico',status:'scheduled',label:'DEMO'},
    ],
    installations:[
      {id:'installation-demo-paola',projectId:'project-demo-paola',customerId:'customer-demo-paola',folio:'DEMO-ORD-024',scheduledAt:'2026-12-29T09:00:00-06:00',assignedTo:'Instalador DEMO',status:'in_progress',systemSummary:'16 paneles · sistema residencial',checklist:[{id:'access',label:'Confirmar acceso y área de trabajo',done:true},{id:'materials',label:'Verificar materiales antes de iniciar',done:false},{id:'mounting',label:'Instalar estructura y paneles',done:false}],materials:[{materialId:'material-demo-panel-550w',requiredQuantity:16,consumedQuantity:0,returnedQuantity:0},{materialId:'material-demo-inverter-8kw',requiredQuantity:1,consumedQuantity:0,returnedQuantity:0},{materialId:'material-demo-mount-kit',requiredQuantity:16,consumedQuantity:0,returnedQuantity:0}],label:'DEMO'},
      {id:'installation-demo-ernesto',projectId:'project-demo-ernesto',customerId:'customer-demo-ernesto',folio:'DEMO-ORD-025',scheduledAt:'2026-12-30T10:30:00-06:00',assignedTo:'Equipo DEMO',status:'scheduled',systemSummary:'20 paneles · sistema residencial',checklist:[{id:'access',label:'Confirmar acceso y área de trabajo',done:false},{id:'materials',label:'Verificar materiales antes de iniciar',done:false},{id:'mounting',label:'Instalar estructura y paneles',done:false}],materials:[{materialId:'material-demo-panel-550w',requiredQuantity:20,consumedQuantity:0,returnedQuantity:0},{materialId:'material-demo-inverter-8kw',requiredQuantity:1,consumedQuantity:0,returnedQuantity:0}],label:'DEMO'},
    ],
    materials:[{id:'material-demo-panel-550w',name:'Panel solar 550 W',unit:'pzas',availableQuantity:34,reservedQuantity:30,minimumQuantity:8,label:'DEMO'},{id:'material-demo-inverter-8kw',name:'Inversor residencial 8 kW',unit:'pzas',availableQuantity:3,reservedQuantity:2,minimumQuantity:1,label:'DEMO'},{id:'material-demo-mount-kit',name:'Kit de montaje',unit:'pzas',availableQuantity:12,reservedQuantity:16,minimumQuantity:6,label:'DEMO'}],
    quotes:[{id:'quote-demo-ernesto',customerId:'customer-demo-ernesto',projectId:'project-demo-ernesto',customerName:'Ernesto Castillo',city:'Tampico',panelCount:20,panelWatts:550,inverter:'Inversor residencial 8 kW',paymentMethod:'Contado',total:124900,status:'ready',createdAt:'2026-12-20T17:00:00.000Z',label:'DEMO'},{id:'quote-demo-lucia',customerId:'customer-demo-lucia',customerName:'Lucía Torres',city:'Ciudad Madero',panelCount:8,panelWatts:550,inverter:'Inversor residencial 5 kW',paymentMethod:'Crédito',total:51520,status:'draft',createdAt:'2026-12-24T16:30:00.000Z',label:'DEMO'}],
    expenses:[], activities:[], operations:[],
  };
}

function valid(value: unknown): value is SharedPwaDemoState {
  if (!value || typeof value !== 'object') return false;
  const row=value as Partial<SharedPwaDemoState>;
  return row.schemaVersion===1 && typeof row.revision==='number' && ['customers','projects','installations','materials','quotes','expenses','activities','operations'].every(key=>Array.isArray((row as Record<string,unknown>)[key]));
}

export function readSharedPwaDemoState(): SharedPwaDemoState {
  if(typeof window==='undefined')return seed();
  try { const stored=window.localStorage.getItem(KEY); if(stored){const parsed:unknown=JSON.parse(stored);if(valid(parsed))return parsed;} } catch { /* keep an in-memory DEMO fallback */ }
  const fresh=seed();
  try { window.localStorage.setItem(KEY,JSON.stringify(fresh)); } catch { /* session remains usable without storage */ }
  return fresh;
}

export function writeSharedPwaDemoPatch(patch: Partial<Pick<SharedPwaDemoState,'customers'|'projects'|'installations'|'materials'|'quotes'|'expenses'|'activities'|'operations'>>): SharedPwaDemoState {
  const current=readSharedPwaDemoState();
  const next={...current,...patch,revision:current.revision+1,updatedAt:new Date().toISOString()};
  try { window.localStorage.setItem(KEY,JSON.stringify(next)); } catch { /* memory-only fallback */ }
  if(typeof BroadcastChannel!=='undefined')try{const channel=new BroadcastChannel(CHANNEL);channel.postMessage(next);channel.close();}catch{ /* storage event fallback */ }
  return next;
}

export function syncWorkspaceInventoryToPwaDemo(items:Array<{id:string;name:string;unit:string;quantity:number;available_quantity?:number;reserved_quantity?:number;minimum_quantity?:number}>):SharedPwaDemoState {
  const current=readSharedPwaDemoState();
  const materials=new Map(current.materials.map(item=>[String(item.id),item]));
  for(const item of items){
    const existing=materials.get(String(item.id));
    materials.set(String(item.id),{
      ...existing,
      id:String(item.id),
      name:item.name,
      unit:item.unit,
      availableQuantity:Number(item.available_quantity??item.quantity),
      reservedQuantity:Number(item.reserved_quantity??existing?.reservedQuantity??0),
      minimumQuantity:Number(item.minimum_quantity??existing?.minimumQuantity??0),
      label:'DEMO',
    });
  }
  return writeSharedPwaDemoPatch({materials:[...materials.values()]});
}

export function recordWorkspaceInventoryExitInPwaDemo(movement:{id:string;item_id:string;item_name:string;unit:string;quantity:number;installation_id:string;created_at:string;created_by:string}):SharedPwaDemoState|null {
  const current=readSharedPwaDemoState();
  const installation=current.installations.find(item=>String(item.id)===movement.installation_id);
  if(!installation)return null;
  const lines=Array.isArray(installation.materials)?installation.materials:[];
  const hasLine=lines.some((line:any)=>String(line.materialId)===movement.item_id);
  const installationMaterials=hasLine
    ? lines.map((line:any)=>String(line.materialId)===movement.item_id?{...line,consumedQuantity:Number(line.consumedQuantity||0)+movement.quantity}:line)
    : [...lines,{materialId:movement.item_id,requiredQuantity:0,consumedQuantity:movement.quantity,returnedQuantity:0}];
  const operationId=`workspace-${movement.id}`;
  const activity={id:`activity-${operationId}`,operationId,kind:'consumption',title:'Consumo de materiales',summary:`${movement.quantity} ${movement.unit} de ${movement.item_name} · DEMO.`,projectId:String(installation.projectId||current.projects[0]?.id||''),installationId:movement.installation_id,createdAt:movement.created_at,actor:movement.created_by,syncState:'local',label:'DEMO'};
  return writeSharedPwaDemoPatch({
    installations:current.installations.map(item=>String(item.id)===movement.installation_id?{...item,materials:installationMaterials}:item),
    activities:[...current.activities,activity],
    operations:[...current.operations,{id:operationId,kind:'consumption',status:'local',createdAt:movement.created_at,updatedAt:movement.created_at,activityId:activity.id}],
  });
}

export function subscribeSharedPwaDemo(listener:(state:SharedPwaDemoState)=>void):()=>void {
  if(typeof window==='undefined')return()=>{};
  const onStorage=(event:StorageEvent)=>{if(event.key!==KEY||!event.newValue)return;try{const next:unknown=JSON.parse(event.newValue);if(valid(next))listener(next);}catch{/* ignore malformed data */}};
  window.addEventListener('storage',onStorage);
  let channel:BroadcastChannel|null=null;
  try { if(typeof BroadcastChannel!=='undefined'){channel=new BroadcastChannel(CHANNEL);channel.addEventListener('message',event=>{if(valid(event.data))listener(event.data);});} } catch { channel=null; }
  return()=>{window.removeEventListener('storage',onStorage);channel?.close();};
}
