# Submission film review

**Self-score · 8.5/10.** The strongest sequence is Alice’s private read. The payment leaves her with an encrypted handle. She clicks **Reveal to me**, two nodes return signed envelopes, the third is offline, and 1.5 QOR appears in her tab. The weakest shot is the explorer’s raw response. Its single line of hexadecimal is difficult to read on a phone. The film selects the exact commitment in the explorer and repeats its prefix and suffix in the caption.

[Watch the film](fhish.mp4) · [Inspect nine frames from the master](contact-sheet.jpg) · [Open the editable composition](edit/index.html)

## What the viewer sees

| Time | Environment | Evidence on screen |
| --- | --- | --- |
| 0:00–0:16 | Vercel, reading Diana | The live payment checker opens on frame one. A click rereads the original transfer, including its input digest and block 11,050,558. |
| 0:16–0:30 | Isolated local devchain, 98000 | Alice starts with 2 QOR and sends Bob 0.5. The browser encrypts 16,883 bytes and the transfer is mined in block 12. Reading the expanded 528,102-byte ciphertext from the local coprocessor reproduces its SHA3-256 commitment. |
| 0:30–0:41 | Diana testnet explorer | The explorer shows the public transfer from the opening. The blue selection in its raw transaction is the 32-byte input commitment beginning with `7aad` and ending with `849d`. Full ciphertext bytes are held by the coprocessor. |
| 0:41–0:52 | Local shell calling Diana, 9800 | The verifier decodes the original payment calldata, checks the coprocessor key hash and calls `pqcVerify` at the payment block. The 4,627-byte ML-DSA-87 signature passes. Flipping one message bit produces `false`. |
| 0:52–1:07 | Hosted console and Diana RPC | Challenge 0 identifies operation 103 in batch 6. The live receipts contain `FraudProven`, a 1.5 test QOR payout including the returned challenge bond, and invalidation of batches 6 through 8. |
| 1:07–1:19 | Same local payment session | Node 2 was deliberately stopped. Alice authenticates and opens the envelopes from nodes 0 and 1 and combines their partial decryptions in the browser. |
| 1:19–1:44 | Local npm project, then hosted product and docs | A clean project installs the two 0.1.0 release archives and lists both packages. The product displays the ten source lines of `Double.sol` after its license header. The hosted quickstart includes the checkout installation path. |
| 1:44–1:52 | Diana native API | A fresh smart query returns native receipt 84, the gate sender, “Fhish threshold approval” and height 11,054,883. This receipt records an approval. The custom native payout awaits governance. |
| 1:52–2:01 | Repository whitepaper | The actual PDF’s abstract and title close the film. The paper states the trusted ceremony, available watchtower and honest committee majority assumptions and identifies the single-operator demonstration. |

## Evidence and edit decisions

The Diana payment and watchtower ruling are historical writes rechecked against public endpoints during recording. The local transfer and threshold read were performed for the film using newly generated local ceremony material. The public and local payments have different hashes. The environment and source appear in the caption band at every cut. [Hosted checker](https://fhish-qorechain.vercel.app/payment/) · [Diana payment transaction](https://explore.qore.network/tx/5F27441959BAFF774E607694E29F253DE6F7401A7431BE4F3956B22EC2CA6DE0) · [Diana watchtower ruling](https://explore.qore.network/tx/63F45E7BEF8ABCBDB255ACA0027AFE600582F8C9E9D0185599F401305833BE2B)

The shell shots stream stdout from the commands shown. The input digest drives a direct read of the stored ciphertext. The signature and dispute checks use live EVM reads. The native shot uses the contract’s public REST endpoint. The whitepaper footage shows a browser scrolling a rasterized PDF page. [Ciphertext reader](tools/inspect-ciphertext.py) · [Signature verifier](tools/verify-payment.mjs) · [Ruling decoder](tools/read-ruling.mjs) · [Receipt 84](https://api-testnet.qore.host/cosmwasm/wasm/v1/contract/qor1xjayq5ev55tkzpml9klxwyshr7gdrha0nurha9jhm0f0gdckksgs3gltw8/smart/eyJyZWNlaXB0Ijp7ImlkIjo4NH19) · [Whitepaper](../whitepaper/fhish-whitepaper.pdf)

Playwright recorded the complete 1440 × 648 desktop viewport. Every cut preserves all four edges. Uniform 1.333× enlargement fits it to the 1920 × 864 picture area. Camera zoom stays at 1.00×. The separate caption band carries the explanation and leaves program output intact. Cursor movement, scrolling, selecting bytes and clicking controls are visible in the recordings.

Chatterbox refused the local connection. The repository contained no identifiable, licensed music bed. The film uses burned-in captions and silence. The package install uses local release archives. Registry publication was outside the demonstration.

## Delivery checks

The final H.264 master is 1920 × 1080, 30/1 fps, yuv420p, 3,627 frames, 120.900 seconds and 10,077,420 bytes. A full FFmpeg decode completed without an error. The movie contains one video stream and zero audio streams. The first, middle and penultimate frames of each of the sixteen shots were compared with their source clips, totaling 48 comparisons. At 320 × 144, the largest mean absolute RGB difference across the picture area was 2.13 on a 0–255 scale. The nine images in the contact sheet were decoded from this master. Its timecodes give minutes, seconds and a two-digit frame number at 30 fps.

Master SHA-256 is `8b2da43f39bc9f2730ec7cbcbb125dbbc75af586bab270d19ef84d1fa79c48d9`.

HyperFrames checked nine layout samples and passed all 20 measured contrast probes. Its silent-film warning follows the audio brief. The track-density warning concerns the sixteen shots on a single editable video lane. Some source clips have sparse keyframes, which can slow preview scrubbing. The delivery render decodes each selected frame.

The HyperFrames project can be edited in the desktop app. From `docs/film/edit`, the render command is `npx hyperframes render --fps 30 --quality delivery --workers 1 --low-memory-mode --frames-cache-dir off --video-frame-format png --output ../fhish.mp4`. Use the repository’s shared heavy lock for captures and renders. [HyperFrames desktop app](https://hyperframes.studio/studio/download?src=cli)
