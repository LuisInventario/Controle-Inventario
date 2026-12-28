import { getStore } from '@netlify/blobs';
const branches = ['SSP12','SSP53'];
const areas = ['Bulk Returns','Damaged','Returns','Fraude','Missort','Problem Solving','Sorting','Buffered','Containerized','Dispatch'];
const json = (value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const cleanAreas = data => areas.map((name,i)=>({name,verified:Math.min(1000000000,Math.max(0,Math.floor(Number(data?.[i]?.verified)||0))),pending:Math.min(1000000000,Math.max(0,Math.floor(Number(data?.[i]?.pending)||0))),notInventoried:!!data?.[i]?.notInventoried}));
const validDate = date => typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date+'T00:00:00Z'));
export default async request => {
 try {
  const url = new URL(request.url);
  const branch = url.searchParams.get('branch');
  if(!branches.includes(branch)) return json({error:'Unidade inválida'},400);
  const store = getStore('inventory-operational-v1');
  if(request.method==='GET') {
   const keys = await store.list({prefix:`${branch}/record/`});
   const records = (await Promise.all(keys.blobs.map(async x=>store.get(x.key,{type:'json',consistency:'strong'})))).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date));
   const draft = await store.get(`${branch}/draft`,{type:'json',consistency:'strong'});
   return json({records,draft:draft||null});
  }
  if(request.method==='POST') {
   const raw=await request.text();
   if(raw.length>100000) return json({error:'Dados muito grandes'},413);
   const data=JSON.parse(raw);
   if(data.action==='draft') {
    const draft={areas:cleanAreas(data.areas),goal:Math.max(1,Math.min(100,Number(data.goal)||98)),updatedAt:new Date().toISOString()};
    await store.setJSON(`${branch}/draft`,draft);
    return json({ok:true,draft});
   }
   if(data.action==='save') {
    if(!validDate(data.date)) return json({error:'Data inválida'},400);
    const record={date:data.date,areas:cleanAreas(data.areas),goal:Math.max(1,Math.min(100,Number(data.goal)||98)),updatedAt:new Date().toISOString()};
    await store.setJSON(`${branch}/record/${data.date}`,record);
    await store.setJSON(`${branch}/draft`,{areas:record.areas,goal:record.goal,updatedAt:record.updatedAt});
    return json({ok:true,record});
   }
   if(data.action==='delete' && validDate(data.date)) {
    await store.delete(`${branch}/record/${data.date}`);
    return json({ok:true});
   }
   return json({error:'Ação inválida'},400);
  }
  return json({error:'Método inválido'},405);
 } catch(error) {console.error(error);return json({error:'Erro no servidor. Verifique as Functions e o Netlify Blobs.'},500);}
};
export const config={path:'/api/inventory'};
