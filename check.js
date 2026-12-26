/* BaseSlip • native Base USDC transfer reader, MIT */
export const TOKEN = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
export const TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const PROVIDERS = ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'];
export const ZERO = '0x' + '0'.repeat(40);
const H = /^0x[\da-f]{64}$/i, A = /^0x[\da-f]{40}$/i;
const PAD = /^0x0{24}[\da-f]{40}$/i;
const UINT = /^0x(0|[1-9a-f][a-f0-9]*)$/i;
export class CheckError extends Error {
  constructor(code) { super(code); this.name = 'CheckError'; this.code = code; }
}
const need = (condition, code = 'invalidReply') => { if (!condition) throw new CheckError(code); };
const lower = s => typeof s === 'string' ? s.toLowerCase() : '';
const integer = s => { need(UINT.test(s)); const n = Number(s); need(Number.isSafeInteger(n)); return n; };
function word(s) { need(H.test(s)); return lower(s); }
export function txHash(raw) {
  const s = String(raw ?? '').trim();
  if (H.test(s)) return s.toLowerCase();
  const m = s.match(/^https:\/\/(?:www\.)?(?:basescan\.org|base\.blockscout\.com)\/tx\/(0x[0-9a-f]{64})\/?(?:[?#][^\s]*)?$/i);
  need(m, 'badTx');
  return m[1].toLowerCase();
}
export function recipient(raw) {
  const a = (raw || '').trim().toLowerCase();
  if (!a) return '';
  need(A.test(a) && a !== ZERO && a !== TOKEN.toLowerCase(), 'badAddress');
  return a;
}
export function micro(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  need(/^(?:0|[1-9]\d{0,71})(?:\.\d{1,6})?$/.test(s), 'badAmount');
  const [n,f=''] = s.split('.'), x = BigInt(n+f.padEnd(6,'0'));
  need(x > 0n && x < (1n << 256n), 'badAmount');
  return x;
}
export function units(value,pretty=false) {
  const v=BigInt(value), x=v<0n ? -v : v;
  const n=(x/1000000n).toString(), f=(x%1000000n).toString().padStart(6,'0').replace(/0+$/,'').padEnd(pretty?2:0,'0');
  return (v<0n?'-':'') + (pretty?n.replace(/\B(?=(\d{3})+(?!\d))/g,','):n) + (f?'.'+f:'');
}
export function extract(hash,receipt) {
  if (receipt===null) throw new CheckError('notFound');
  need(receipt && word(receipt.transactionHash)===hash);
  const blockHash=word(receipt.blockHash), block=integer(receipt.blockNumber);
  const status=integer(receipt.status);
  need(status===0 || status===1);
  need(Array.isArray(receipt.logs));
  const found=[], seen=new Set();
  for (const l of receipt.logs) {
    if (lower(l?.address)!==TOKEN.toLowerCase() || lower(l?.topics?.[0])!==TOPIC) continue;
    need(l.removed===false && word(l.transactionHash)===hash && word(l.blockHash)===blockHash && integer(l.blockNumber)===block);
    need(Array.isArray(l.topics) && l.topics.length===3 && PAD.test(l.topics[1]) && PAD.test(l.topics[2]));
    const index=integer(l.logIndex);
    need(!seen.has(index)); seen.add(index);
    const from='0x'+lower(l.topics[1]).slice(-40),to='0x'+lower(l.topics[2]).slice(-40);
    const value=BigInt(word(l.data));
    found.push({index,from,to,raw:value.toString()});
  }
  need(status===1 || !found.length);
  return {hash,block,blockHash,status,transfers:found.sort((a,b)=>a.index-b.index)};
}
export function compare(a,b) {
  need(a && b && a.source!==b.source, 'unavailable');
  need(JSON.stringify(a.receipt)===JSON.stringify(b.receipt) && a.time===b.time, 'disagree');
  if (a.finalized===b.finalized) need(a.finalHash===b.finalHash,'disagree');
  const finalizedThrough=Math.min(a.finalized,b.finalized);
  return {network:'Base',chainId:8453,contract:TOKEN,...a.receipt,
    timestamp:new Date(a.time*1000).toISOString(),finalizedThrough,
    finalized:finalizedThrough>=a.receipt.block,checkedAt:new Date().toISOString(),
    sources:[a.source,b.source],
    finalityHeads:[a,b].map(p=>({source:p.source,block:p.finalized,blockHash:p.finalHash}))};
}
export function decide(report,want='',amount='') {
  const to=recipient(want), expected=micro(amount);
  const logs=report.transfers;
  const positive=logs.filter(x=>x.from!==x.to && x.to!==ZERO && BigInt(x.raw)>0n);
  const recipients=[...new Set(positive.map(t=>t.to))];
  const target=to || (recipients.length===1 ? recipients[0] : '');
  const incoming=logs.filter(x=>x.to===target && x.from!==target);
  const outgoing=logs.filter(x=>x.from===target && x.to!==target);
  const sum=xs=>xs.reduce((n,x)=>n+BigInt(x.raw),0n);
  const value=sum(incoming)-sum(outgoing);
  let code;
  if (report.status===0) code='reverted';
  else if (logs.length===0) code='notUsdc';
  else if (!positive.length) code='noCredit';
  else if (!target) code='multiple';
  else if (!incoming.length || !sum(incoming)) code='wrongTo';
  else if (value<=0n) code='noCredit';
  else if (expected!==null && value!==expected) code='wrongAmount';
  else if (!report.finalized) code='pending';
  else if (!to && expected!==null) code='amountOnly';
  else if (!to) code='observed';
  else if (expected===null) code='toOnly';
  else code='matched';
  const net=target && report.status===1 && logs.length ? units(value) : null;
  return {code,net,target,expected:expected===null?null:units(expected),requestedRecipient:to,
    senders:[...new Set(incoming.filter(x=>BigInt(x.raw)>0n).map(x=>x.from))],
    incoming:units(sum(incoming)),outgoing:units(sum(outgoing)),recipients};
}
// Cap decoded bytes even when the response has no Content-Length, or is compressed.
async function boundedJSON(response) {
  const limit=3_000_000;
  need(!(Number(response.headers?.get?.('content-length'))>limit),'tooLarge');
  if (!response.body?.getReader) {
    // Allow simple offline test doubles. Native responses always use a stream.
    need(!('body' in response) && typeof response.json==='function','unavailable');
    return response.json();
  }
  const reader=response.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
  let text='',bytes=0,finished=false;
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done){finished=true;break}
      bytes+=value.byteLength;
      need(bytes<=limit,'tooLarge');
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  } finally {
    if(!finished)reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
async function batch(source, calls, signal, fetchFn) {
  const payload=calls.map(([method,params],i)=>({jsonrpc:'2.0',id:i+1,method,params}));
  let r;
  try {
    r=await fetchFn(source,{method:'POST',mode:'cors',redirect:'error',credentials:'omit',
      referrerPolicy:'no-referrer',cache:'no-store',headers:{'Content-Type':'application/json'},
      signal,body:JSON.stringify(payload)});
    if (r.status===429) throw new CheckError('rateLimit');
    need(r.ok,'unavailable');
    const data=await boundedJSON(r);
    need(Array.isArray(data) && data.length===calls.length,'unavailable');
    return payload.map(({id})=>{
      const results=data.filter(v=>v?.id===id && v.jsonrpc==='2.0');
      if(results.length===1 && /archive requests require a personal token/i.test(String(results[0].error?.message||'')))
        throw new CheckError('archive');
      need(results.length===1 && !results[0].error && Object.hasOwn(results[0],'result'),'unavailable');
      return results[0].result;
    });
  } catch(e) {
    if(e instanceof CheckError) throw e;
    throw new CheckError(signal.aborted?'timeout':'unavailable');
  }
}
async function read(source,hash,signal,fetchFn) {
  const [chain,raw]=await batch(source,[['eth_chainId',[]],['eth_getTransactionReceipt',[hash]]],signal,fetchFn);
  need(integer(chain)===8453,'chain');
  const receipt=extract(hash,raw);
  const [block,final]=await batch(source,[
    ['eth_getBlockByNumber',[raw.blockNumber,false]],['eth_getBlockByNumber',['finalized',false]]],signal,fetchFn);
  need(block && word(block.hash)===receipt.blockHash && integer(block.number)===receipt.block,'disagree');
  need(Array.isArray(block.transactions) && block.transactions.some(h=>lower(h)===hash),'disagree');
  need(final && H.test(final.hash),'unavailable');
  const time=integer(block.timestamp);
  need(time>0 && time*1000<=Date.now()+120000,'invalidReply');
  const finalized=integer(final.number),finalHash=word(final.hash);
  if(finalized===receipt.block)need(finalHash===receipt.blockHash,'disagree');
  return {source,receipt,time,finalized,finalHash};
}
export async function verify(raw,{fetchFn=globalThis.fetch,timeout=18000}={}) {
  const hash=txHash(raw);
  const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),timeout);
  try {
    const pair=await Promise.allSettled(PROVIDERS.map(node=>read(node,hash,ctrl.signal,fetchFn)));
    const failures=pair.filter(r=>r.status==='rejected').map(r=>r.reason?.code||'invalidReply');
    if(failures.length===2 && failures.every(c=>c==='notFound')) throw new CheckError('notFound');
    if(failures.length>0) throw new CheckError(failures.find(c=>c!=='notFound')||'disagree');
    return compare(pair[0].value,pair[1].value);
  } finally {clearTimeout(timer); ctrl.abort();}
}
export function csv(entries) {
  const head=['network','chain_id','transaction','block_number','time_utc','finalized','token_contract','log_index','from','to','amount_usdc','net_for_target_usdc','target','result','checked_utc','review_flags'];
  const lines=[head];
  for (const {report:r,check:c} of entries) {
    for(const [i,t] of (r.transfers.length?r.transfers:[null]).entries()) {
      lines.push(['Base',8453,r.hash,r.block,r.timestamp,r.finalized,TOKEN,t?.index??'',t?.from||'',t?.to||'',t?units(t.raw):'',i===0?(c.net??''):'',c.target,c.code,r.checkedAt,(c.responseChecks?.warnings||[]).join(" ")]);
    }
  }
  return lines.map(cols=>cols.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}
