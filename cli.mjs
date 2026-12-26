#!/usr/bin/env node
import {readFile} from 'node:fs/promises';
import {parseResponse,reconcile} from './settlement.js';
import {verify,decide,txHash,recipient,micro,csv} from './check.js';
const help=`BaseSlip · native USDC on Base, chain 8453
  node cli.mjs <public-tx-hash-or-BaseScan-tx-URL> [--to 0x…] [--amount 19.95] [--csv]
  node cli.mjs --file payments.tsv [--csv]
  node cli.mjs --response receipt.txt --to 0x… --amount 19.95 [--csv]
--response takes only a public x402 v2 PAYMENT-RESPONSE or its JSON body.
Use - for stdin. Never supply private headers, a signature, or a request log.
TSV file: one public transaction per line, with optional recipient and amount
separated by tabs. No header. Up to 20 unique transactions. A duplicate aborts
the run before lookup. Use both expected fields to get a "matched" result.
Only public transaction hashes go to mainnet.base.org and base-rpc.publicnode.com.
Never provide a private key. Do not reuse a payment for two invoices.
Exit 0 = all matched and finalized, 1 = mismatch or missing expectations,
2 = input or network error. Raw output is a snapshot. Recheck on-chain.`;
async function main() {
 const args=process.argv.slice(2);
 if (!args.length || args.includes('--help')) { console.log(help);return; }
 const opt={}, positional=[];
 while(args.length) {
   const s=args.shift();
   if (s==='--csv') opt.csv=true;
   else if (['--file','--to','--amount','--response'].includes(s)) {
     if(!args[0] || args[0].startsWith('--') || Object.hasOwn(opt,s.slice(2))) throw Error();
     opt[s.slice(2)]=args.shift();
   } else if(s.startsWith('-')) throw Error(); else positional.push(s);
 }
 let response=null;
 if(opt.response){
   if(opt.file||positional.length||!recipient(opt.to)||!micro(opt.amount)) throw Error();
   let text='';
   if(opt.response==='-'){
     process.stdin.setEncoding('utf8');
     for await(const part of process.stdin){text+=part;if(text.length>16384)throw Error()}
   } else text=await readFile(opt.response,'utf8');
   response=parseResponse(text);positional.push(response.hash);
 }
 if(opt.file?(positional.length||opt.to||opt.amount):positional.length!==1) throw Error();
 const input=opt.file?(await readFile(opt.file,'utf8')).replace(/^\uFEFF/,'').split(/\r?\n/).filter(s=>s.trim()).map(s=>s.split('\t')):[[positional[0],opt.to,opt.amount]];
 if(input.length>20 || !input.length) throw Error();
 const seen=new Set();
 const jobs=input.map(([tx,to,amount,...more],i)=>{
   if(more.length) throw Error();
   const hash=txHash(tx);recipient(to);micro(amount);
   if(seen.has(hash)) throw Object.assign(Error(),{code:'duplicate'});
   seen.add(hash);return {hash,to,amount,line:i+1};
 });
 const out=[];
 for(const j of jobs) {
   if(out.length) await new Promise(ok=>setTimeout(ok,1200));
   let report;
   try { report=await verify(j.hash); }
   catch(e) { console.error('Row '+j.line+': '+(e.code||'unavailable')+'. No report issued.'); process.exitCode=2;return; }
   const check=response?reconcile(response,report,j.to,j.amount):decide(report,j.to,j.amount);
   out.push({report,check});
 }
 process.stdout.write(opt.csv?csv(out):JSON.stringify(out,null,2)+'\n');
 if(!out.every(x=>x.check.code==='matched')) process.exitCode=1;
}
main().catch(e=>{console.error(e.code==='duplicate'?'Duplicate transaction. Nothing submitted.':e.code==='badResponse'?'Invalid x402 v2 response. Require success, Base mainnet and a transaction hash.':'Invalid input. Use --help.');process.exitCode=2;});
