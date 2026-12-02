# Film plan · 2 minutes 50 seconds

> This is the original recording plan for a local devchain cut. The submitted 2:58.6 film follows a live Diana payment instead. Its shot list and export details are in [film/REVIEW.md](film/REVIEW.md). [Watch it on Google Drive](https://drive.google.com/file/d/1suFN4PBVrswUFoVWEFkDaAsnTfF7eirh/view) · [Repo copy](film/fhish.mp4)

Start recording on **Pay** with Alice selected and 0.5 QOR in the amount field. Keep the network label in frame. Use the Docker demo’s actual block numbers, timings, signer IDs and envelopes throughout. A single local Chatterbox voice narrates. Show a visible cut when skipping a wait. Keep zooms at or below 1.35×.

| Time | Live action | Narration |
|---|---|---|
| 0:00–0:18 | Click **Encrypt & send** in the opening frame. Hold on the WASM byte count, attestation digest and mined transaction. | “Every encrypted app in our QoreChain survey was a locked box the chain could only store. Fhish lets a contract compute on the amount inside. I just sent half a QOR on our local devchain.” |
| 0:18–0:38 | Once the batch posts, use **Advance challenge window** if needed. In Alice’s balance, press **Reveal to me**. Frame the two node responses and the combined balance. | “The browser checked two ML-DSA-87 signatures and opened two ML-KEM-1024 envelopes. Watch where the balance first appears. Those shares come together here, in Alice’s tab.” |
| 0:38–0:59 | In Pay, unwrap 0.25 QOR. Advance the local window after the batch posts. Hold on the settled amount and receipt hash, then expand the corresponding receipt in **Verify**. | “To withdraw, the ciphertext must be in a final batch. Two committee members sign the amount. This receipt identifies the digest, the batch and the signers behind the payout.” |
| 0:59–1:20 | In **Mandate**, reveal the owner’s remaining allowance. Click **Try to read the limit** as the agent. Hold on the contract’s refusal. | “Alice can open the remaining budget. Her agent can make a payment against it, but the contract refuses the agent’s request to read it.” |
| 1:20–1:43 | In **Score**, submit the displayed features. Advance the challenge window after posting. Show the lender’s decision and reveal the applicant’s score. | “The lender publishes the weights. Alice encrypts her inputs here. The contract computes on all three. The lender gets a decision. Alice gets her score.” |
| 1:43–2:14 | In **Verify**, show the invalidated batch and the fraud ruling from the completed drill. Choose an operation from a final replacement batch and press **Verify**. Cut to the replay totals in the recorded Docker run. | “The watchtower replayed the encrypted operations and found one wrong result. Two nodes opened a single comparison bit. The challenger won the bond. Here’s the replacement root and the contract checking an actual result against it.” |
| 2:14–2:37 | Show the six requirements on the landing page, then the passing contract suite and the two read-only Diana signature checks from the devchain test. | “The demo runs locally against real cryptography. On Diana we checked the signature precompile with a valid signature and a changed message. Deploying the contracts there still needs faucet funds.” |
| 2:37–2:50 | Return to the landing page and change the selected batch. Hold on the updated root and fingerprint. | “Each shape comes from an actual batch root. Open Verify, pick a result and check it yourself.” |

## Before recording

1. Start a fresh local demo with the drill enabled. Run the external e2e, then build and preview the dashboard. The e2e performs the real payments, applications and challenge that appear in the explorer. [Run commands](../README.md#run-it)
2. Use a fresh browser profile. Capture the opening payment before repeating any other payments. The screenshot capture script also sends 0.5 QOR, so use a separate fresh deployment for a take with the same starting balance.
3. Keep the distinction between the local product and the read-only testnet check visible on screen. If the status changes, replace the Diana beat only after a funded deployment has an explorer receipt.
