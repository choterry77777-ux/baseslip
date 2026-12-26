import {verify, decide, csv, txHash, recipient, micro, units, TOKEN} from './check.js';
const $=id=>document.getElementById(id);
const ko=document.documentElement.lang==='ko', t=(k,e)=>ko?k:e;
const labels={
 matched:['good',t('입금 일치','Matched'),t('예상한 수신 주소와 순입금액이 모두 일치해요. 두 조회처에서 블록이 최종 확정됐어요.','Recipient and net amount match. Both nodes report a finalized block.')],
 observed:['info',t('이체 내역','Transfer found'),t('최종 확정된 거래예요. 받을 주소와 금액을 입력하면 일치 여부도 확인할 수 있어요.','Finalized transfer. Enter your expected address and amount to check for a match.')],
 amountOnly:['wait',t('주소 미확인','Address unchecked'),t('금액은 같지만 예상 주소가 없어요. 받을 주소를 추가해 다시 확인하세요.','The amount matches. Enter the intended recipient to verify the address.')],
 toOnly:['wait',t('금액 미확인','Amount unchecked'),t('받을 주소는 일치해요. 예상 금액을 추가해 다시 확인하세요.','The address matches. Add the expected amount to check what arrived.')],
 wrongAmount:['bad',t('금액 불일치','Amount differs'),t('실제 순입금액과 예상 금액이 달라요. 이 거래에서 같은 주소로부터 나간 금액도 차감했어요.','Net USDC differs from the expected amount. Outgoing transfers from that address are deducted.')],
 wrongTo:['bad',t('주소 불일치','Wrong recipient'),t('입력한 주소로 들어간 USDC가 없어요. 아래 상세 내역에서 실제 주소를 확인하세요.','No USDC reached the address you entered. See the actual transfers below.')],
 multiple:['wait',t('주소 선택 필요','Multiple addresses'),t('받은 주소가 여러 개예요. 상세 내역을 보고 예상 주소를 직접 입력해 다시 확인하세요.','Several addresses received USDC. Review the transfers and check the intended address.')],
 pending:['wait',t('확정 대기','Awaiting finality'),t('이체 기록이 있지만 아직 양쪽에서 최종 확정되지 않았어요. 잠시 후 다시 확인하세요.','The transfer was seen but is not finalized by both sources. Check again later.')],
 reverted:['bad',t('실패한 거래','Reverted'),t('거래가 실패했어요. 이 거래로 USDC가 지급되지 않았어요.','The transaction reverted. No USDC payment was made.')],
 notUsdc:['bad',t('USDC 내역 없음','No native USDC'),t('성공한 거래지만 Base의 공식 USDC 이체 내역이 없어요. 토큰 승인만으로는 입금되지 않아요.','The transaction succeeded but has no native USDC transfer. An approval is not a payment.')],
 noCredit:['bad',t('순입금 없음','No net credit'),t('순입금액이 양수가 아니에요. 자기 전송이나 전액 재전송은 입금으로 인정하지 않아요.','No positive net payment. Sending to yourself or forwarding the entire amount does not count.')]
};
const errors={
 badTx:t('BaseScan 거래 링크 또는 0x로 시작하는 66자 공개 거래 해시를 입력하세요.','Enter a BaseScan transaction link or a public 66-character transaction hash starting with 0x.'),
 badAddress:t('0x로 시작하는 42자 수신 주소를 확인하세요. USDC 계약 주소는 받을 주소가 아니에요.','Check the 42-character recipient address. Do not enter the USDC contract or the zero address.'),
 badAmount:t('쉼표 없이 0보다 큰 숫자를 입력하세요. 소수점 아래 여섯 자리까지 가능해요.','Enter a positive amount without commas, up to six decimal places.'),
 archive:t('조회처 한 곳에서 과거 거래 기록을 제공하지 않아요. 이 거래는 확인을 보류했어요. BaseScan에서 거래 상태와 USDC 입출금 내역을 따로 확인하세요.','A source cannot serve this older receipt. Payment remains unverified. Check the status and native USDC transfers on BaseScan independently.'),
 unavailable:t('두 조회처의 응답을 모두 받을 수 없어요. 거래가 확인되지 않았어요. 잠시 후 다시 시도하세요.','Could not reach both sources. No payment was verified. Try again shortly.'),
 timeout:t('응답이 지연되고 있어요. 입금 여부는 아직 확인할 수 없어요.','The lookup timed out. The payment is unverified.'),
 notFound:t('두 곳에서 이 거래를 찾지 못했어요. 네트워크와 거래 해시를 확인하거나 처리 후 다시 조회하세요.','Neither node found a receipt. Check the network and hash or wait for the transaction to land.'),
 disagree:t('두 조회처의 결과가 달라요. 일치 여부를 판정하지 않았어요.','The sources disagree. We cannot confirm this transfer.'),
 rateLimit:t('공개 노드가 요청을 제한했어요. 잠시 후 다시 확인하세요.','A public node is rate limiting requests. Try again later.'),
 invalidReply:t('거래 기록에 확인할 수 없는 값이 있어요. 판정을 중단했어요.','The response contains inconsistent transfer data. No report issued.'),
 chain:t('Base 메인넷 응답을 확인하지 못했어요.','Could not verify that both nodes serve Base mainnet.'),
 tooLarge:t('거래 내역이 너무 커서 여기서는 처리할 수 없어요.','This receipt is too large for the checker.')
};
const short=s=>s?s.slice(0,7)+'…'+s.slice(-5):'—';
const pretty=v=>units(BigInt(v),true);
const utc=s=>s.slice(0,19).replace('T',' ')+' UTC';
const sampleData={hash:'0x'+'e915'+'0'.repeat(56)+'3bc9',from:'0x'+'74b2'+'0'.repeat(32)+'91cd',to:'0x'+'95a1'+'0'.repeat(32)+'a31e'};
const strings=['status','net','stageLabel','summary','fine','time','rFrom','rTo','rTx','rBlock','total','amtLabel','stageTip'].filter(x=>$(x));
const original=Object.fromEntries(strings.map(k=>[k,$(k).textContent]));
const normalButton=$('submit').querySelector('span').textContent;
const inputs=['tx','payee','sum'];
let current=null,demo=false,busy=false,toastTimer,tipTimer;
function text(id,val){$(id).textContent=val}
function put(tag,parent,content,cl) {
 const el=document.createElement(tag);if(cl)el.className=cl;el.textContent=content;parent.append(el);return el;
}
function toast(message){
 text('toast',message);$('toast').hidden=false;clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>$('toast').hidden=true,3200);
}
async function copy(value){
 try{await navigator.clipboard.writeText(value);return true}catch{return false}
}
function clearError(){
 $('error').hidden=true;text('error','');
 for(const id of inputs)$(id).removeAttribute('aria-invalid');
}
function clearReport(){
 current=null;document.body.dataset.report='false';
 $('stage').dataset.state='sample';
 for(const [key,val] of Object.entries(original)) text(key,val);
 for(const k of ['actions','inspect','expanded','after'])$(k).hidden=true;
 $('stageTip').hidden=false;$('ticker').hidden=false;$('total').classList.remove('long');
 $('explorer').removeAttribute('href');
 $('metadata').replaceChildren();$('event-list').replaceChildren();
}
function normalizeUrl(){
 if(location.hash.startsWith('#tx='))history.replaceState(null,'',location.pathname);
 text('warning',warning);
}
function reset(){
 if(busy)return;
 demo=false;clearReport();clearError();normalizeUrl();
 for(const k of inputs) $(k).value='';
 $('clear').hidden=true;$('tx').focus();
}
function goReceipt(){
 if(matchMedia('(max-width:850px)').matches)$('stage').scrollIntoView({block:'start'});
}
function showDemo(){
 if(busy)return;
 reset();demo=true;
 $('tx').value=sampleData.hash;$('payee').value=sampleData.to;$('sum').value='125.00';
 $('clear').hidden=false;
 runDemo();goReceipt();
}
function runDemo(){
 clearReport();clearError();
 const r={status:1,finalized:true,transfers:[{from:sampleData.from,to:sampleData.to,index:1,raw:'125000000'}]};
 const out=decide(r,$('payee').value,$('sum').value);
 const label=labels[out.code][1];
 text('status',t('예시','Example'));text('stageLabel',t('예시 · 네트워크 조회 없음','DEMO · OFFLINE'));
 text('summary',t('예시 결과 · ','Example · ')+label+'. '+t('주소 또는 금액을 바꾸고 다시 확인해 보세요.','Try changing an address or amount.'));
 text('stageTip',t('실제 거래를 확인하려면 입력란을 지우세요.','Clear the form to check a real payment.'));
 text('total',out.net===null?'—':units(BigInt(out.net==='0'?'0':micro(out.net)),true));
 if(out.code==='wrongTo') text('rTo','—');
}
function problem(e){
 const id=({badTx:'tx',badAddress:'payee',badAmount:'sum'})[e.code];
 text('error',errors[e.code]||errors.unavailable);$('error').hidden=false;
 if(id){$(id).setAttribute('aria-invalid','true');$(id).focus()}
}
function toggleBusy(on){
 busy=on;
 for(const k of [...inputs,'clear','sample','submit'])$(k).disabled=on;
 $('lookup').setAttribute('aria-busy',String(on));
 $('submit').querySelector('span').textContent=on?t('두 곳에서 조회 중…','Checking both nodes…'):normalButton;
}
function metadata(label,value) {
 const row=put('div',$('metadata'),'');put('dt',row,label);put('dd',row,value);
}
function display(report,check) {
 current={report,check};document.body.dataset.report='true';
 const [state,title,explanation]=labels[check.code];
 $('stage').dataset.state=state;
 text('stageLabel',t('USDC 이체 보고서','Transfer report'));text('status',title);
 const num=check.net===null?'—':units(check.net==='0'?0n:(check.net.startsWith('-')?-micro(check.net.slice(1)):micro(check.net)),true);
 text('total',num);$('total').classList.toggle('long',num.length>10);
 $('ticker').hidden=check.net===null;
 text('time',utc(report.timestamp));
 text('rFrom',check.senders.length>1?String(check.senders.length)+t('개 주소',' addresses'):short(check.senders[0]));
 text('rTo',short(check.target));text('rTx',short(report.hash));text('rBlock',report.block.toLocaleString('en-US'));
 if(check.target && !check.recipients.includes(check.target)) text('rTo','—');
 text('summary',explanation);
 text('fine',t('기록용 · 원본 거래를 다시 확인하세요','SNAPSHOT · RECHECK ON-CHAIN'));
 $('stageTip').hidden=true;
 $('actions').hidden=false;$('inspect').hidden=false;$('after').hidden=false;
 $('explorer').href='https://basescan.org/tx/'+report.hash;
 $('metadata').replaceChildren();$('event-list').replaceChildren();
 metadata(t('확인 기준','Result'),title);
 metadata(t('체인','Network'),'Base · 8453');
 metadata(t('거래 해시','Transaction'),report.hash);
 metadata(t('블록 해시','Block hash'),report.blockHash);
 metadata(t('블록 번호','Block'),String(report.block));
 metadata(t('최종 확정','Finality'),report.finalized?t('양쪽 모두 확정','Finalized on both nodes'):t('최종 확정 대기','Not finalized by both'));
 metadata(t('USDC 계약','USDC contract'),TOKEN);
 metadata(t('예상 수신 주소','Expected recipient'),check.requestedRecipient||'—');
 metadata(t('예상 금액','Expected USDC'),check.expected||'—');
 if(check.target) {
   metadata(t('비교한 주소','Address compared'),check.target);
   metadata(t('들어온 USDC','Incoming USDC'),check.incoming);
   metadata(t('나간 USDC','Outgoing USDC'),check.outgoing);
 }
 metadata(t('조회처','Sources'),report.sources.map(x=>new URL(x).hostname).join(' · '));
 metadata(t('조회 시각','Checked'),utc(report.checkedAt));
 if(!report.transfers.length)put('p',$('event-list'),t('USDC 이체 내역이 없어요.','No native USDC transfers.'),'explain');
 for(const x of report.transfers){
   const row=put('div',$('event-list'),'','event');
   for(const [head,body] of [['#'+x.index+' · USDC',pretty(x.raw)],[t('보낸 주소','From'),x.from],[t('받은 주소','To'),x.to]]){
    const col=put('div',row,'');put('small',col,head);col.append(document.createTextNode(body));
   }
 }
 $('expanded').hidden=check.code==='matched' || check.code==='observed' || check.code==='toOnly';
 goReceipt();
}
$('lookup').addEventListener('submit',async e=>{
 e.preventDefault();if(busy)return;
 clearError();clearReport();
 let h;
 try {
  h=txHash($('tx').value);recipient($('payee').value);micro($('sum').value);
  if(h===sampleData.hash){demo=true;runDemo();goReceipt();return}
 }catch(e){problem(e);return}
 toggleBusy(true);
 try{
  const r=await verify(h);display(r,decide(r,$('payee').value,$('sum').value));
 }catch(err){clearReport();problem(err)}finally{toggleBusy(false)}
});
for (const k of inputs)$(k).addEventListener('input',()=>{
 if(k==='tx'){
  normalizeUrl();
  if(demo){$('payee').value='';$('sum').value='';demo=false;}
 }
 clearError();clearReport();$('clear').hidden=inputs.every(id=>!$(id).value);
});
$('clear').onclick=reset;
$('sample').onclick=showDemo;
$('detail').onclick=()=>{$('expanded').hidden=false;$('expanded').scrollIntoView({block:'start'})};
$('hideDetail').onclick=()=>{$('expanded').hidden=true;$('detail').focus()};
$('print').onclick=()=>{if(current)window.print()};
function download(kind){
 if(!current)return;
 const body=kind==='csv'?csv([current]):JSON.stringify(current,null,2)+'\n';
 const link=document.createElement('a'), blob=new Blob([body],{type:kind==='csv'?'text/csv;charset=utf-8':'application/json'});
 link.href=URL.createObjectURL(blob);link.download='baseslip-'+current.report.hash.slice(0,14)+'.'+kind;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}
$('json').onclick=()=>download('json');$('csv').onclick=()=>download('csv');
$('share').onclick=async()=>{
 if(!current)return;
 const url=location.origin+location.pathname+'#tx='+current.report.hash;
 if(await copy(url))toast(t('거래 해시만 포함된 링크를 복사했어요.','Link copied with just the public hash.'));
 else {location.hash='tx='+current.report.hash;toast(t('브라우저 주소 표시줄에서 복사하세요.','Copy the link from the browser address bar.'));}
};
function showSupport() {
 if(!$('tip').open)$('tip').showModal();
 $('tip').scrollTop=0;
}
for(const btn of document.querySelectorAll('[data-tip]'))btn.onclick=showSupport;
$('tip').addEventListener('close',()=>{
 if(location.hash==='#support') {
  history.replaceState(history.state,'',location.pathname+location.search);
  document.querySelector('[data-tip]').focus({preventScroll:true});
 }
});
$('closeTip').onclick=()=>$('tip').close();
$('tip').onclick=e=>{if(e.target!==$('tip'))return;const r=$('tip').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('tip').close()};
const copyDefault=$('copyTip').innerHTML;
$('copyTip').onclick=async()=>{
 const ok=await copy($('publicAddr').textContent.trim());
 text('copyTip',ok?t('주소를 복사했어요','Address copied'):t('주소를 직접 선택해 복사하세요','Select and copy the address above'));
 clearTimeout(tipTimer);tipTimer=setTimeout(()=>{$('copyTip').innerHTML=copyDefault},2600);
};
function fromHash(){
 if(location.hash==='#support'){showSupport();return}
 if($('tip').open)$('tip').close();
 if(location.hash==='#data'){$('data').open=true;return}
 if(busy || !location.hash.startsWith('#tx='))return;
 const h=location.hash.slice(4);
 if(!/^0x[0-9a-f]{64}$/i.test(h))return;
 if(current?.report.hash===h)return;
 clearReport();clearError();demo=false;$('tx').value=h;$('payee').value='';$('sum').value='';$('clear').hidden=false;
 text('warning',t('공유받은 공개 거래 해시예요. 조회 전에 링크와 내용을 확인하세요.','Shared transaction hash. Check the link before looking it up.'));
}
const warning=$('warning').textContent;
$('tx').addEventListener('input',()=>text('warning',warning));$('clear').addEventListener('click',()=>text('warning',warning));
document.querySelector('a[href="#data"]').addEventListener('click',()=>{$('data').open=true});
window.addEventListener('hashchange',fromHash);fromHash();
