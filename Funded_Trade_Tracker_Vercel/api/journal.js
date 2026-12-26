import {validId,validateAnalysis,notionClient,findPage,accountProps,tradeProps,upsert,saveAnalysis,mirror,text} from '../server/journal.mjs';
const env=process.env;
function publicConfig(){
 const url=env.SUPABASE_URL?.replace(/\/$/,'')||'',key=env.SUPABASE_PUBLISHABLE_KEY||'',ownerEmail=env.JOURNAL_OWNER_EMAIL||'';
 let anon=false;try{anon=JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role==='anon';}catch{}
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||(!key.startsWith('sb_publishable_')&&!anon)||!ownerEmail.includes('@'))throw Error('Configure public Supabase environment variables in Vercel.');
 return {url,key,ownerEmail};
}
function fail(status,message){const e=Error(message);e.status=status;throw e;}
async function authorize(req,c){
 const h=req.headers.authorization||'';if(typeof h!=='string'||!/^Bearer [^ ]+$/.test(h))fail(401,'Unlock the journal first.');
 const headers={apikey:c.key,Authorization:h};
 const result=await fetch(c.url+'/auth/v1/user',{headers,signal:AbortSignal.timeout(10000)});
 if(!result.ok)fail(401,'Sign in again.');const user=await result.json();
 if(!user.id||user.email?.toLowerCase()!==c.ownerEmail.toLowerCase())fail(403,'Not authorized for this journal.');
 return {headers,user};
}
async function rows(c,headers,table,params={}){
 let offset=0;const out=[];for(;;){const query=new URLSearchParams({select:'*',order:'id.asc',...params,limit:'500',offset:String(offset)});const r=await fetch(c.url+'/rest/v1/'+table+'?'+query,{headers,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Could not read the existing Supabase records (HTTP '+r.status+').');const page=await r.json();if(!Array.isArray(page))throw Error('Invalid database response.');out.push(...page);if(page.length<500)return out;offset+=500;}
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 try{
  const c=publicConfig();if(req.method==='GET')return res.status(200).json(c);
  if(req.method!=='POST')return res.status(405).json({error:'Method not allowed.'});
  const {headers,user}=await authorize(req,c);
  const ac=env.NOTION_ACCOUNTS_SOURCE_ID,tr=env.NOTION_TRADES_SOURCE_ID,token=env.NOTION_TOKEN;
  if(!validId(ac)||!validId(tr)||!token)fail(503,'Notion environment variables are not configured in Vercel.');
  const n=notionClient(token);let body=req.body;if(typeof body==='string'){try{body=JSON.parse(body);}catch{fail(400,'Invalid request.');}}
  if(!body||!['mirror','analysis','view'].includes(body.action))fail(400,'Invalid action.');
  if(body.action==='mirror'){
   const accounts=await rows(c,headers,'funded_accounts',{user_id:'eq.'+user.id});const ids=new Set(accounts.map(a=>a.id));const trades=(await rows(c,headers,'funded_trades')).filter(t=>ids.has(t.account_id));
   return res.status(200).json(await mirror(n,ac,tr,accounts,trades));
  }
  if(!validId(body.id))fail(400,'Invalid trade ID.');
  const [t]=await rows(c,headers,'funded_trades',{id:'eq.'+body.id});if(!t)fail(404,'Trade not found in your account.');
  const [a]=await rows(c,headers,'funded_accounts',{id:'eq.'+t.account_id,user_id:'eq.'+user.id});if(!a)fail(403,'Account not authorized.');
  if(body.action==='view'){
   const page=await findPage(n,tr,t.id);
   if(!page||!text(page,'Analysis ID'))return res.status(200).json({captured:false});
   return res.status(200).json({captured:true,decision:text(page,'Decision'),timeframe:text(page,'Timeframe'),reason:text(page,'Why I am taking this trade'),invalidation:text(page,'Invalidation'),evidence:text(page,'Evidence'),psychology:text(page,'Psychology'),url:page.url||null});
  }
  let analysis;try{analysis=validateAnalysis(body.analysis);}catch(e){fail(400,e.message);}
  const trades=await rows(c,headers,'funded_trades',{account_id:'eq.'+a.id});
  const ap=await upsert(n,ac,a.id,accountProps(a,trades));
  const page=await upsert(n,tr,t.id,tradeProps(t,ap.id));
  const saved=await saveAnalysis(n,tr,t.id,page,analysis,t.opened_at);
  if(text(saved,'Analysis ID')!==t.id)throw Error('Notion did not confirm analysis. Retry the same pending trade.');
  return res.status(200).json({ok:true});
 }catch(e){const message=String(e.message||'Journal request failed.');return res.status(e.status||502).json({error:message.startsWith('Notion HTTP')||e.status||/^(Could not read|Configure|Duplicate|Screenshot|Invalid|Analysis|Notion did not)/.test(message)?message:'Journal request failed. Check Vercel configuration or retry.'});}
}
