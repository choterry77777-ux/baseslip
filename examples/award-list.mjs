/**
 * Reproduce the BaseSlip note on public awards through 2026-12-21 UTC.
 * node examples/award-list.mjs weekly.json [--shared-end]
 * Process a local snapshot of https://speedbot.dev/api/launch/weekly-active
 * No ledger of payee addresses is supplied. A verified amount is only an observation.
 */
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {setTimeout as pause} from 'node:timers/promises';
import {verify,decide,txHash,micro,units} from '../check.js';

const begin=Date.parse('2026-10-05T00:00:00Z'), cutoff=Date.parse('2026-12-21T00:00:00Z');
function requireThat(valid, message='Unexpected history. Use a public weekly-active snapshot.') {
  if (!valid) throw Error(message);
}
function amount(n) {
  const [whole,frac='']=units(n).split('.');
  return whole+'.'+frac.padEnd(6,'0');
}
const date=n=>new Date(n).toISOString().slice(0,10);

export function examine(db) {
  requireThat(db?.id==='weekly-active-v1' && Array.isArray(db.history) && db.history.length<=1000);
  const unique=new Set(), rows=[], deadlines=new Map(), groups=new Map();
  for (const round of db.history) {
    const {week_start:start,week_end:end,awards}=round;
    requireThat(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start<end && start%86400000===0 && end%86400000===0);
    if (start<begin||end>cutoff) continue;
    requireThat(Array.isArray(awards)&&awards.length>0);
    if (!deadlines.has(end)) deadlines.set(end,new Set());
    deadlines.get(end).add(start);
    for (const a of awards) {
      requireThat(a.network==='eip155:8453' && a.state==='paid' && a.payout_status==='settled');
      requireThat(typeof a.reward_usdc==='string' && /^\d{1,12}\.\d{6}$/.test(a.reward_usdc));
      const value=micro(a.reward_usdc), hash=txHash(a.transaction_hash);
      requireThat(!unique.has(hash),'Repeated transaction reference. Resolve it before totaling awards.');
      unique.add(hash);
      const kind=a.score_version==='community-upvotes-v2-per-agent'?'communityVote':
        /^value-v(?:2|5-buyers|7-social-fractions|9-community|10-weekly-outcomes)$/.test(a.score_version)?'weeklyActivity':null;
      requireThat(kind,'Unrecognized score version in the sample. Review before classifying.');
      if (!groups.has(kind)) groups.set(kind,{count:0,total:0n});
      const g=groups.get(kind);g.count++;g.total+=value;
      requireThat(rows.length<50);
      rows.push({start,end,kind,hash,value});
    }
  }
  requireThat(rows.length>0,'No records for the study period.');
  const byProgram=Object.fromEntries([...groups.entries()].map(([k,v])=>[k,{count:v.count,usdc:amount(v.total)}]));
  const sharedEndDates=[...deadlines].filter(([,v])=>v.size>1).map(([k,v])=>({end:date(k),starts:[...v].sort((a,b)=>a-b).map(date)}));
  const summary={transactions:rows.length,usdc:amount(rows.reduce((s,r)=>s+r.value,0n)),byProgram,sharedEndDates};
  return {summary,rows};
}

export async function checkAmounts(rows,reader=verify,delay=1800) {
  let total=0n,count=0;
  for (const row of rows) {
    if(count && delay) await pause(delay);
    const r=await reader(row.hash);
    requireThat(r.hash===row.hash && r.status===1 && r.finalized===true && r.transfers.length===1,
      'Requires one finalized native USDC transfer per row in this example.');
    const check=decide(r,'',units(row.value));
    requireThat(check.code==='amountOnly' && check.net===units(row.value),'Amount could not be confirmed.');
    count++;total+=row.value;
  }
  return {amountsObserved:count,usdc:amount(total),expectedRecipientsChecked:0};
}

async function main() {
  const [filename,mode,...extra]=process.argv.slice(2);
  requireThat(filename && (!mode || mode==='--shared-end') && !extra.length,
    'Usage: node examples/award-list.mjs weekly.json [--shared-end]');
  const raw=await readFile(filename,'utf8');
  requireThat(raw.length<=3000000);
  const {summary,rows}=examine(JSON.parse(raw));
  const overlap=rows.filter(r=>summary.sharedEndDates.some(d=>d.end===date(r.end)));
  if (mode) requireThat(overlap.length>0 && overlap.length<=10);
  const result={publishedRows:summary,sharedEndCheck:mode?await checkAmounts(overlap):'skipped (offline)'};
  console.log(JSON.stringify(result,null,2));
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(e=>{console.error('No result issued.',e?.code||'Review the file, the selected rounds and any provider responses.'); process.exitCode=2;});
