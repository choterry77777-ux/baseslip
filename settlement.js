/* Read a public x402 v2 response. Never consume a payment authorization. */
import {CheckError,recipient,decide,micro,units} from './check.js';
const bad=()=>{throw new CheckError('badResponse')};
// JSON.parse accepts duplicate keys. A receipt must give one value per claim,
// including when one spelling uses a Unicode escape. Ignore extension content.
function uniqueClaims(data,body) {
 const keys=new Set();let depth=0;
 for(let i=0;i<data.length;i++){
   const ch=data[i];
   if(ch==='{'||ch==='['){depth++;continue}
   if(ch==='}'||ch===']'){depth--;continue}
   if(ch!=='"')continue;
   const start=i++;
   while(i<data.length&&data[i]!=='"'){if(data[i]==='\\')i++;i++}
   if(depth!==1)continue;
   let j=i+1;while(j<data.length&&/\s/.test(data[j]))j++;
   if(data[j]!==':')continue;
   const name=JSON.parse(data.slice(start,i+1));
   if(keys.has(name))bad();
   keys.add(name);
 }
 if(keys.size!==Object.keys(body).length)bad();
}
export function parseResponse(raw) {
 if(typeof raw!=='string' || raw.length>16384)bad();
 let data=raw.trim();
 if(!data.startsWith('{')){
   data=data.replace(/^PAYMENT-RESPONSE:[ \t]*/i,'');
   if(!/^[a-z0-9+/]+={0,2}$/i.test(data))bad();
   try {data=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(data),s=>s.charCodeAt(0)))} catch{bad()}
 }
 let body;try{body=JSON.parse(data)}catch{bad()}
 if(!body||Array.isArray(body)||typeof body!=='object')bad();
 uniqueClaims(data,body);
 if(Object.keys(body).some(k=>!['success','transaction','network','payer','amount','extensions'].includes(k)))bad();
 if(body.extensions!==undefined&&(!body.extensions||typeof body.extensions!=='object'||Array.isArray(body.extensions)))bad();
 if(body.success!==true || body.network!=='eip155:8453')bad();
 if(typeof body.transaction!=='string'||!/^0x[a-f\d]{64}$/i.test(body.transaction))bad();
 if(body.amount!==undefined&&(typeof body.amount!=='string'||!/^[1-9]\d{0,77}$/.test(body.amount)||BigInt(body.amount)>=(1n<<256n)))bad();
 if(body.payer!==undefined&&(typeof body.payer!=='string'||!/^0x[0-9a-f]{40}$/i.test(body.payer)||!recipient(body.payer)))bad();
 return {hash:body.transaction.toLowerCase(),payer:body.payer?.toLowerCase()||'',amount:body.amount??null};
}
export function reconcile(response,report,want,amount) {
 if(response.hash!==report.hash || !recipient(want) || !micro(amount))bad();
 const check=decide(report,want,amount);
 const warnings=[];
 if(response.amount!==null&&units(response.amount)!==check.net)warnings.push('reportedAmountDiffersFromNet');
 if(response.payer){
   const direct=report.transfers.filter(x=>x.from===response.payer&&x.to===check.target&&x.from!==x.to);
   const value=direct.reduce((n,x)=>n+BigInt(x.raw),0n);
   if(value!==micro(amount)||check.senders.length!==1||check.outgoing!=='0') warnings.push('payerRequiresManualReview');
 }
 if(check.code==='matched'&&warnings.length)check.code='responseReview';
 return {...check,responseChecks:{type:'x402-v2',payerClaim:response.payer||null,amountClaimMicro:response.amount,warnings}};
}
