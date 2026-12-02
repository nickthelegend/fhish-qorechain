# Submission film · v2.2

The December 2 cut shows a visitor sending encrypted test QOR, filling a private OTC order and bidding in a sealed auction. The Pay screen opens the visitor’s remaining balance, the Trade screen opens the proceeds and the Auction screen shows a losing bidder’s refund. [Watch the submitted film](fhish.mp4) · [Google Drive](https://drive.google.com/file/d/1suFN4PBVrswUFoVWEFkDaAsnTfF7eirh/view)

| Time in the film | What to look for | Independently inspect |
| --- | --- | --- |
| 0:05 and 0:28 | Where inputs are encrypted, then the example contracts and their Solidity source | [FHE operations](../../packages/contracts/src/FHE.sol) · [Examples](../../examples/README.md) |
| 0:49 and 1:12 | A signed-out Pay session, 0.0025 QOR entered and 0.0075 QOR remaining in the tab | [Pay contract](../../packages/contracts/src/examples/ConfidentialQOR.sol) · [Separate browser run with public receipts](../proof/signing-stage-pay-diana.json) |
| 1:32 and 1:55 | Explorer inspection and the private OTC fill | [Trading contract](../../packages/contracts/src/usecases/ConfidentialOTC.sol) · [Recorded order and fill](../proof/apps-browser-diana.json) |
| 2:16 | A 0.006 QOR bid and the visitor’s 0.01 QOR refund | [Auction contract](../../packages/contracts/src/usecases/SealedAuction.sol) · [Round 1 committee evidence](../proof/apps-browser-diana.json) |
| 2:34, 2:51 and 2:56 | Compatibility, Diana precompiles and the deployment assumptions | [Compatibility](../COMPAT.md) · [Deployment](../../deployments/diana.json) · [Threat model](../THREAT_MODEL.md) |

## Export verification

FFprobe reports **178.922 seconds**, 9,226,383 bytes, H.264 video at 1920 × 1080 and 30 fps (5,366 frames), with 48 kHz stereo AAC. SHA-256 of the committed MP4 and the file served by GitHub on December 2 was `7fc795a2919707df57acda01293629a7201430dd3fb6b85a54e163074eb5d23b`. [Committed master](https://github.com/nickthelegend/fhish-qorechain/blob/c6e48b757f16a21d40a99c7f86ad2159f12bc38e/docs/film/fhish.mp4)

The public Drive download is a higher-bitrate export. It has 5,366 frames, a duration of 178.918 s and a size of 40,656,610 bytes (SHA-256 `f0cc037549ad5096cc3fa60f967f7e8067d7b9f73366521c7a03197c7fb682ca`). Across 179 corresponding one-second samples downscaled to 320 × 180, the largest mean absolute grayscale difference was 0.685 on a 0–255 scale. [Drive version](https://drive.google.com/file/d/1suFN4PBVrswUFoVWEFkDaAsnTfF7eirh/view)

```sh
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,avg_frame_rate,nb_frames,sample_rate,channels -of json docs/film/fhish.mp4
shasum -a 256 docs/film/fhish.mp4
```
