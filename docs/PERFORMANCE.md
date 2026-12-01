# Fhish performance on Diana’s TFHE key set

The Apple M4 evaluator took a median **516 ms** to add two encrypted uint64s. A hosted six-operation payment batch used **1,536,000 gas** on Diana. These measure different parts of a payment. Evaluation uses a CPU off-chain. The batch receipt measures on-chain commitment and signature verification. [Raw measurements and all 61 Diana receipts](proof/performance-diana.json)

## Latency

Darwin 25.5.0 arm64, Apple M4, four Rayon threads, tfhe-rs 1.8.2 release engine, TFHE optimized at level 2. The runner generated two fresh compact encryptions with the deployed public key and expanded them before timing. It loaded the evaluation key once, warmed up every operation, then ran seven interleaved rounds. Times come from the engine’s request timer and include operand decoding, evaluation, serialization and digesting. The output store was warm. Wallet encryption, network requests and block finality fall outside this timer. [Runner](../scripts/load/latency.mjs)

| Operation | Operands → result | Median ms | Min–max ms |
| --- | --- | ---: | ---: |
| add | encrypted uint64 + encrypted uint64 → uint64 | 516 | 507–681 |
| sub | encrypted uint64 − encrypted uint64 → uint64 | 518 | 510–699 |
| le | two encrypted uint64s → encrypted bool | 265 | 247–363 |
| select | encrypted bool and two encrypted uint64s → uint64 | 509 | 486–635 |
| max | two encrypted uint64s → uint64 | 742 | 724–957 |
| mul | encrypted uint64 × public uint64 scalar 7 → uint64 | 987 | 970–1,275 |

The deployed Solidity multiplication overload calls `mulscalar`. Scalar values affect its cost. Reproduce with `RAYON_NUM_THREADS=4 node scripts/load/latency.mjs /path/to/public/tfhe`. The raw record includes the binary’s SHA-256 and the Diana key-set ID.

## Serialized sizes

| Object | Bytes |
| --- | ---: |
| Compact public encryption key | 33,034 |
| Client key, disposable key generation with the same engine | 31,459 |
| Server evaluation key | 180,610,891 |
| Compact input list containing one uint64 | 16,883 |
| Expanded uint64 ciphertext with Fhish type tag | 528,102 |
| Encrypted comparison result with Fhish bool tag | 16,594 |

## Noise and correctness

Diana uses tfhe-rs 1.8.2’s CPU default, `V1_8_PARAM_MESSAGE_2_CARRY_2_KS_PBS_TUNIFORM_2M128`. Each radix block carries two message bits and two carry bits, so a uint64 has 32 blocks. The concrete parameter record has message modulus 4, carry modulus 4, maximum noise level 5, and `log2_p_fail = -129.581`. This is a **per programmable bootstrap** estimate. For a computation with *N* bootstraps the union bound is *N* × 2⁻¹²⁹·⁵⁸¹. Fhish did not instrument a bootstrap count for these six operations. [Versioned parameter documentation](https://github.com/zama-ai/tfhe-rs/blob/tfhe-rs-1.8.2/tfhe/src/shortint/parameters/v1_8/classic/tuniform/p_fail_2_minus_128/ks_pbs.rs#L5-L7) · [Parameter values](https://github.com/zama-ai/tfhe-rs/blob/tfhe-rs-1.8.2/tfhe/src/shortint/parameters/v1_4/classic/tuniform/p_fail_2_minus_128/ks_pbs.rs#L28-L50)

Leveled arithmetic accumulates noise. The tfhe-rs high-level integer API manages carries and refreshes ciphertexts with programmable bootstrapping. Its default high-level target is at most 2⁻¹²⁸ per bootstrap. Fhish’s threshold-opening protocol separately adds bounded noise to partial decryptions. The upstream estimate describes evaluation and supplies no quantified failure rate for that opening protocol. [TFHE-rs security and cryptography](https://docs.zama.org/tfhe-rs/get-started/security-and-cryptography.md) · [Threshold analysis](THREAT_MODEL.md)

## Mined batch gas

The raw record contains every successful `BatchPosted` receipt for Diana batches 0–60. The range was 356,884 to 1,680,000 gas, with a median of 447,425. Batch lengths, calldata and the transaction gas limits varied. Read the underlying `gasUsed` using the EVM transaction hashes in the record.

| Diana batch | Leaves | Receipt gas used |
| ---: | ---: | ---: |
| 36 | 1 | 356,884 |
| 3 | 15 | 447,425 |
| 52 | 30 | 1,680,000 |
| 57, hosted payment | 7 | 1,542,000 |
| 58, hosted payment | 6 | 1,536,000 |

A posted batch may contain work from several user transactions. A full payment also involves the submitting wallet’s transfer transaction and, for a private read, an oracle request. [Hosted payment receipts](proof/hosted-payments-capped.json) · [Local gas-limit stress test](../TESTING.md#production-suite)
