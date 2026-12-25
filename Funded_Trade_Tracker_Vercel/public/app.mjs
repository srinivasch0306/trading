import {PRESETS,estimate,num,cents,closeEstimate,accountStats,limitAmount,dayKey} from "./core.mjs";
const $=id=>document.getElementById(id);
const fmt=n=>Number(n).toLocaleString("en-US",{maximumFractionDigits:9});
const money=n=>Number(n).toLocaleString("en-US",{style:"currency",currency:"USD"});
const signed=n=>(n>0?"+":"")+money(n);
const pct=n=>(n>0?"+":"")+Number(n).toFixed(2)+"%";
const today=()=>dayKey(new Date(),-new Date().getTimezoneOffset());
const localDateTime=(date=new Date())=>new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
let db=null, user=null, accounts=[], selected=null, trades=[], result=null, loaded=false, working=false, editing=false, closing=null, generation=0;
const active=()=>accounts.find(a=>a.id===selected);
function notice(text="",error=false){$("notice").textContent=text;$("notice").hidden=!text;$("notice").classList.toggle("error",error);}
function inlineError(id,text=""){$(id).textContent=text;$(id).hidden=!text;}
function setValue(id,value){$(id).textContent=value;}
function tone(id,n){$(id).className=n>0?"buy":n<0?"sell":"";}
function option(value,text){const o=document.createElement("option");o.value=value;o.textContent=text;return o;}
function refreshCross(){
 const p=PRESETS[$("symbol").value]; $("cross").hidden=p.quote==="USD"||$("symbol").value.startsWith("USD");
 setValue("cross-label","USD value of 1 "+p.quote);
}
for(const [s,p] of Object.entries(PRESETS))$("symbol").append(option(s,s+" — "+p.label));
for(let m=-720;m<=840;m+=15){
 const a=Math.abs(m),label="UTC"+(m<0?"−":"+")+String(Math.floor(a/60)).padStart(2,"0")+":"+String(a%60).padStart(2,"0");
 $("reset-offset").append(option(String(m),label));
}
$("reset-offset").value="0";$("symbol").value="XAUUSD";refreshCross();
function updateSave(){
 $("save-trade").disabled=!(db&&user&&active()&&loaded&&result&&result.lot>0&&!working);
}
function blankResult(message){
 result=null;setValue("lot","— lots");setValue("result-caption",message);
 for(const id of ["direction","distance","pips","ticks","value","loss","profit"])setValue(id,"—");
 $("direction").className="";updateSave();
}
function warning(message,error=false){setValue("warning",message);$("warning").classList.toggle("error",error);}
function tradeData(r){
 const target=$("target").value.trim()?num($("target").value,"Take-profit price"):null;
 if(target!==null&&((r.direction==="BUY"&&target<=r.entry)||(r.direction==="SELL"&&target>=r.entry)))throw Error("Take-profit must be on the profitable side of entry.");
 if(target!==null&&Math.abs(target/r.tick-Math.round(target/r.tick))>1e-6)throw Error("Take-profit must align with tick size "+r.tick+".");
 return {symbol:r.symbol,direction:r.direction,entry:r.entry,stop:r.stop,target,requested_risk:cents(r.risk),
 lot:r.lot,planned_loss:cents(r.loss),pip_distance:r.pips,contract_size:r.contract,pip_size:r.unit,quote_currency:r.quote,quote_rate:r.conversion};
}
function calculate(explicit=false){
 const values=["entry","stop","risk"].map(id=>$(id).value);
 if(values.some(v=>!v.trim())){blankResult("Enter entry, stop-loss and risk.");warning(explicit?"Complete all required trade fields.":"Verify contract sizes and lot increments in MT5.",explicit);return;}
 try{
  const r=estimate({symbol:$("symbol").value,entry:values[0],stop:values[1],risk:values[2],crossRate:$("cross-rate").value});
  if(cents(r.risk)<=0||Math.abs(r.risk-cents(r.risk))>1e-8)throw Error("Risk must be a positive dollar amount with at most two decimals.");
  const t=tradeData(r);result=r;
  setValue("lot",r.lot.toFixed(2)+" lots");setValue("result-caption",r.lot>0?"Rounded down to lot increment.":"No nonzero lot fits the entered risk.");
  setValue("direction",r.direction);$("direction").className=r.direction==="BUY"?"buy":"sell";
  setValue("distance",fmt(r.distance));setValue("pips",fmt(r.pips)+" × "+fmt(r.unit));setValue("ticks",fmt(r.ticks));
  setValue("value",money(r.pipValue));setValue("loss",money(r.loss));setValue("profit",t.target===null?"—":money(closeEstimate(t,t.target)));
  let note=r.conversionNote+" Verify contract sizes and lot increments in MT5. Costs excluded.";
  const a=active();
  if(a&&loaded){const s=accountStats(a,trades);if(r.loss+s.openRisk>=Math.min(s.dailyRemaining,s.maxRemaining))note="Planned open risk meets or exceeds estimated loss room. "+note;}
  warning(note.trim());updateSave();
 }catch(e){blankResult("Check your inputs.");warning(e.message,true);}
}
$("trade").addEventListener("input",()=>calculate());
$("trade").addEventListener("submit",e=>{e.preventDefault();calculate(true);});
$("symbol").addEventListener("change",()=>{for(const i of ["entry","stop","target","cross-rate"])$(i).value="";refreshCross();calculate();});
$("clear").addEventListener("click",()=>{for(const i of ["entry","stop","risk","target","cross-rate"])$(i).value="";calculate();$("entry").focus();});
function checked(response){if(response.error)throw Error(response.error.message);return response.data;}
async function allRows(queryFactory,column){
 const out=[],size=500;
 for(let start=0;;start+=size){const page=checked(await queryFactory().order(column,{ascending:false}).order("id",{ascending:false}).range(start,start+size-1));out.push(...page);if(page.length<size)break;}
 return out;
}
function updateAccountOptions(){
 const old=selected;$("account-select").replaceChildren();
 if(!accounts.length)$("account-select").append(option("","No accounts yet"));
 for(const a of accounts)$("account-select").append(option(a.id,a.name+" · "+money(a.starting_balance)));
 selected=accounts.some(a=>a.id===old)?old:accounts[0]?.id||null;
 $("account-select").value=selected||"";
 $("edit-account").disabled=!selected;
 $("no-account").hidden=!!selected;
}
function renderDashboard(){
 const a=active();$("dashboard").hidden=!(a&&loaded);$("history-panel").hidden=!(a&&loaded);
 if(!a||!loaded){$("trades").replaceChildren();updateSave();return;}
 const s=accountStats(a,trades);
 setValue("balance",money(s.balance));setValue("starting","Initial "+money(a.starting_balance));
 setValue("pnl",signed(s.pnl));tone("pnl",s.pnl);setValue("pnl-percent",pct(s.percent));tone("pnl-percent",s.percent);
 setValue("daily-pnl",signed(s.daily));tone("daily-pnl",s.daily);setValue("daily-date",s.today+" · "+$("reset-offset").querySelector('option[value="'+a.reset_offset+'"]').textContent);
 setValue("win-rate",s.winRate.toFixed(1)+"%");setValue("wins",s.wins+" wins · "+s.losses+" losses · "+s.closed+" closed");
 function limit(prefix,room,total,breach){
  setValue(prefix+"-room",room<0?money(-room)+" over":money(room));tone(prefix+"-room",room<=0?-1:0);
  const progress=$(prefix+"-progress");progress.value=Math.max(0,Math.min(100,(1-room/total)*100));progress.classList.toggle("danger",breach);
  setValue(prefix+"-detail",(breach?"Limit reached · ":"")+"Original allowance "+money(total));
 }
 limit("daily",s.dailyRemaining,s.dailyLimit,s.dailyBreach);limit("overall",s.maxRemaining,s.max,s.maxBreach);
 setValue("account-note","Purchased "+a.purchased_on+" · "+s.open+" open trades · "+money(s.openRisk)+" planned open risk (not deducted from realized balance). Static realized loss limits, not live equity.");
 renderHistory();calculate();
}
function cell(row,value,sub=null,cls=""){
 const td=document.createElement("td");td.textContent=value;if(cls)td.className=cls;
 if(sub!==null){const s=document.createElement("span");s.className="sub";s.textContent=sub;td.append(s);}
 row.append(td);return td;
}
function action(text,fn,cls=""){const b=document.createElement("button");b.type="button";b.textContent=text;b.className=cls;b.addEventListener("click",fn);return b;}
function renderHistory(){
 const body=$("trades");body.replaceChildren();setValue("trade-count",trades.length+" trades");$("empty-trades").hidden=trades.length>0;
 const label={open:"Open",sl:"SL hit",tp:"TP hit",manual:"Manual close"};
 for(const t of trades){
  const row=document.createElement("tr");
  cell(row,t.symbol+" · "+t.direction,new Date(t.opened_at).toLocaleString(),t.direction==="BUY"?"buy":"sell");
  cell(row,fmt(t.entry)+" / "+fmt(t.stop)+" / "+(t.target===null?"—":fmt(t.target)),t.closed_at?"Exit "+(t.exit_price===null?"—":fmt(t.exit_price))+" · "+new Date(t.closed_at).toLocaleString():fmt(t.pip_distance)+" pips/units");
  cell(row,Number(t.lot).toFixed(2));cell(row,money(t.planned_loss));
  const st=cell(row,"");const chip=document.createElement("span");chip.className="badge "+t.status;chip.textContent=label[t.status];st.append(chip);
  cell(row,t.status==="open"?"—":signed(Number(t.realized_pnl)),t.status==="open"?null:t.pnl_source,Number(t.realized_pnl)>0?"buy":Number(t.realized_pnl)<0?"sell":"");
  const c=cell(row,"");const buttons=document.createElement("div");buttons.className="trade-actions";
  if(t.status==="open"){buttons.append(action("SL",()=>openClose(t,"sl"),"sl"),action("TP",()=>openClose(t,"tp"),"tp"),action("Close",()=>openClose(t,"manual")));}
  else buttons.append(action("Reopen",()=>reopen(t)));
  buttons.append(action("Delete",()=>deleteTrade(t)));c.append(buttons);body.append(row);
 }
}
async function loadTrades(){
 const token=++generation,id=selected;loaded=false;trades=[];renderDashboard();
 if(!id||!user)return;
 try{
  const rows=await allRows(()=>db.from("funded_trades").select("*").eq("account_id",id),"opened_at");
  if(token!==generation||id!==selected||!user)return;
  trades=rows;loaded=true;renderDashboard();
 }catch(e){if(token===generation)notice("Could not load trades: "+e.message,true);}
}
async function loadAccounts(){
 if(!user)return;
 const token=++generation;loaded=false;renderDashboard();
 try{
  const rows=await allRows(()=>db.from("funded_accounts").select("*"),"created_at");
  if(token!==generation||!user)return;
  accounts=rows;updateAccountOptions();await loadTrades();
 }catch(e){if(token===generation)notice("Could not load accounts: "+e.message,true);}
}
function setUser(session){
 const newUser=session?.user||null;
 if(user?.id===newUser?.id&&user!==null){user=newUser;return;}
 generation++;user=newUser;accounts=[];selected=null;trades=[];loaded=false;closing=null;editing=false;
 for(const id of ["account-dialog","close-dialog"])if($(id).open)$(id).close();
 $("auth-panel").hidden=!!user;$("logout").hidden=!user;$("account-panel").hidden=!user;$("identity").textContent=user?.email||"";
 $("account-select").replaceChildren(option("","Select an account"));$("edit-account").disabled=true;
 $("no-account").hidden=true;renderDashboard();calculate();
 if(user)void loadAccounts();
}
async function auth(signup){
 if(!db){notice("Database is not configured or could not connect.",true);return;}
 if(!$("auth-form").reportValidity())return;
 const email=$("email").value.trim(),password=$("password").value;
 const controls=$("auth-form").querySelectorAll("button");controls.forEach(b=>b.disabled=true);
 try{
  const data=checked(await (signup?db.auth.signUp({email,password,options:{emailRedirectTo:location.origin}}):db.auth.signInWithPassword({email,password})));
  $("password").value="";
  if(data.session){setUser(data.session);notice("");}
  else notice("Check your email for the confirmation link, then sign in.");
 }catch(e){notice(e.message,true);}
 finally{controls.forEach(b=>b.disabled=false);}
}
$("auth-form").addEventListener("submit",e=>{e.preventDefault();void auth(false);});
$("signup").addEventListener("click",()=>void auth(true));
$("logout").addEventListener("click",async()=>{try{checked(await db.auth.signOut());setUser(null);notice("Signed out.");}catch(e){notice(e.message,true);}});
$("account-select").addEventListener("change",()=>{selected=$("account-select").value||null;void loadTrades();});
$("refresh").addEventListener("click",()=>{notice("");void loadAccounts();});
for(const b of document.querySelectorAll("[data-dismiss]"))b.addEventListener("click",()=>$(b.dataset.dismiss).close());
function accountDialog(edit){
 editing=edit;const a=edit?active():null;if(edit&&!a)return;
 setValue("account-title",edit?"Account & loss limits":"New funded account");
 $("account-name").value=a?.name||"";$("account-balance").value=a?.starting_balance||"";$("purchase").value=a?.purchased_on||today();
 $("max-loss").value=a?.max_loss_value||"";$("daily-loss").value=a?.daily_loss_value||"";
 $("max-mode").value=a?.max_loss_mode||"percent";$("daily-mode").value=a?.daily_loss_mode||"percent";$("reset-offset").value=String(a?.reset_offset??0);
 $("account-balance").disabled=edit;$("purchase").disabled=edit;inlineError("account-error");$("account-dialog").showModal();
}
$("new-account").addEventListener("click",()=>accountDialog(false));
$("edit-account").addEventListener("click",()=>accountDialog(true));
$("account-form").addEventListener("submit",async e=>{
 e.preventDefault();if(!user||working)return;inlineError("account-error");
 try{
  const name=$("account-name").value.trim();if(!name)throw Error("Enter the account name.");
  const starting_balance=num($("account-balance").value,"Starting balance");
  const purchased_on=$("purchase").value;if(purchased_on>today())throw Error("Purchase date cannot be in the future.");
  const max_loss_value=num($("max-loss").value,"Maximum loss"),daily_loss_value=num($("daily-loss").value,"Daily loss");
  const max_loss_mode=$("max-mode").value,daily_loss_mode=$("daily-mode").value;
  const max=limitAmount(starting_balance,max_loss_value,max_loss_mode),day=limitAmount(starting_balance,daily_loss_value,daily_loss_mode);
  if(max>starting_balance||day>max||day<=0)throw Error("Daily loss must not exceed maximum loss; both must be positive and within the initial balance.");
  const payload={name,max_loss_value,max_loss_mode,daily_loss_value,daily_loss_mode,reset_offset:Number($("reset-offset").value)};
  working=true;$("save-account").disabled=true;updateSave();
  if(editing){checked(await db.from("funded_accounts").update(payload).eq("id",selected).select("id").single());}
  else{const a=checked(await db.from("funded_accounts").insert({...payload,starting_balance,purchased_on}).select("id").single());selected=a.id;}
  $("account-dialog").close();notice("Account saved.");await loadAccounts();
 }catch(err){inlineError("account-error",err.message);if(!$("account-dialog").open)notice(err.message,true);}
 finally{working=false;$("save-account").disabled=false;updateSave();}
});
$("save-trade").addEventListener("click",async()=>{
 calculate(true);if(!result||!active()||!loaded||!user||working||result.lot<=0)return;
 const id=selected,t=tradeData(result),s=accountStats(active(),trades);
 if(t.planned_loss+s.openRisk>=Math.min(s.maxRemaining,s.dailyRemaining)&&!confirm("This planned risk meets or exceeds estimated remaining loss room, including other open risks. Save the record anyway?"))return;
 working=true;updateSave();
 try{
  checked(await db.from("funded_trades").insert({...t,account_id:id}).select("id").single());
  notice("Trade saved as open.");for(const i of ["entry","stop","target","risk"])$(i).value="";calculate();if(selected===id)await loadTrades();
 }catch(e){notice("Could not save trade: "+e.message,true);}
 finally{working=false;updateSave();}
});
function openClose(t,status){
 if(working)return;closing={t,status};
 setValue("close-title",status==="sl"?"Mark SL hit":status==="tp"?"Mark TP hit":"Close trade");
 setValue("close-description",t.symbol+" · "+t.direction+" · "+Number(t.lot).toFixed(2)+" lots");
 $("exit-price").value=status==="sl"?t.stop:status==="tp"?(t.target??""):"";
 $("actual-pnl").value="";$("closed-at").value=localDateTime();
 inlineError("close-error");previewClose();$("close-dialog").showModal();
}
function settlement(){
 if(!closing)throw Error("No trade selected.");
 const exit=$("exit-price").value.trim()?num($("exit-price").value,"Exit price"):null;
 const actual=$("actual-pnl").value.trim();let pnl;
 if(actual!==""){pnl=Number(actual);if(!Number.isFinite(pnl))throw Error("Enter a valid net P&L.");pnl=cents(pnl);}
 else{if(exit===null)throw Error("Enter an exit price or actual net P&L.");pnl=closeEstimate(closing.t,exit);}
 return {exit_price:exit,realized_pnl:pnl,pnl_source:actual!==""?"actual":"estimated"};
}
function previewClose(){try{const p=settlement();setValue("close-preview",signed(p.realized_pnl)+" · "+p.pnl_source);tone("close-preview",p.realized_pnl);}catch{setValue("close-preview","—");$("close-preview").className="";}}
$("close-form").addEventListener("input",previewClose);
$("close-form").addEventListener("submit",async e=>{
 e.preventDefault();if(!closing||working||!user)return;inlineError("close-error");
 const {t,status}=closing;try{
  const p=settlement();let closed=new Date($("closed-at").value);
  const opened=new Date(t.opened_at),now=new Date();
  if(!Number.isFinite(closed.getTime())||closed>now)throw Error("Close time must be valid and cannot be in the future.");
  // datetime-local has minute precision; allow an immediate close in the same minute.
  if(closed<opened&&Math.floor(closed/60000)===Math.floor(opened/60000))closed=opened;
  if(closed<opened)throw Error("Close time cannot precede the saved opening time.");
  working=true;$("confirm-close").disabled=true;updateSave();
  checked(await db.from("funded_trades").update({...p,status,closed_at:closed.toISOString()}).eq("id",t.id).eq("account_id",t.account_id).eq("status","open").select("id").single());
  $("close-dialog").close();closing=null;notice("Closed trade recorded: "+signed(p.realized_pnl));await loadTrades();
 }catch(err){inlineError("close-error",err.message);if(!$("close-dialog").open)notice(err.message,true);}
 finally{working=false;$("confirm-close").disabled=false;updateSave();}
});
async function reopen(t){
 if(working||!confirm("Reopen this trade? The recorded realized P&L will be removed from the balance."))return;
 working=true;updateSave();
 try{checked(await db.from("funded_trades").update({status:"open",closed_at:null,exit_price:null,realized_pnl:null,pnl_source:null}).eq("id",t.id).eq("status",t.status).select("id").single());notice("Trade reopened.");await loadTrades();}
 catch(e){notice(e.message,true);}finally{working=false;updateSave();}
}
async function deleteTrade(t){
 if(working||!confirm("Delete this trade permanently? Account totals will be recalculated."))return;
 working=true;updateSave();
 try{checked(await db.from("funded_trades").delete().eq("id",t.id).select("id").single());notice("Trade deleted.");await loadTrades();}
 catch(e){notice(e.message,true);}finally{working=false;updateSave();}
}
// Recompute the current day's totals across reset time while the app stays open.
setInterval(()=>{if(loaded&&active()&&!working)renderDashboard();},60000);
calculate();
async function init(){
 const c=window.TRACKER_CONFIG;
 if(!c?.url||!c?.key||c.url.includes("YOUR_PROJECT")||c.key.includes("YOUR_")){
  notice("Database setup required to save trades. The calculator still works. Follow the included README.",true);return;
 }
 let role="";try{role=JSON.parse(atob(c.key.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))).role;}catch{}
 if(c.key.startsWith("sb_secret_")||role==="service_role"){notice("Invalid client key. Use a public publishable key, not a secret.",true);return;}
 try{
  const {createClient}=await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm");
  db=createClient(c.url,c.key);
  const data=checked(await db.auth.getSession());setUser(data.session);
  db.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>setUser(session),0);});
 }catch(e){notice("Database connection could not start: "+e.message,true);}
}
void init();
