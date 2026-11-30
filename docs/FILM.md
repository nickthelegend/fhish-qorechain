# Film plan (3:00 cap, target 2:50)

Rules we hold ourselves to:
- Open on the live product in the first 15 seconds, never on title cards.
- Real output only, never edited; redactions use a visible box.
- One local Chatterbox voice.
- Full-width app screens, and zooms only on measured targets (scale ≤ 1.35).
- Say what is local and what is testnet, out loud and on screen.

| Time | Beat | On screen | Voice (plain words) |
|---|---|---|---|
| 0:00 | The product, live | Dashboard › Pay. Alice types 0.5, presses *Encrypt & send*; the step log ticks: "encrypt the amount here… 16,883 bytes in 5 ms… attested with ML-DSA-87… sent" | "This payment's amount was encrypted in this browser tab. The chain moved it without ever seeing it." |
| 0:15 | The problem | Overview hero, then a quick scroll of the fest's project list | "Every encrypted app here stores a locked box. None of them can compute on it, and in a few years a quantum computer reads anything signed with ECDSA." |
| 0:30 | How a value moves | The six-step pipeline card | "Encrypt in the browser. A contract adds, compares, picks. A relayer runs real FHE. Results come back signed with ML-DSA-87, which QoreChain checks with its own precompile." |
| 0:50 | Reveal, only to you | Alice presses *Reveal to me*: "node 0: sealed to your ML-KEM-1024 key… signature verified… combine here" → amber 3.5 QOR | "Only Alice can read her balance. Two of three nodes each send a sealed share; her tab combines them. No machine ever held the key." |
| 1:10 | Withdraw with a receipt | *Unwrap 0.25* → "settled: 0.25 QOR paid · signers 0 + 2 · receipt 0x…" | "Money leaves only against a receipt: the ciphertext final on chain, and two node signatures over the amount." |
| 1:25 | Mandate | Agent pays 0.4, 0.8, 0.5; *Try to read the limit* → "refused on chain: NotAllowed"; Alice reveals 0.1 left | "An AI agent pays from a budget it can't read. Over the limit, nothing moves, and it can't even ask." |
| 1:50 | Score | Sliders → *Encrypt & apply* → approved; the lender's table shows only "approved" | "A lender's model runs on features nobody sees. The lender learns yes or no. The applicant alone reads the score." |
| 2:10 | Catch a cheat | Terminal: the fraud drill; watchtower "MISMATCH seq 81"; Verify tab: challenge → "fraud: bond slashed", batch "undone by a fraud proof" | "If the relayer lies, anyone can re-run the math and prove it. The committee compares the two ciphertexts in FHE, decrypts one bit, slashes the bond." |
| 2:30 | Proof | `forge test` 35 passed; the live diana `pqcVerify` test passing; README requirement table | "Thirty-five contract tests, real lattice crypto, and our signatures verified on QoreChain's live testnet." |
| 2:45 | Close | Logo on the deep-sea background | "Fhish. Compute on what nobody can read, before Q-Day." |

**Before recording:**
- Fresh `scripts/docker-up.sh`, so the relayer on screen is the Docker one.
- If testnet is funded by then, swap the 0:00 beat to diana and show explorer links.
- Otherwise, show the caption "local devchain with QoreChain's PQC precompiles · testnet pending faucet" from 0:00.
