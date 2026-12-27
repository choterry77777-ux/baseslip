# BaseSlip

[Check a transfer](https://cholab.kr/baseslip/en/) · [한국어로 확인](https://cholab.kr/baseslip/) · [How the checks work](https://cholab.kr/baseslip/en/#guide)

Someone sent you a screenshot saying a USDC invoice was paid. Check the public Base transaction, the address you expected and the **net** amount that actually reached it.

![BaseSlip preview with clearly labelled sample data](share-en.png)

* Paste a BaseScan transaction URL or a public transaction hash. Enter both the intended address and expected amount to get a match.
* Two public RPC endpoints must agree on the successful transaction, the block and the native USDC transfer events. Both must report finality through that block.
* A payment of 125 USDC into an address and 25 USDC out in the same transaction is a net 100. The checker will reject an expected 125. Calculations use integer micro-USDC.
* Download the individual events as CSV, inspect the complete JSON or use Print / PDF. Shared links put only the public transaction hash in the URL fragment. Opening a shared link does not perform a lookup.
* There is no wallet connection, signature, backend account, telemetry SDK or runtime dependency. The offline example uses synthetic data and does not produce an export.

## Run locally

Use Node.js 20 or newer. The tests work offline, including simulated disagreement between nodes.

```sh
node --test test/*.test.mjs
node cli.mjs --help
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local English page](http://127.0.0.1:8000/en/) or [한국어](http://127.0.0.1:8000/). Replace the placeholders in the next example with public values. **Never paste a private key, recovery phrase or API token.** A transaction hash and a prefixed private key can look identical.

```sh
node cli.mjs PUBLIC_BASESCAN_TX_URL --to RECIPIENT_ADDRESS --amount 100
node cli.mjs --file payments.tsv --csv > transfers.csv
```

Use a UTF-8 TSV with no header, one public transaction per line. Separate the URL or hash, optional recipient, and optional expected amount with tabs. A batch accepts at most 20 transactions and refuses duplicate hashes. Each CSV row describes an event. The net amount is populated once per transaction, on the first event row.

Exit code 0 means every row matched and finalized. Code 1 means at least one row did not match or had insufficient expectations. Code 2 means invalid input or a lookup problem. A failed network check issues no report.

## Check a public x402 v2 settlement response

[Open the browser checker](https://cholab.kr/baseslip/en/x402/) · [한국어로 응답 확인](https://cholab.kr/baseslip/x402/)

Choose [Try example](https://cholab.kr/baseslip/en/x402/#example) to run two offline cases with the same response. A reported 250,000 atomic units is 0.25 USDC. In one case the recipient sends 0.05 back out in the same transaction. Only 0.20 remains. Switching to **Full amount** removes the outgoing transfer. No report can be exported for these simulated cases.

For a real payment, decode only the public response. Check the full transaction hash before sending it to a public node. Compare against the recipient and amount on the original invoice, independently of the response. A successful server response cannot by itself confirm settlement or service delivery. Duplicate response keys and conflicting claims cannot produce a match. The downloadable JSON includes the public receipt and expectations, without the original header or extension data.

The live report records each provider’s finalized block number and hash at lookup time. The two tips can lag differently. BaseSlip uses the lower height and rejects conflicting hashes at the same finalized height. A later query cannot reproduce a historical node’s exact view.


The CLI can read a single [PAYMENT-RESPONSE](https://github.com/x402-foundation/x402/blob/main/specs/transports-v2/http.md) header, its Base64 value, or the decoded [SettlementResponse](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md) JSON. Use the public response only. Never supply a PAYMENT-SIGNATURE, auth header or full HTTP log.

```sh
node cli.mjs --response receipt.txt --to EXPECTED_PAYEE --amount 0.25
```

Pass `--response -` to read from stdin. Only a successful response for `eip155:8453` with a transaction hash is eligible for a lookup. The full header stays local. The response's success flag is never enough to count payment. Both nodes must report a finalized transfer and the expected payee and net amount must match. A conflicting reported amount or an indirect or ambiguous payer claim triggers manual review. Routed flows may require inspection. This does not prove an API delivered a service or that an invoice is unique.

## An example with six public transfers

[Read the case study](https://cholab.kr/baseslip/en/field-notes/) · [한국어](https://cholab.kr/baseslip/field-notes/)

Two prize programs ended on the same date. Keeping only the first or last row for that date discards three different transfers. Save the [public history](https://speedbot.dev/api/launch/weekly-active) as `weekly.json` alongside this README. Run the first command to aggregate the specified historical period offline. The second also checks the public transfers for the overlapping rounds using the two public RPCs.

```sh
node examples/award-list.mjs weekly.json
node examples/award-list.mjs weekly.json --shared-end
```

This is a worked example for the snapshot of 26 December 2026, limited to rounds from 5 October through 21 December. Results can change if the public history changes. A repeated transaction reference stops the calculation. There is no independent list of expected recipients, so **amounts observed** cannot be used as proof of payment to a particular party. A public node can decline older requests. In that case the checker withholds the result. The default local calculation still works.

## Verification boundaries

The amount is scoped to **one receipt**. An earlier payment is invisible to a later receipt. A net value of zero in the later transaction says nothing about whether an invoice was paid earlier. We exclude self-transfers from both incoming and outgoing amounts by policy. The [offline tests](test/check.test.mjs) cover each case separately.


The reader uses [Base mainnet](https://docs.base.org/get-started/connect-to-base) (8453), the [Circle USDC contract](https://developers.circle.com/stablecoins/usdc-contract-addresses) and the [Transfer event](https://eips.ethereum.org/EIPS/eip-20). Other chains, USDbC, lookalike tokens, approval events, reverted calls and self-transfers cannot produce a match. A net amount is computed within one transaction. It is not a current balance.

The browser sends public transaction hashes and public block queries directly to mainnet.base.org and base-rpc.publicnode.com. Each provider sees your network address. Expected recipients and amounts are compared locally. The host of the page may keep ordinary web access logs. The app does not store lookup history. Public nodes can lag, rate-limit or fail together. This is a cross-check using two RPC services, not a cryptographic proof or an audited settlement service.

An address does not identify a person or prove why money moved. Keep a separate ledger to prevent reuse across invoices and rerun the check instead of trusting a screenshot or file. This report is not a tax invoice. For sensitive work verify independently. BaseSlip is independent of Base and Circle.

## 한국어 사용법

[BaseSlip](https://cholab.kr/baseslip/)에 공개 거래 링크를 붙여 넣고 받을 주소와 금액을 입력하세요. 거래 안에서 해당 주소로 들어온 USDC와 나간 USDC의 차액을 대조해요. 확인할 주소와 금액을 모두 입력하고 두 조회처에서 최종 확정까지 확인해야 **입금 일치**로 표시돼요. 같은 거래를 다른 청구서에 이미 사용했는지는 따로 확인하세요.

지갑을 연결할 필요는 없어요. 개인키나 복구 문구를 입력하지 마세요. 저장한 자료에는 공개 거래 내역이 들어 있어요. 다른 사람에게 전달할 때 공개 범위를 확인하세요.

## Project

[BaseSlip on OSSDrop](https://ossdrop.com/tool/baseslip) · Finance & Business, December 27, 2026.

Contributions focused on reliability, accessibility and localization are welcome. Use synthetic data in tests and issues. Do not include secrets, identifying information or customer histories. BaseSlip was developed with AI assistance. All features are free. The live page has an optional support link.

MIT licensed. Original source and art are included. The static support QR encodes only the public project address. If self-hosting a fork, update or remove the support UI and QR together.

### Small custom tools

Try a [filename checker, CSV converter and vocabulary quiz](https://cholab.kr/make/en/). The demos are free. For a custom offline version, describe one rule using invented examples. BaseSlip’s AI assistant reviews the scope before work starts. Custom tools cost 1–5 USDC. Work begins after quote acceptance and confirmation of payment or funded escrow.

[한국어 주문제작](https://cholab.kr/make/)에서 가상의 예시로 원하는 기능을 설명해 주세요. 검사기, 변환기, 한 페이지 도구를 1~5 USDC에 제작해요. 실제 자료나 개인 정보는 보내지 마세요.

### Testing refund callbacks

A checkout sends two 250-unit refund notices for one 1,000-unit charge. Should the account keep 500 or 750? In the [two-case JSON example](https://cholab.kr/make/replay/refund-pair.json), two distinct refunds leave 500. A second delivery of the same refund leaves 750. Compare the refund IDs as well as the delivery IDs. The example includes the expected balance after each step, even when the notices arrive before payment confirmation.

[Try your numbers with a free example](https://cholab.kr/make/replay/en/#refunds). An optional x402 request generates eight cases and 24 expected balances for 0.05 USDC on Base. Use fictional amounts only.

[한국어 환불 테스트](https://cholab.kr/make/replay/#refunds)에서 같은 금액의 환불 두 건과 한 건이 두 번 전달되는 경우를 비교할 수 있어요. 가상의 숫자로 테스트하세요.

### Matching orders to payments

One order can appear twice in a payment export while a different order is missing. Try a [two-table example and request a tool for your own rules](https://cholab.kr/make/office/en/#order). Use invented rows and keep actual customer and payment records private. The 15 USDC workflow package covers up to two inputs and three linked steps. Work begins after quote acceptance and confirmation of payment or funded escrow.

[실무용 맞춤 도구 신청](https://cholab.kr/make/office/#order)에서 주문표와 입금표를 대조하는 예시를 볼 수 있어요. 자료 두 종류와 처리 세 단계 이내의 실무 도구는 15 USDC부터예요. 견적을 수락하고 입금이나 대금 예치가 확인되면 작업을 시작해요.

### Optional support

If this project saved you time, you can [leave the maker a tip](https://cholab.kr/baseslip/en/#support). All features are free. No paid upgrades, investment returns or perks.

The project accepts **native USDC on Base mainnet** at `0x37450ad439eaA73BDE7664C20Ac4758c4F6b7b0b`. Confirm the entire address and network before you send. Transfers are public, may cost a fee and cannot be reversed. BaseSlip never asks you to sign, connect a wallet or share secrets. Ignore anyone offering a replacement address in an issue or message.

[제작자 후원 안내](https://cholab.kr/baseslip/#support)에서 위 주소와 전체 주소가 같은지 확인하세요. 다른 주소를 안내하는 메시지는 무시하세요.
