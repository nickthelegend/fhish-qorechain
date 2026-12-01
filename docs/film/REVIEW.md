# Submission film review

**Self-score · 8.5/10.** The film follows one fresh signed-out payment on Diana from the click to the opened balance, then checks the same payment in public: QoreChain's explorer, the `pqcVerify` precompile, the committee's sealed replies, the settlement contract, the watchtower and the fraud ruling. It ends on the documented comparison and the testnet limits. Narrated by a local Chatterbox voice with burned-in captions and an original music bed.

[Watch the film](fhish.mp4) · 2:58.6 · 1920 × 1080 · 30 fps · H.264 + AAC

## What the viewer sees

| Time | Environment | Evidence on screen |
| --- | --- | --- |
| 0:00–0:16 | Live landing on Vercel | The hero and the live Diana counters. The voice states the problem and the hook within 15 seconds. |
| 0:16–0:27 | Live app, Pay tab | **Start demo session** while signed out. Diana account `0xBd52…d620`. A 5× chip covers the session wait. |
| 0:27–0:58 | Live app, Diana | 0.0025 test QOR typed and sent. The browser reports 18,810 encrypted bytes, Diana mines the transfer in block 11,112,790 and the coprocessor posts batch 90. The coprocessor wait (4×) and the challenge window (16×) are sped up with chips. |
| 0:58–1:15 | Live app, Diana | Private read request #63. Nodes 0, 1 and 2 reply (2× chip). The tab opens **0.0075 QOR**, about 128 seconds after the click. A hard cut on the same page skips six seconds of scrolling. |
| 1:15–1:25 | QoreChain explorer | The [payment](https://explore.qore.network/tx/0xccb1a6f1037ae5c8f70f8ef030af4796ae6257a3982c744b8eaada18980a8ce2?network=testnet): success, block 11,112,790, a classical EVM signature inside a post-quantum authorized window. |
| 1:25–1:36 | Browser calling Diana RPC | The payment's input proof is decoded: a 2,592-byte ML-DSA-87 key and a 4,627-byte signature. `pqcVerify` at `0x…0a01` returns `true`. Flipping one bit of the message returns `false`. |
| 1:36–1:45 | Browser calling Diana RPC and the Fhish nodes | The committee contract reports 2 of 3. Each node's reply to request #63 is a sealed ML-KEM-1024 + X25519 envelope of about 4.1 KB. Its key hash matches the committee contract and `pqcVerify` accepts its signature. The page has no reader key and cannot open them. |
| 1:45–2:01 | Live app, Verify tab | Batch 90, operation 1070: `settlement.verifyResult → true: final and unchallenged` ([batch 90](https://explore.qore.network/tx/0x3e456f7897e59a4d759d8bfb565dfab840892a2956f7d70aa29da19a06c9d116?network=testnet)). Batches 6–8 show "undone by a fraud proof". |
| 2:01–2:12 | Live watchtower | `/watchtower/status`: 91 batches, 1,118 leaves, 1,117 matched, 1 difference, 0 finalized differences. The difference is sequence 103 in batch 6. |
| 2:12–2:22 | Diana receipts | `BatchChallenged` (batch 6, operation 103), `FraudProven` (1.5 QOR to the challenger) and `BatchesInvalidated` (6–8), decoded from the [challenge](https://explore.qore.network/tx/3732C79AB6FF9271D4458C853A1E835866DBB6B316C4980E92B4B8F8100BD071?network=testnet) and [ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B?network=testnet). |
| 2:22–2:33 | Hosted docs | The Double.sol quickstart and the Zama, Fhenix and OpenZeppelin page. The voice says npm publication is pending. |
| 2:33–2:49 | Hosted docs | The comparison table with the Setup and Authentication rows highlighted: a trusted dealer, ML-DSA-87 signatures, and a pairing-based input proof. |
| 2:49–2:58 | Live landing | The banner: classical input proofs and one operator for all three testnet committee nodes. |

## Evidence and edit decisions

The payment was made for the film at 22:48 UTC on December 1 with the demo service's one ready sponsored account. The service signs for its demo account. The browser held the reply keys in memory. No key or seed was opened during recording. The private read is [0xea37…5aaa](https://explore.qore.network/tx/0xea37d4b8c6f4a7c6872b799460e2161230909a0a893bd7b236f246ed7f9d5aaa?network=testnet) at block 11,112,863. The challenge and ruling are the December 1 drill, read from Diana during recording.

Headless Chromium recorded a 1440 × 810 viewport at 4/3 device scale. The CDP screencast kept each painted frame with its timestamp. Every frame is the full application at 1920 × 1080. Green outline boxes point at fields and do not change any text. Two measured zooms (1.35× and 1.14×) cover a single target each. The RPC and node calls in the evidence scenes run in a small local page in the same browser. Its responses are shown as returned. The watchtower view collapses the two large arrays and says so on screen.

The narration was checked against the claims audit before the final render. Two lines were narrowed: a *bonded* watcher can dispute, and the evidence page *has no reader key*. The film never says post-quantum end to end. Not shown: QoreX connect, the MCP servers, RDK publication (blocked on stake), CosmWasm deployment (governance) and npm registry publication (pending). [Claims audit](../CLAIMS.md) · [Comparison sources](../COMPAT.md) · [Threat model](../THREAT_MODEL.md)

## Delivery checks

The master is H.264 yuv420p at 1920 × 1080, 30 fps and 5,357 frames, with 48 kHz stereo AAC. It runs 178.6 seconds, under the event's 3:00 limit, and is 13,498,345 bytes. A full FFmpeg decode completed without errors. Integrated loudness is −16.2 LUFS with the music bed at −21 LUFS. Whisper transcribed the whole mix back to the script. All 179 one-per-second frames were reviewed on contact sheets.

Master SHA-256 is `129673581e4676ab5f122a6320028ec69689616942e326c89277912540e95d6e`.

The voice is local Chatterbox (`bm_george`). The music is an original bed synthesized locally in A dorian at 76 bpm. The recording, voice and edit pipeline lives outside this repository with the film working files.
