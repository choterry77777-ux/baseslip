/* BaseSlip x402 viewer. A header is untrusted input. Decode is always offline. */
import {verify,units,micro,recipient,TOKEN} from './check.js';
import {parseResponse,reconcile} from './settlement.js';
const $=id=>document.getElementById(id);
const t=(ko,en)=>document.documentElement.lang==='ko'?ko:en;
const write=(id,value)=>{$(id).textContent=value};
const visible=(id,yes)=>{$(id).hidden=!yes};
const decimal=raw=>units(raw,true);
const phase=$('phase').textContent, lookupText=$('lookup').firstChild.nodeValue;
const example={
  hash:'0x'+'ab'.repeat(32),
  payer:'0x'+'cd'.repeat(20),
  target:'0x'+'ef'.repeat(20),
  other:'0x'+'23'.repeat(20)
};
const messages={
 matched:[t('금액과 주소 일치','Amount and address match'),t('순입금액이 청구액과 같고 두 조회처 모두 거래를 확정했어요. 거래의 재사용 여부는 별도로 확인하세요.','The net amount matches and both nodes report finality. Check your records for reuse of this transaction.')],
 responseReview:[t('응답 추가 확인 필요','Review the response'),t('순입금액은 맞지만 응답에 적힌 내용과 차이가 있어요.','The net matches the invoice but a claim in the response needs review.')],
 wrongAmount:[t('금액 불일치','Amount mismatch'),t('같은 거래에서 이 주소로 들어온 금액과 나간 금액을 모두 반영했어요.','The net includes transfers both into and out of this address within the same transaction.')],
 wrongTo:[t('받는 주소 불일치','Wrong recipient'),t('입력한 주소로 들어온 공식 USDC를 찾지 못했어요.','No native USDC reached the recipient on the invoice.')],
 reverted:[t('실패한 거래','Reverted transaction'),t('서버가 성공으로 표시했지만 실제 거래는 실패했어요.','The response says success, but the on-chain transaction reverted.')],
 noCredit:[t('순입금 없음','No net credit'),t('이 거래에서 새로운 순입금을 확인할 수 없어요.','There is no positive net credit for this payment.')],
 notUsdc:[t('공식 USDC 이체 없음','No native USDC transfer'),t('이 거래에는 Base의 공식 USDC 이체 기록이 없어요.','This transaction contains no transfers from the native USDC contract on Base.')],
 pending:[t('아직 확정되지 않았어요','Waiting for finality'),t('두 조회처가 모두 이 블록까지 확정을 보고하면 다시 확인하세요.','Wait for both nodes to report finality through this block, then check again.')]
};
const errors={
 archive:t('과거 거래를 제공하지 않는 조회처가 있어요. 입금 확인을 보류했어요.','A node cannot serve this older receipt. No payment was verified.'),
 timeout:t('시간이 초과됐어요. 잠시 후 다시 확인하세요.','The request timed out. Try again shortly.'),
 notFound:t('두 조회처 모두 거래를 찾지 못했어요. 네트워크와 해시를 확인하세요.','Neither node found this transaction. Check the network and hash.'),
 rateLimit:t('조회 요청이 제한됐어요. 잠시 후 다시 확인하세요.','A source is rate limiting requests. Try again later.'),
 disagree:t('두 조회 결과가 일치하지 않아 판정할 수 없어요.','The results conflict. No payment was verified.'),
 tooLarge:t('거래 데이터가 너무 커서 조회를 중단했어요.','The result was too large. The check stopped.'),
 chain:t('Base 메인넷을 확인하지 못했어요.','Could not confirm the Base network.'),
 unavailable:t('거래 정보를 두 곳에서 확인할 수 없어요. 잠시 후 다시 시도하세요.','Could not verify this transaction with both sources. Please retry later.')
};
const sampleLabel=t('예시 · 실제 거래 아님','Demo · Simulated');
const missing=t('응답에 없음','Not provided');
let response=null, sample=false, running=false, generation=0, receipt=null;
function resetError(){
 visible('error',false);write('error','');
 for(const k of ['raw','to','amount','ack'])$(k).removeAttribute('aria-invalid');
}
function fail(message,id){
 resetError();write('error',message);visible('error',true);
 if(id)$(id).setAttribute('aria-invalid','true');
 $('error').focus({preventScroll:true});
 $('error').scrollIntoView({block:'nearest'});
}
function clearResult(){
 receipt=null;visible('actions',false);visible('math',false);visible('flags',false);
 visible('detail',false);$('detail').open=false;$('blocks').replaceChildren();
 $('explorer').removeAttribute('href');
 for(const key of ['badge','total','reason','in','out','delta','price','flags'])write(key,'');
 $('total').parentElement.classList.remove('compact');
}
function busy(value){
 running=value;
 for(const key of ['to','amount','ack','lookup'])$(key).disabled=value;
 $('lookup').firstChild.nodeValue=value?t('거래를 확인하는 중…','Checking…'):lookupText;
 $('lookup').setAttribute('aria-busy',String(value));
}
function idle(){
 clearResult();
 visible('idle',true);visible('result',false);$('sheet').dataset.kind='idle';write('phase',phase);
}
function unverified(){
 clearResult();visible('idle',false);visible('result',true);
 $('sheet').dataset.kind='unverified';write('phase',t('아직 조회 전','Not checked'));
 write('total','—');write('badge',t('응답을 읽었어요','Response decoded'));
 write('reason',t('서버가 성공을 알렸어요. 입금 여부는 아직 확인되지 않았어요. 청구서의 주소와 금액으로 확인해 보세요.','The server reports success. The payment has not been checked yet. Verify it against the details on your invoice.'));
}
function showClaims(claim,demo){
 resetError();
 response=claim;sample=demo;
 $('raw').value='';
 for(const k of ['start','try'])visible(k,false);
 for(const k of ['claims','reset'])visible(k,true);
 visible('expect',!demo);visible('simulated',demo);
 write('claimState',demo?sampleLabel:t('서버 응답 · 성공으로 표시됨','Server response · Reports success'));
 write('payer',claim.payer||missing);write('hash',claim.hash);
 write('stated',claim.amount===null?missing:claim.amount+' '+t('최소 단위','atomic units'));
 $('ack').checked=false;
 if(demo)simulate(true);else unverified();
 $('claimState').focus({preventScroll:true});
 if(demo&&matchMedia('(max-width:875px)').matches)$('simulated').scrollIntoView({block:'start'});
 else $('entry').scrollIntoView({block:'nearest'});
}
function reset(focus=true){
 generation++;response=null;sample=false;busy(false);idle();resetError();
 for (const key of ['raw','to','amount'])$(key).value='';
 for (const key of ['hash','stated','payer','claimState'])write(key,'');
 $('ack').checked=false;
 for(const k of ['claims','reset','expect','simulated'])visible(k,false);
 for(const k of ['start','try'])visible(k,true);
 if(focus&&location.hash==='#example')history.replaceState(history.state,'',location.pathname+location.search);
 if(focus){$('raw').focus({preventScroll:true});$('entry').scrollIntoView({block:'nearest'})}
}
function blockField(name,value,long=false){
 const dt=document.createElement('dt'),dd=document.createElement('dd');
 dt.textContent=name;dd.textContent=value;
 if(long)dd.className='long';
 $('blocks').append(dt,dd);
}
function focusSheet(){
 $('badge').focus({preventScroll:true});
 if(matchMedia('(max-width:875px)').matches)$('sheet').scrollIntoView({block:'start'});
}
function render(report,check,demo){
 clearResult();visible('idle',false);visible('result',true);
 const message=messages[check.code];
 if(!message)throw new Error('Incomplete comparison');
 $('sheet').dataset.kind=check.code==='matched'?'matched':check.code==='pending'||check.code==='responseReview'?'review':'conflict';
 const money=check.net===null?'—':decimal(signed(check.net));
 write('total',money);
 $('total').parentElement.classList.toggle('compact',money.length>11);
 write('phase',demo?sampleLabel:report.finalized?t('거래 확정','Finalized block'):t('최종 확정 전','Not yet final'));
 const exampleMatch=t('예시에서는 청구액 0.25 USDC가 전액 들어오고 이 주소에서 나간 금액은 없어요.','In this example all 0.25 USDC arrived, with nothing sent out from this address.');
 const exampleDiff=t('0.25 USDC가 들어왔지만 같은 거래에서 0.05가 다시 나갔어요. 청구액보다 0.05 USDC 적어요.','The address received 0.25 USDC and sent 0.05 out in the same transaction. It is 0.05 short.');
 write('badge',message[0]);write('reason',demo?(check.code==='matched'?exampleMatch:exampleDiff):message[1]);
 if(check.net!==null){
  visible('math',true);
  write('in',decimal(signed(check.incoming)));write('out',decimal(signed(check.outgoing)));write('price',decimal(signed(check.expected)));
  const difference=signed(check.net)-signed(check.expected);
  write('delta',(difference>0n?'+':'')+decimal(difference));
 }
 const warnings=check.responseChecks.warnings;
 const labels=[];
 if(!demo&&!report.finalized&&check.code!=='pending')labels.push(t('최종 확정 전의 내역이에요.','The block is not yet final.'));
 if(!demo&&warnings.includes('reportedAmountDiffersFromNet'))labels.push(t('응답에 적힌 금액과 순입금액이 달라요.','The reported amount differs from net received.'));
 if(!demo&&warnings.includes('payerRequiresManualReview'))labels.push(t('발신 주소와 수신 주소 사이의 직접 이체만으로 응답을 설명할 수 없어요. 결제 경로를 확인하세요.','Direct transfers do not fully explain the payer claim. Check the payment route.'));
 if(labels.length){write('flags',labels.join(' '));visible('flags',true)}
 if(demo)return;
 blockField(t('거래 블록','Transaction block'),report.block);
 blockField(t('확정 범위','Finalized through'),report.finalizedThrough);
 for(const node of report.finalityHeads)blockField(new URL(node.source).hostname,node.block);
 blockField(t('조회 시각 · UTC','Checked · UTC'),report.checkedAt.slice(0,19).replace('T',' '));
 blockField(t('공식 USDC 계약 주소','Native USDC contract'),TOKEN,true);
 blockField(t('거래 블록 해시','Transaction block hash'),report.blockHash,true);
 visible('detail',true);visible('actions',true);
 receipt={report,check};
 $('explorer').href='https://basescan.org/tx/'+report.hash;
}
function signed(amount){
 const [whole,frac='']=amount.replace(/^-/,'').split('.');
 const exact=BigInt(whole)*1_000_000n+BigInt(frac.padEnd(6,'0'));
 return amount.startsWith('-')?-exact:exact;
}
function simulate(short){
 if(!sample||!response)return;
 for(const id of ['less','full'])$(id).setAttribute('aria-pressed',String((id==='less')===short));
 const {hash,payer,target,other}=example;
 const transfers=[{index:1,from:payer,to:target,raw:'250000'}];
 if(short)transfers.push({index:2,from:target,to:other,raw:'50000'});
 const report={hash,status:1,transfers,finalized:true};
 render(report,reconcile(response,report,target,'0.25'),true);
}
$('reset').onclick=()=>reset();
$('less').onclick=()=>simulate(true);$('full').onclick=()=>simulate(false);
$('try').onclick=()=>{
 const {hash,payer}=example;
 const sampleHeader=JSON.stringify({success:true,transaction:hash,payer,network:'eip155:8453',amount:'250000'});
 showClaims(parseResponse(sampleHeader),true);
};
$('decode').onclick=()=>{
 const value=$('raw').value.trim();
 if(!value){fail(t('공개 응답 한 건을 붙여 넣거나 예시로 체험해 보세요.','Paste one public payment response or try the example.'),'raw');return}
 try {
  const claim=parseResponse(value);
  if(claim.hash===example.hash||/^0x0+$/.test(claim.hash))throw new Error();
  showClaims(claim,false);
 }catch{
  $('raw').value='';
  fail(t('응답을 읽을 수 없어 입력을 지웠어요. 성공한 Base 메인넷의 공개 PAYMENT-RESPONSE만 넣으세요. 서명과 통신 기록은 받지 않아요.','Input cleared. Use only a successful public PAYMENT-RESPONSE from Base mainnet. No signatures, request headers or full logs.'),'raw');
 }
};
$('raw').addEventListener('input',resetError);
for(const key of ['to','amount','ack'])$(key).addEventListener('input',()=>{
 resetError();
 if(response&&!sample&&!running)unverified();
});
$('lookup').onclick=async()=>{
 if(running||sample||!response)return;
 resetError();
 let to,amount;
 try {to=recipient($('to').value);if(!to)throw new Error()}
 catch {fail(t('청구서에 적힌 정상적인 수신 주소를 입력하세요.','Enter a valid recipient address from the invoice.'),'to');return}
 try {amount=$('amount').value.trim();if(!micro(amount))throw new Error()}
 catch {fail(t('0보다 큰 금액을 소수점 여섯 자리 이내로 입력하세요.','Enter a positive amount with up to six decimal places.'),'amount');return}
 if(!$('ack').checked){fail(t('이 해시가 공개된 거래 값인지 먼저 확인하세요.','Check that the hash is public before sending it.'),'ack');return}
 const generationAtStart=++generation, claim=response;
 busy(true);unverified();
 write('phase',t('조회 중','Checking'));write('badge',t('두 곳의 기록 대조 중','Checking both sources'));
 write('reason',t('공식 USDC 이체와 거래 확정 상태를 확인하고 있어요.','Reading native USDC transfers and the finalized block at each node.'));
 try{
   const report=await verify(claim.hash);
   if(generation!==generationAtStart)return;
   if(recipient($('to').value)!==to||$('amount').value.trim()!==amount||!$('ack').checked){unverified();return}
   render(report,reconcile(claim,report,to,amount),false);
   focusSheet();
 }catch(e){
   if(generation===generationAtStart){
    unverified();write('phase',t('확인 보류','Unverified'));write('badge',t('확인 보류','No result'));
    write('reason',t('이번에는 입금 일치 여부를 판단할 수 없어요.','No payment could be confirmed on this attempt.'));
    fail(errors[e.code]||errors.unavailable);
   }
 }finally{if(generationAtStart===generation)busy(false)}
};
$('save').onclick=()=>{
 if(!receipt||running||sample)return;
 const data=new Blob([JSON.stringify(receipt,null,2)+'\n'],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download='baseslip-x402-'+receipt.report.hash.slice(0,14)+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
window.addEventListener('pagehide',()=>reset(false));
window.addEventListener('pageshow',e=>{if(e.persisted)reset(false)});
reset(false);
// A fixed example is the only supported fragment. Never read user data from a URL.
if(location.hash==='#example')$('try').click();
