const TF=new Set(["1m","5m","15m","30m","1h","4h","1d"]);
export default async function handler(req,res){
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST")return res.status(405).json({error:"POST required"});
  let b=req.body;try{if(typeof b==="string")b=JSON.parse(b)}catch{return res.status(400).json({error:"Invalid JSON"})}
  const {kind,symbol,tf,key}=b||{};
  if(kind!=="catalog"&&(kind!=="candles"||!TF.has(tf)||!/^[A-Za-z0-9]{2,24}_otc$/.test(symbol||"")))return res.status(400).json({error:"Invalid Quotex OTC symbol or timeframe"});
  if(kind==="candles"&&(typeof key!=="string"||key.length<10||key.length>256||/[\s\x00-\x1f]/.test(key)))return res.status(400).json({error:"Enter your OTCFeed API key"});
  const url=new URL(kind==="catalog"?"https://otcfeed.com/v1/symbols":"https://otcfeed.com/v1/candles");
  if(kind==="candles"){url.searchParams.set("symbol",symbol);url.searchParams.set("tf",tf);url.searchParams.set("limit","1000")}
  try{
    const headers={Accept:"application/json"};if(kind==="candles")headers.Authorization="Bearer "+key;
    const r=await fetch(url,{headers,signal:AbortSignal.timeout(12000),cache:"no-store"});
    if(!r.ok){const c=r.status;return res.status(c===429?429:c===401||c===403?403:502).json({error:c===401?"API key ভুল বা বাতিল (401)। OTCFeed dashboard থেকে আবার copy করুন।":c===403?"আপনার plan-এ এই data নেই (403)।":c===429?"Request limit শেষ (429)। Free key-তে দিনে ৫০টি। পরে চেষ্টা করুন।":"OTCFeed data দিতে পারেনি (HTTP "+c+")।"})}
    const d=await r.json();if(!d.ok)return res.status(502).json({error:"Data provider returned an error."});
    if(kind==="catalog")return res.json({symbols:(d.symbols||[]).filter(x=>x.broker==="quotex"&&x.market==="otc"&&/^[A-Za-z0-9]{2,24}_otc$/.test(x.symbol)).map(x=>({symbol:x.symbol,name:x.name,live:x.live,active:x.payout?.active,payout:x.payout?.value})),now:Date.now()});
    if(d.broker!=="quotex"||d.symbol!==symbol||d.market!=="otc"||d.tf!==tf||!Array.isArray(d.candles))return res.status(422).json({error:"Feed identity mismatch. No analysis performed."});
    return res.json({symbol,tf,broker:d.broker,market:d.market,now:Date.now(),tier:d.tier??null,delayed_minutes:d.delayed_minutes??null,login_required:d.login_required===true,payout:d.payout?{active:d.payout.active===true,at:d.payout.at,value:d.payout.value}:null,candles:d.candles.map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,complete:c.complete===true}))});
  }catch{return res.status(503).json({error:"Provider unavailable. Please retry later."})}
}
