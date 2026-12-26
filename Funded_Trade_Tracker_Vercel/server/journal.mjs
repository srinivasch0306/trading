import {createHash} from 'node:crypto';
import {accountStats} from '../public/core.mjs';
export const VERSION='2025-09-03';
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const validId=s=>typeof s==='string'&&ID.test(s);
const rt=v=>({rich_text:v==null||v===''?[]:[{text:{content:String(v)}}]});
const title=v=>({title:[{text:{content:String(v)}}]});
const num=v=>({number:v==null?null:Number(v)});
const date=v=>({date:v?{start:v}:null});
export const text=(page,k)=>(page?.properties?.[k]?.rich_text||[]).map(x=>x.plain_text??x.text?.content??'').join('');
const status={open:'Open',sl:'SL hit',tp:'TP hit',manual:'Manual close'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export function accountProps(a,trades){
 const s=accountStats(a,trades.filter(t=>t.account_id===a.id));
 const limit=(v,m)=>String(v)+(m==='percent'?'%':' USD');
 return {Name:title(a.name),'Record ID':rt(a.id),Status:rt(a.status),'Purchase date':date(a.purchased_on),'Starting balance':num(a.starting_balance),'Daily limit':rt(limit(a.daily_loss_value,a.daily_loss_mode)),'Max limit':rt(limit(a.max_loss_value,a.max_loss_mode)),'Reset UTC minutes':num(a.reset_offset),'Breached at':date(a.breached_at),'Realized P&L':num(s.pnl),'Recorded balance':num(s.balance),'Open trades':num(s.open),'Closed trades':num(s.closed),'Win rate (%)':num(s.closed?Math.round(s.winRate*100)/100:null)};
}
export function tradeProps(t,accountPage){
 return {Name:title(t.symbol+' '+t.direction+' · '+t.id.slice(0,8)),'Record ID':rt(t.id),'Account ID':rt(t.account_id),Account:{relation:[{id:accountPage}]},Symbol:rt(t.symbol),Direction:rt(t.direction),Opened:date(t.opened_at),Closed:date(t.closed_at),Entry:num(t.entry),SL:num(t.stop),TP:num(t.target),Lots:num(t.lot),'Planned risk':num(t.planned_loss),'Requested risk':num(t.requested_risk),Status:rt(status[t.status]||t.status),'Exit price':num(t.exit_price),'Realized P&L':num(t.realized_pnl),'P&L source':rt(t.pnl_source)};
}
export function withHash(props){return {...props,'Source hash':rt(createHash('sha256').update(JSON.stringify(props)).digest('hex'))};}
export function validateAnalysis(o){
 if(!o||typeof o!=='object')throw Error('Trade analysis is required.');
 const req=(k,max)=>{const v=typeof o[k]==='string'?o[k].trim():'';if(!v||v.length>max)throw Error('Invalid '+k+' (required, up to '+max+' characters).');return v;};
 const optional=(k,max)=>{const v=typeof o[k]==='string'?o[k].trim():'';if(v.length>max)throw Error(k+' is too long.');return v;};
 const decision=req('decision',40);if(!['Evidence-based','Prediction','Uncertain'].includes(decision))throw Error('Choose an analysis decision.');
 let screenshot=null;
 if(o.screenshot){const {mime,data}=o.screenshot;if(!['image/png','image/jpeg','image/webp'].includes(mime)||typeof data!=='string'||data.length>Math.ceil(2097152/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('Choose a PNG, JPG or WebP screenshot up to 2 MB.');const bytes=Buffer.from(data,'base64');if(!bytes.length||bytes.length>2097152)throw Error('Invalid screenshot size.');const ok=mime==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';if(!ok)throw Error('Screenshot content does not match its file type.');screenshot={mime,bytes};}
 return {decision,timeframe:req('timeframe',80),reason:req('reason',1800),invalidation:req('invalidation',1000),evidence:optional('evidence',1500),psychology:optional('psychology',500),screenshot};
}
export function analysisProps(id,a,captured){return {'Analysis ID':rt(id),Decision:rt(a.decision),Timeframe:rt(a.timeframe),'Why I am taking this trade':rt(a.reason),Invalidation:rt(a.invalidation),Evidence:rt(a.evidence),Psychology:rt(a.psychology),'Analysis captured':date(captured),'Calculator source':rt('Vercel web calculator'),'Calculator note':rt('Original calculator estimates; actual broker net P&L may differ.')};}
export function notionClient(token,fetcher=fetch,pause=340){
 let last=0;
 return async function notion(path,{method='GET',body}={}){
  for(let attempt=0;attempt<2;attempt++){
   await sleep(Math.max(0,last+pause-Date.now()));last=Date.now();
   const multipart=body instanceof FormData;
   const result=await fetcher('https://api.notion.com/v1'+path,{method,headers:{Authorization:'Bearer '+token,'Notion-Version':VERSION,...(body&&!multipart?{'Content-Type':'application/json'}:{})},body:multipart?body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
   const json=await result.json().catch(()=>({}));if(result.ok)return json;
   if(result.status===429&&attempt===0){await sleep(Math.min(3000,1000*Math.max(1,Number(result.headers.get('Retry-After'))||1)));continue;}
   throw Error('Notion HTTP '+result.status+' ('+String(json.code||'request_failed').replace(/[^a-z_]/g,'')+'). Check connection permissions and source IDs.');
  }
 };
}
export async function findPage(n,source,id){
 const r=await n('/data_sources/'+source+'/query',{method:'POST',body:{page_size:2,filter:{property:'Record ID',rich_text:{equals:id}}}});
 if(r.results.length>1||r.has_more)throw Error('Duplicate Notion record ID. Reconcile before retrying.');return r.results[0]||null;
}
export async function indexPages(n,source){
 const out=new Map();let cursor;
 do{const r=await n('/data_sources/'+source+'/query',{method:'POST',body:{page_size:100,...(cursor?{start_cursor:cursor}:{})}});for(const page of r.results){const id=text(page,'Record ID');if(!id)continue;if(out.has(id))throw Error('Duplicate Notion record ID. Reconcile before retrying.');out.set(id,page);}cursor=r.has_more?r.next_cursor:null;if(r.has_more&&!cursor)throw Error('Notion pagination failed.');}while(cursor);return out;
}
export function matches(page,props){return !!page&&text(page,'Source hash')===text({properties:withHash(props)},'Source hash');}
export async function upsert(n,source,id,props,page){
 if(matches(page,props))return page;
 if(!page)page=await findPage(n,source,id);
 if(matches(page,props))return page;
 const properties=withHash(props);
 return page?await n('/pages/'+page.id,{method:'PATCH',body:{properties}}):await n('/pages',{method:'POST',body:{parent:{type:'data_source_id',data_source_id:source},properties}});
}
export async function saveAnalysis(n,source,id,page,a,captured){
 const old=text(page,'Analysis ID');if(old===id)return page;if(old)throw Error('Analysis already locked under a different ID.');
 const properties=analysisProps(id,a,captured);
 if(a.screenshot){const {mime,bytes}=a.screenshot;const name='chart.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[mime]);const u=await n('/file_uploads',{method:'POST',body:{mode:'single_part',filename:name,content_type:mime}});const form=new FormData();form.append('file',new Blob([bytes],{type:mime}),name);const sent=await n('/file_uploads/'+u.id+'/send',{method:'POST',body:form});if(sent.status!=='uploaded')throw Error('Screenshot upload did not complete.');properties.Screenshot={files:[{name,type:'file_upload',file_upload:{id:u.id}}]};}
 return n('/pages/'+page.id,{method:'PATCH',body:{properties}});
}
export async function mirror(n,ac,tr,accounts,trades,max=8){
 const start=Date.now(),aIndex=await indexPages(n,ac),tIndex=await indexPages(n,tr);let changed=0;
 for(const a of accounts){const p=accountProps(a,trades),old=aIndex.get(a.id);if(matches(old,p))continue;if(changed>=max||Date.now()-start>30000)return {changed,more:true};aIndex.set(a.id,await upsert(n,ac,a.id,p,old));changed++;}
 for(const t of trades){const a=aIndex.get(t.account_id);if(!a)continue;const p=tradeProps(t,a.id),old=tIndex.get(t.id);if(matches(old,p))continue;if(changed>=max||Date.now()-start>30000)return {changed,more:true};await upsert(n,tr,t.id,p,old);changed++;}
 return {changed,more:false};
}
