import test from "node:test";
import assert from "node:assert/strict";
import {estimate,closeEstimate,accountStats,dayKey,limitAmount} from "../public/core.mjs";
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" != "+b);
const est=(symbol,entry,stop,risk,crossRate)=>estimate({symbol,entry,stop,risk,crossRate});
const snapshot=r=>({symbol:r.symbol,direction:r.direction,entry:r.entry,lot:r.lot,contract_size:r.contract,quote_currency:r.quote,quote_rate:r.conversion});
test("gold: five dollars is 50 reporting pips, $50 loss at 0.10 lots",()=>{
 const r=est("XAUUSD",2650,2645,50);approx(r.pips,50);approx(r.lot,.10);approx(r.loss,50);approx(r.pipValue,10);
 assert.equal(closeEstimate(snapshot(r),2645),-50);assert.equal(closeEstimate(snapshot(r),2660),100);
});
test("EURUSD and sell-side P&L",()=>{
 const r=est("EURUSD",1.105,1.106,52);approx(r.pips,10);approx(r.lot,.52);approx(r.loss,52);
 assert.equal(closeEstimate(snapshot(r),1.103),104);assert.equal(closeEstimate(snapshot(r),1.106),-52);
});
test("USDJPY uses conversion at SL and exit",()=>{
 const r=est("USDJPY",150,149.5,50);approx(r.pips,50);approx(r.lot,.14);
 approx(r.loss,7000/149.5);assert.equal(closeEstimate(snapshot(r),149.5),-46.82);
 assert.equal(closeEstimate(snapshot(r),151),92.72);
});
test("cross currency conversion is required and persisted",()=>{
 assert.throws(()=>est("EURJPY",160,159.5,50),/USD value/);
 const r=est("EURJPY",160,159.5,50,.0067);approx(r.pips,50);approx(r.lot,.14);approx(r.loss,46.9);
 assert.equal(closeEstimate(snapshot(r),161),93.8);
});
test("BTC and NASDAQ CFDs use distinct price movement",()=>{
 const b=est("BTCUSD",90000,89500,50);approx(b.pips,500);approx(b.lot,.10);approx(b.loss,50);
 const n=est("NAS100",21000,21050,50);approx(n.pips,50);approx(n.lot,1);approx(n.loss,50);
});
test("invalid inputs and rounding down",()=>{
 assert.throws(()=>est("XAUUSD",2650,2650,50));
 assert.throws(()=>est("XAUUSD",2650.005,2645,50));
 const r=est("XAUUSD",2650,2645,52);approx(r.lot,.10);
 assert.equal(est("XAUUSD",2650,2645,1).lot,0);
});
const base={starting_balance:5000,max_loss_value:10,max_loss_mode:"percent",daily_loss_value:5,daily_loss_mode:"percent",reset_offset:0};
const trade=(closed_at,realized_pnl,status="manual")=>({status,closed_at,realized_pnl});
test("realized balances, limits and open risk",()=>{
 const s=accountStats(base,[trade("2026-12-25T08:00:00Z",-50),trade("2026-12-26T10:00:00Z",100),{status:"open",planned_loss:30}],new Date("2026-12-26T12:00:00Z"));
 assert.equal(s.balance,5050);assert.equal(s.pnl,50);assert.equal(s.percent,1);assert.equal(s.daily,100);
 assert.equal(s.dailyRemaining,350);assert.equal(s.maxRemaining,550);assert.equal(s.openRisk,30);assert.equal(s.winRate,50);
});
test("daily reset offset and overall threshold",()=>{
 assert.equal(dayKey("2026-12-25T20:00:00Z",330),"2026-12-26");
 const s=accountStats({...base,reset_offset:330},[trade("2026-12-25T20:00:00Z",-250),trade("2026-12-25T01:00:00Z",-250)],new Date("2026-12-26T02:00:00Z"));
 assert.equal(s.daily,-250);assert.equal(s.balance,4500);assert.equal(s.maxRemaining,0);assert.equal(s.dailyRemaining,0);
 assert.ok(s.dailyBreach&&s.maxBreach);assert.equal(limitAmount(5000,200,"usd"),200);
});
test("negative loss room shown as a breach",()=>{
 const s=accountStats(base,[trade("2026-12-26T10:00:00Z",-600)],new Date("2026-12-26T12:00:00Z"));
 assert.equal(s.maxRemaining,-100);assert.equal(s.dailyRemaining,-350);
});

import {canTrade,preferredAccount,lifecycleCounts} from "../public/core.mjs";
test("active accounts can trade, breached accounts cannot",()=>{
 assert.equal(canTrade({status:"active"}),true);
 assert.equal(canTrade({status:"breached"}),false);
 assert.equal(canTrade(undefined),false);
});
test("account selection preserves viewed breached history; fresh view prefers active",()=>{
 const rows=[{id:"new-breached",status:"breached"},{id:"active",status:"active"},{id:"old-breached",status:"breached"}];
 assert.equal(preferredAccount(rows,null),"active");
 assert.equal(preferredAccount(rows,"old-breached"),"old-breached");
 assert.equal(preferredAccount(rows,"missing"),"active");
 assert.equal(preferredAccount([rows[0]],null),"new-breached");
 assert.equal(preferredAccount([],null),null);
 assert.deepEqual(lifecycleCounts(rows),{total:3,active:1,breached:2});
});
test("new funded account remains separate from breached account history",()=>{
 const old={...base,id:"old",status:"breached"},fresh={...base,id:"new",status:"active"};
 const rows=[{account_id:"old",...trade("2026-12-26T10:00:00Z",-500)}];
 const date=new Date("2026-12-26T12:00:00Z");
 assert.equal(accountStats(old,rows.filter(t=>t.account_id===old.id),date).balance,4500);
 assert.equal(accountStats(fresh,rows.filter(t=>t.account_id===fresh.id),date).balance,5000);
 assert.equal(accountStats(fresh,[],date).pnl,0);
 assert.equal(preferredAccount([fresh,old],"new"),"new");
});
