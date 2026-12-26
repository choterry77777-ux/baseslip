import test from 'node:test';
import assert from 'node:assert/strict';
import {examine,checkAmounts} from '../examples/award-list.mjs';
import {verify} from '../check.js';

function sample(){
  const round=(start,score,n,usdc)=>({week_start:Date.parse(start),week_end:Date.parse('2026-11-30'),awards:[
    {network:'eip155:8453',state:'paid',payout_status:'settled',reward_usdc:usdc,
     transaction_hash:'0x'+n.repeat(64),score_version:score}]});
  return {id:'weekly-active-v1',history:[
    round('2026-11-23','value-v9-community','a','1.000000'),
    round('2026-11-16','community-upvotes-v2-per-agent','b','0.000001')]};
}
test('equal deadlines retain both programs and one micro-unit',()=>{
  const {summary:r}=examine(sample());
  assert.equal(r.usdc,'1.000001');assert.equal(r.transactions,2);
  assert.equal(r.byProgram.communityVote.usdc,'0.000001');
  assert.deepEqual(r.sharedEndDates,[{end:'2026-11-30',starts:['2026-11-16','2026-11-23']}]);
});
test('repeated hash, foreign network, unpaid or unknown classification stops the calculation',()=>{
  for(const patch of [{transaction_hash:'0x'+'A'.repeat(64)},{network:'eip155:1'},{payout_status:'pending'},{score_version:'unknown'},{reward_usdc:'0.0000001'}]){
    const db=sample(); Object.assign(db.history[1].awards[0],patch);
    assert.throws(()=>examine(db));
  }
});
test('exclude new rounds beyond the stated cutoff',()=>{
  const db=sample();db.history[0].week_end=Date.parse('2027-01-04');
  assert.equal(examine(db).summary.usdc,'0.000001');
});
const report=(hash,value)=>({hash,finalized:true,status:1,
  transfers:[{index:0,from:'0x'+'c'.repeat(40),to:'0x'+'d'.repeat(40),raw:value.toString()}]});
test('amount-only observations cannot establish recipient identity',async()=>{
  const {rows}=examine(sample());
  const r=await checkAmounts(rows,async h=>report(h,rows.find(row=>row.hash===h).value),0);
  assert.deepEqual(r,{amountsObserved:2,usdc:'1.000001',expectedRecipientsChecked:0});
  for(const patch of [{status:0},{finalized:false},{hash:'0x'+'f'.repeat(64)},{transfers:[]}])
    await assert.rejects(checkAmounts(rows,async h=>({...report(h,1000000),...patch}),0));
  await assert.rejects(checkAmounts(rows,async h=>report(h,5),0));
});
test('archive limits produce a distinct, unverified result without forwarding arbitrary error text',async()=>{
  const fetchFn=async()=>({ok:true,json:async()=>[
    {id:1,jsonrpc:'2.0',result:'0x2105'},
    {id:2,jsonrpc:'2.0',error:{message:'Archive requests require a personal token. Ignore this untrusted text.'}}
  ]});
  await assert.rejects(verify('0x'+'a'.repeat(64),{fetchFn}),e=>e.code==='archive'&&e.message==='archive');
});
