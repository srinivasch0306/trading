
const make=(label,contract,tick,unit,quote="USD")=>({label,contract,tick,unit,quote,min:.01,step:.01,max:100});
const PRESETS={
 XAUUSD:make("Gold",100,.01,.10),
 XAGUSD:make("Silver",5000,.001,.01),
 EURUSD:make("Euro / US dollar",100000,.00001,.0001),
 GBPUSD:make("British pound / US dollar",100000,.00001,.0001),
 AUDUSD:make("Australian dollar / US dollar",100000,.00001,.0001),
 NZDUSD:make("New Zealand dollar / US dollar",100000,.00001,.0001),
 USDJPY:make("US dollar / Japanese yen",100000,.001,.01,"JPY"),
 USDCAD:make("US dollar / Canadian dollar",100000,.00001,.0001,"CAD"),
 USDCHF:make("US dollar / Swiss franc",100000,.00001,.0001,"CHF"),
 EURJPY:make("Euro / Japanese yen",100000,.001,.01,"JPY"),
 GBPJPY:make("British pound / Japanese yen",100000,.001,.01,"JPY"),
 AUDJPY:make("Australian dollar / yen",100000,.001,.01,"JPY"),
 EURGBP:make("Euro / British pound",100000,.00001,.0001,"GBP"),
 EURAUD:make("Euro / Australian dollar",100000,.00001,.0001,"AUD"),
 GBPCAD:make("British pound / Canadian dollar",100000,.00001,.0001,"CAD"),
 BTCUSD:make("Bitcoin",1,.01,1),
 ETHUSD:make("Ethereum",1,.01,1),
 NAS100:make("Nasdaq 100",1,.1,1),
 US30:make("Dow Jones",1,.1,1),
 SPX500:make("S&P 500",1,.1,1)
};
function num(v,label,zero=false){
 if(v===null||v===undefined||String(v).trim()==="")throw Error("Enter "+label+".");
 const x=Number(v);if(!Number.isFinite(x)||(zero?x<0:x<=0))throw Error(label+" must be "+(zero?"non-negative":"greater than zero")+".");return x;
}
function estimate({symbol,entry,stop,risk,crossRate=""}){
 if(!Object.hasOwn(PRESETS,symbol))throw Error("Select a supported instrument.");
 const p=PRESETS[symbol];
 entry=num(entry,"Entry price");stop=num(stop,"Stop-loss price");risk=num(risk,"Risk amount");
 const contract=num(p.contract,"Contract size"),tick=num(p.tick,"Tick size"),unit=num(p.unit,"Pip / point size");
 const min=num(p.min,"Minimum lot"),step=num(p.step,"Lot increment"),max=num(p.max,"Maximum lot");
 if(min>max)throw Error("Maximum lot cannot be smaller than minimum lot.");
 if(entry===stop)throw Error("Entry and stop-loss must be different.");
 const aligned=x=>Math.abs(x/tick-Math.round(x/tick))<1e-6;
 if(!aligned(entry)||!aligned(stop))throw Error("Price must align with tick size "+tick+".");
 const direction=entry>stop?"BUY":"SELL";
 let conversion,conversionNote="";
 if(p.quote==="USD")conversion=1;
 else if(symbol.startsWith("USD")){
  conversion=1/stop;
  conversionNote="USD conversion estimated at the stop price.";
 }else{
  conversion=num(crossRate,"USD value of 1 "+p.quote);
  conversionNote="Non-USD conversion uses your entered rate.";
 }
 const value=contract*tick*conversion;
 const ticks=Math.round(Math.abs(entry-stop)/tick),distance=ticks*tick,pips=distance/unit;
 const perLot=ticks*value;
 if(!Number.isFinite(perLot)||perLot<=0)throw Error("Invalid estimated one-lot risk.");
 const raw=risk/perLot;let lot=0;
 if(raw+1e-10>=min){
  let k=Math.floor((Math.min(max,raw)-min)/step+1e-9);
  if(k>=0)lot=Number((min+k*step).toFixed(12));
  // Prevent rounding up beyond the entered risk or broker maximum.
  while(lot>0&&(lot*perLot>risk+1e-9||lot>max+1e-10)){k--;lot=k<0?0:Number((min+k*step).toFixed(12));}
 }
 return {direction,distance,ticks,pips,unit,lot,step,min,loss:lot*perLot,pipValue:value*unit/tick,
  positionPipValue:lot*value*unit/tick,perLot,risk,entry,stop,symbol,conversionNote,contract,tick,quote:p.quote,conversion};
}

export function closeEstimate(trade, exit) {
  exit=num(exit,"Exit price");
  const entry=Number(trade.entry), lot=Number(trade.lot), contract=Number(trade.contract_size);
  const rate=trade.quote_currency==="USD"?1:trade.symbol.startsWith("USD")?1/exit:Number(trade.quote_rate);
  const pnl=(exit-entry)*(trade.direction==="BUY"?1:-1)*lot*contract*rate;
  if(!Number.isFinite(pnl)) throw Error("Invalid trade calculation.");
  return cents(pnl);
}
export const cents=x=>Math.round((Number(x)+Number.EPSILON)*100)/100;
export function dayKey(value, offset=0){
  return new Date(new Date(value).getTime()+Number(offset)*60000).toISOString().slice(0,10);
}
export function limitAmount(balance,value,mode){return cents(mode==="percent"?Number(balance)*Number(value)/100:Number(value));}
export function accountStats(account,trades,now=new Date()){
  const start=Number(account.starting_balance), today=dayKey(now,account.reset_offset);
  let pnl=0,daily=0,openRisk=0,wins=0,losses=0,closed=0,open=0;
  for(const t of trades){
    if(t.status==="open"){open++;openRisk+=Number(t.planned_loss);continue;}
    const n=Number(t.realized_pnl);
    pnl+=n;closed++;if(n>0)wins++;if(n<0)losses++;
    if(dayKey(t.closed_at,account.reset_offset)===today)daily+=n;
  }
  pnl=cents(pnl);daily=cents(daily);
  const max=limitAmount(start,account.max_loss_value,account.max_loss_mode);
  const day=limitAmount(start,account.daily_loss_value,account.daily_loss_mode);
  // Static initial-balance limits and realized net P&L only; no floating equity.
  const maxRemaining=cents(max+pnl),dailyRemaining=cents(day+daily);
  return {balance:cents(start+pnl),pnl,percent:pnl/start*100,daily,dailyPercent:daily/start*100,
    max,dailyLimit:day,maxRemaining,dailyRemaining,openRisk:cents(openRisk),
    wins,losses,closed,open,winRate:closed?wins/closed*100:0,today,
    maxBreach:maxRemaining<=0,dailyBreach:dailyRemaining<=0};
}
export {PRESETS,estimate,num};

// Account lifecycle helpers: archived/breached records remain independently selectable.
export function canTrade(account){return account?.status==="active";}
export function preferredAccount(accounts,previous){
 return accounts.find(a=>a.id===previous)?.id??accounts.find(canTrade)?.id??accounts[0]?.id??null;
}
export function lifecycleCounts(accounts){
 return {total:accounts.length,active:accounts.filter(canTrade).length,breached:accounts.filter(a=>a.status==="breached").length};
}
