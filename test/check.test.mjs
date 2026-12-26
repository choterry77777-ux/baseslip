import test from 'node:test';
import assert from 'node:assert/strict';
import {verify,txHash,recipient,micro,units,extract,decide,csv,TOPIC,TOKEN,ZERO} from '../check.js';
const hash='0x'+'1'.repeat(64), other='0x'+'9'.repeat(64), bh='0x'+'2'.repeat(64), a='0x'+'a'.repeat(40), b='0x'+'b'.repeat(40), c='0x'+'c'.repeat(40);
function log(from=a,to=b,v=1250000n,i=0) {
 return {address:TOKEN, logIndex:'0x'+i.toString(16), topics:[TOPIC,...[from,to].map(x=>'0x'+x.slice(2).padStart(64,'0'))],
 blockHash:bh,blockNumber:'0x64',transactionHash:hash,removed:false,data:'0x'+v.toString(16).padStart(64,'0')};
}
const receipt=(logs=[log()])=>({status:'0x1',transactionHash:hash,blockHash:bh,blockNumber:'0x64',logs});
const report=(logs)=>({...extract(hash,receipt(logs)),finalized:true});
const error=code=>e=>e.code===code;
const fixtures={eth_chainId:'0x2105',eth_getTransactionReceipt:receipt(),eth_getBlockByNumber:{number:'0x64',hash:bh,transactions:[hash],timestamp:'0x65000000'}};
function rpc(modify=()=>{}) {
 return async (url,opts)=>{
   const calls=JSON.parse(opts.body), results=calls.map(({id,method,params})=>{
    const result={jsonrpc:'2.0',id,result:structuredClone(fixtures[method])};
    modify(result,url,method,params,opts);
    return result;
   });
   return {ok:true,json:async()=>results.reverse()};
 };
}
test('strict URL allowlist and normalization',()=>{
 for (const url of [hash,' '+hash+' ', 'https://basescan.org/tx/'+hash+'#eventlog','https://base.blockscout.com/tx/'+hash+'?x']) assert.equal(txHash(url),hash);
 for (const bad of [a,'http://basescan.org/tx/'+hash,'https://basescan.org.invalid/tx/'+hash,'https://etherscan.io/tx/'+hash,hash+'0',hash+' '+other,'word '.repeat(12)]) assert.throws(()=>txHash(bad),error('badTx'));
});
test('reject zero address, USDC contract or invalid payee',()=>{
 for(const bad of [TOKEN,ZERO,hash,'0x123','hi']) assert.throws(()=>recipient(bad),error('badAddress'));
 assert.equal(recipient(b.toUpperCase()),b);
});
test('decimal parsing preserves all six places',()=>{
 for(const [s,x] of [['0.000001',1n],['1.2500',1250000n],['300000000000000.123456',300000000000000123456n]]) {assert.equal(micro(s),x);assert.equal(micro(units(x)),x);}
 for(const bad of ['01','1e-6','.1','1.0000001','1,001','0.00','-2','1.','Infinity','9'.repeat(72)]) assert.throws(()=>micro(bad),error('badAmount'));
 assert.equal(units(-1n),'-0.000001');assert.equal(units(2500000000n,true),'2,500.00');
});
test('only exact expected recipient AND amount give a match',()=>{
 const r=report();
 for(const [to,amt,code] of [['','','observed'],[b,'','toOnly'],['','1.25','amountOnly'],[a,'1.25','wrongTo'],[c,'1.25','wrongTo'],[b,'1.250001','wrongAmount'],[b,'1.25','matched']]) assert.equal(decide(r,to,amt).code,code);
 assert.equal(decide({...r,finalized:false},b,'1.25').code,'pending');
});
test('net includes refunds and multiple inbound transfers',()=>{
 const r=report([log(a,b,500000n),log(c,b,950000n,1),log(b,c,200000n,2),log(b,b,700000n,3)]);
 assert.equal(decide(r).code,'multiple');const d=decide(r,b,'1.25');
 assert.equal(d.net,'1.25');assert.equal(d.code,'matched');assert.equal(d.incoming,'1.45');assert.equal(d.outgoing,'0.2');
 assert.equal(decide(r,b,'1.45').code,'wrongAmount');
});
test('ignore imitation tokens, approvals and other contracts',()=>{
 const fake=report([{...log(),address:c},{...log(),topics:[other]}]);
 assert.equal(decide(fake,b,'1.25').code,'notUsdc');assert.equal(decide({...fake,status:0},b,'1.25').code,'reverted');
});
test('self-transfers, burns, zero value and immediate forwarding do not match',()=>{
 for (const logs of [[log(b,b)],[log(b,ZERO)],[log(a,b,0n)],[log(a,b),log(b,c,1250000n,1)]]) assert.equal(decide(report(logs),b,'1.25').code,'noCredit');
});
test('removed, repeated, malformed, foreign or misplaced logs stop the check',()=>{
 for(const overrides of [{removed:true},{logIndex:'x'},{topics:[TOPIC,b,a]},{data:'0x1'},{blockHash:hash},{blockNumber:'0x65'},{transactionHash:other}]) assert.throws(()=>report([{...log(),...overrides}]),error('invalidReply'));
 assert.throws(()=>report([log(),log()]),error('invalidReply'));
 assert.throws(()=>extract(hash,{...receipt(),status:'0x0'}),error('invalidReply'));
});
test('query goes only to the two nodes and preserves local fields',async()=>{
 let n=0;
 const r=await verify(hash,{fetchFn:rpc((_,url,m,p,o)=>{
   n++;assert.equal(o.credentials,'omit');assert.equal(o.referrerPolicy,'no-referrer');
   assert.equal(o.redirect,'error');assert.equal(o.body.includes(b),false);
   assert.ok(['eth_chainId','eth_getTransactionReceipt','eth_getBlockByNumber'].includes(m));
 })});
 assert.equal(n,8);assert.equal(r.finalized,true);assert.equal(decide(r,b,'1.25').code,'matched');
});
test('use the lower finalized height',async()=>{
 const r=await verify(hash,{fetchFn:rpc((x,u,m,p)=>{if(p[0]==='finalized'&&u.includes('publicnode')) x.result.number='0x63';})});
 assert.equal(r.finalized,false);
});
test('one provider cannot certify a payment', async()=>{
 for(const [method,fn,code] of [
 ['eth_chainId',x=>x.result='0x1','chain'],
 ['eth_getTransactionReceipt',x=>x.result=null,'disagree'],
 ['eth_getTransactionReceipt',x=>x.result.logs=[],'disagree'],
 ['eth_getTransactionReceipt',x=>x.result.logs[0].data=log(a,b,1n).data,'disagree'],
 ['eth_getBlockByNumber',x=>x.result.transactions=[],'disagree'],
 ['eth_getBlockByNumber',x=>x.result.hash=hash,'disagree'],
 ['eth_getBlockByNumber',x=>x.result.timestamp='0x65000001','disagree'],
 ['eth_getBlockByNumber',x=>x.error={message:'failed'},'unavailable']]){
   const fetchFn=rpc((x,u,m)=>{if(u.includes('publicnode')&&method===m)fn(x)});
   await assert.rejects(verify(hash,{fetchFn}),error(code));
 }
});
test('no result, rate limits, and invalid input fail closed',async()=>{
 await assert.rejects(verify(hash,{fetchFn:rpc((x,u,m)=>{if(m==='eth_getTransactionReceipt')x.result=null})}),error('notFound'));
 await assert.rejects(verify(hash,{fetchFn:async()=>({status:429})}),error('rateLimit'));
 let called=false;
 await assert.rejects(verify('not a tx',{fetchFn:()=>{called=true}}),error('badTx'));assert.equal(called,false);
});
test('export includes original transfer and amount precision',()=>{
 const r=report([log(a,b,17n)]);const s=csv([{report:r,check:decide(r)}]);
 assert.ok(s.includes(hash));assert.ok(s.includes('"0.000017"'));assert.equal(s.trim().split('\r\n').length,2);
});
import {parseResponse,reconcile} from '../settlement.js';
const publicResponse={network:'eip155:8453',success:true,transaction:hash,payer:a,amount:'1250000'};
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64');
test('x402 v2 public responses decode locally with only supported claims',()=>{
 const data={...publicResponse,extensions:{note:'synthetic'}};
 for(const input of [JSON.stringify(data),encode(data),'payment-response: '+encode(data)]){
  const parsed=parseResponse(input);
  assert.deepEqual(parsed,{hash,payer:a,amount:'1250000'});
  assert.equal(reconcile(parsed,report(),b,'1.25').code,'matched');
 }
});
test('failed, malformed, wrong-network or authorization headers are rejected',()=>{
 for(const change of [{network:'eip155:84532'},{success:false},{success:1},{payer:b+'n'},{transaction:''},{amount:'1.2'},{signature:'invalid'},{errorReason:'settlement_pending'}]){
  assert.throws(()=>parseResponse(encode({...publicResponse,...change})));
 }
 for(const raw of ['PAYMENT-SIGNATURE: '+encode(publicResponse),'abc','null','[]','a'.repeat(16385),'bad header\n'+encode(publicResponse)])assert.throws(()=>parseResponse(raw));
});
test('x402 amount and payer are untrusted and require review on conflict',()=>{
 const claim=parseResponse(encode(publicResponse));
 assert.equal(reconcile({...claim,payer:c},report(),b,'1.25').code,'responseReview');
 assert.equal(reconcile({...claim,amount:'100'},report(),b,'1.25').code,'responseReview');
 assert.equal(reconcile(claim,report(),b,'1.24').code,'wrongAmount');
 assert.equal(reconcile(claim,report(),c,'1.25').code,'wrongTo');
 assert.throws(()=>reconcile(claim,report(),'','1.25'));
 assert.throws(()=>reconcile(claim,report(),b,''));
 assert.throws(()=>reconcile(claim,{...report(),hash:other},b,'1.25'));
});
test('export counts the net amount only once across related events',()=>{
 const r=report([log(a,b,1250000n),log(b,c,250000n,1)]);
 const text=csv([{report:r,check:decide(r,b,'1')}]).trim().split('\r\n');
 assert.equal(text.length,3);
 assert.equal(text[1].split(',')[11],'"1"');assert.equal(text[2].split(',')[11],'""');
});
test('every top-level settlement claim has exactly one spelling and one value',()=>{
 const plain=JSON.stringify(publicResponse);
 for (const first of ['"success":false,','"amount":"5",','"payer":null,','"transact\\u0069on":"",','"\\u0073uccess":false,']){
  const repeated='{'+first+plain.slice(1);
  assert.throws(()=>parseResponse(repeated),error('badResponse'));
  assert.throws(()=>parseResponse(Buffer.from(repeated).toString('base64')),error('badResponse'));
 }
 for (const extensions of [null,1,[],'ignored'])assert.throws(()=>parseResponse(JSON.stringify({...publicResponse,extensions})),error('badResponse'));
 const metadata={memo:'text }[]{ "quoted" \\ end',item:{network:'another',foo:[1,2]}};
 const original=JSON.stringify({...publicResponse,extensions:metadata},null,3);
 assert.deepEqual(parseResponse(original),parseResponse(plain));
});
test('do not accept conflicting hashes at the same finalized height',async()=>{
 const fetchFn=rpc((v,url,_,p)=>{
  if(p[0]==='finalized')v.result={number:'0x70',hash:url.includes('publicnode')?other:bh};
 });
 await assert.rejects(verify(hash,{fetchFn}),error('disagree'));
 const inconsistent=rpc((v,url,_,p)=>{if(p[0]==='finalized')v.result.hash=other});
 await assert.rejects(verify(hash,{fetchFn:inconsistent}),error('disagree'));
});
test('report preserves both providers’ finality heights and the lower cutoff',async()=>{
 const fetchFn=rpc((v,url,_,p)=>{if(p[0]==='finalized'&&url.includes('publicnode'))v.result={number:'0x69',hash:other}});
 const r=await verify(hash,{fetchFn});
 assert.deepEqual(r.finalityHeads.map(i=>i.block),[100,105]);
 assert.deepEqual(r.finalityHeads.map(i=>i.source),r.sources);
 assert.equal(r.finalizedThrough,100);
 assert.equal(r.finalized,true);
});
test('cap response bytes even for an absent or understated Content-Length',async()=>{
 for (const headers of [{},{'Content-Length':'1'},{'Content-Length':'3000001'}]){
  const fetchFn=async()=>new Response(new Uint8Array(3000001),{headers});
  await assert.rejects(verify(hash,{fetchFn}),error('tooLarge'));
 }
});
test('streaming JSON accepts split chunks, refuses malformed UTF-8 and empty bodies',async()=>{
 const fetchFn=async(url,options)=>{
   const data=await (await rpc()(url,options)).json();
   const bytes=new TextEncoder().encode(JSON.stringify(data));
   return new Response(new ReadableStream({start(c){c.enqueue(bytes.slice(0,6));c.enqueue(bytes.slice(6));c.close()}}));
 };
 assert.equal((await verify(hash,{fetchFn})).hash,hash);
 for (const body of [null,new Uint8Array([255,255])])await assert.rejects(verify(hash,{fetchFn:async()=>new Response(body)}),error('unavailable'));
});

test('self-transfer policy: including a self-transfer changes neither incoming nor outgoing',()=>{
 const base=decide(report([log(a,b,250000n)]),b,'0.25');
 const withSelf=decide(report([log(a,b,250000n),log(b,b,450000n,1)]),b,'0.25');
 assert.deepEqual(withSelf,base,'self-transfer must not affect amounts, recipients or senders');
 const onlySelf=decide(report([log(b,b,450000n)]),b,'0.25');
 assert.deepEqual([onlySelf.code,onlySelf.incoming,onlySelf.outgoing,onlySelf.net],['noCredit','0','0','0']);
});
test('a receipt cannot establish payment history: an earlier credit is outside this check',()=>{
 const earlier=decide(report([log(a,b,250000n)]),b,'0.25');
 const later=decide(report([log(a,c,350000n)]),b,'0.25');
 assert.equal(earlier.code,'matched');
 assert.equal(later.code,'wrongTo','no transfer to the requested recipient in this receipt');
 assert.equal(later.net,'0','zero is scoped to this receipt, even when another receipt matched');
});
test('receipt net rule: a 50000-unit refund leaves 200000 of the requested 250000',()=>{
 const d=decide(report([log(a,b,250000n),log(b,c,50000n,1)]),b,'0.25');
 const expected=micro(d.expected),actual=micro(d.net);
 const reason='receipt net: expected '+expected+' base units, got '+actual;
 assert.equal(d.code,'wrongAmount',reason);
 assert.deepEqual([expected,actual],[250000n,200000n],reason);
 assert.equal(reason,'receipt net: expected 250000 base units, got 200000');
});
