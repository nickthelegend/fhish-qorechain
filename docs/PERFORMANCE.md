# Fhish performance on Diana’s TFHE key set

The Apple M4 evaluator took a median **516 ms** to add two encrypted uint64s. On Diana, the hosted VPS evaluated all six operations in a sponsored payment in **4.288 seconds**. The settlement transaction used **389,716 gas** to commit their results and check the batch signature. [Workstation measurements and first 61 Diana receipts](proof/performance-diana.json) · [Hosted checkout measurements](../deploy/demo/proof/latency-diana.json)

## Live checkout on Diana

One signed-out Fhish payment on December 1, 2026 took **13.0 seconds from order to batch** and **2 min 7 s from “Encrypt & send” to the verified balance**. Starting the sponsored session added 9.5 seconds. The run used one of two funded accounts. The refill wallet held 5.386192 test QOR before and after. [Timestamps, blocks, receipts and worker measurements](../deploy/demo/proof/latency-diana.json)

| Interval | Hando 16-unit checkout, batch 79 | Previously funded Fhish demo, batch 88 | Fhish demo after gas estimation, batch 89 |
| --- | ---: | ---: | ---: |
| Order → batch posted | 20 min 8.5 s (828 blocks) | 10.4 s (7 blocks) | **13.0 s (9 blocks)** |
| Posted → final | 86.8 s (60 blocks) | 87.2 s (60 blocks) | 88.3 s (60 blocks) |
| Final → committee callback or verified balance | 21.7 s to callback | 17.7 s to browser check | 16.0 s to browser opening |
| Checkout click → recorded confirmation | 31 min 41.2 s | Click time unavailable | **2 min 7.0 s** |
| Batch receipt gas | 1,608,000 (18 leaves) | 1,536,000 (6 leaves) | 389,716 (6 leaves) |

Hando's last order ciphertext reached the VPS store 18.4 seconds after the order. Its poster held 0.379012 test QOR. At the mined fee cap, the fixed gas allowance for the initial 11 leaves required 0.414990 QOR upfront. Seven later operations raised that requirement to 0.426120 QOR. Two funding transfers brought the balance to 0.411313 and then 0.471313 QOR. Batch 79 posted four blocks after the second transfer. The public committee callback landed 15 blocks after finality. Hando’s runner recorded confirmation 9 min 29.1 s after that callback, after reopening the checkout and performing its proof readback. The record gives an upper bound on when a visitor could first see settlement. [Hando order](https://explore.qore.network/tx/819B5F5298322063A88CAFA9D88F0B1196278D5D90B1CB791CD09198F116AD8E) · [First funding transfer](https://explore.qore.network/tx/7DED40A7C793166F159A96C46E261D8A2ED8F47E122036F10E1B15D84EE51CB0) · [Second transfer](https://explore.qore.network/tx/CAC30C8B9478C6BCAEFB64AC156B8D4F8629350FE7DDF2C65E127E35425774A1) · [Batch 79](https://explore.qore.network/tx/2755056EE884AAD99175AA748696431A5835E8E7DADC23C413E987AD3EB3DE8D) · [Committee callback](https://explore.qore.network/tx/0D0EBFA360D58C2C87AB45F9A09191E88AD66A1DE2E530E8642AB330F3B086AB)

The Hando worker log had rotated. Retained VPS logs for batch 87 show 143 failed attempts over 11 min 51 s with 0.284651 QOR available and 0.413400 required. The earlier, funded Fhish demo in the table shows how quickly the original worker could post once it had enough gas. [Prior sponsored payment](proof/settlement-recovery-payment-diana.json) · [Batch 88](https://explore.qore.network/tx/C65AD6E3B2D1EC4A531B127BF2E94EC493F6EFC87416FCE50BD5C51F1A5E1DEB)

The hosted worker now simulates the exact ML-DSA-signed batch, adds 20% plus 5,000 gas, and caps the limit at the previous ceiling. A historical read-only call with batch 79's signed calldata succeeded at block 11,095,647 with this allowance, requiring only 0.075021 QOR against the original 0.379012 balance. For the live demo the upfront requirement fell from 0.407040 to **0.062627 QOR**, and the receipt charged **0.043843 QOR**. The poster held 2.036347 QOR for the live run and posted on its first attempt. [Hosted worker](../deploy/vps/worker.mjs) · [Signed batch 89](https://explore.qore.network/tx/11C99FB5743AF6140F80BAA49DD035A1293546DB2008552146FB3B2AB0C0CF52)

| Live Fhish payment stage | Measured time | Measurement |
| --- | ---: | --- |
| Payment click → order block | 9.70 s | Browser encryption, input attestation and transfer submission |
| Order block → worker receives six operations | 3.73 s | Five-second event poll, idle queue |
| Sequential FHE evaluation | 4.288 s | Input lookup 1 ms, comparison 883 ms, trivial 3 ms, select 1,124 ms, subtract 1,157 ms, add 1,120 ms |
| Evaluation complete → posted block | About 4.98 s | Settlement reads, signing, scoped-window check, gas simulation, submission and inclusion. The ML-DSA-87 signing interval was 10 ms. |
| First committee request → second sealed response | 5.07 s | Two distinct nodes answered the 2-of-3 private read |
| First committee request → verified opening | 7.76 s | The browser contacted all three nodes, verified their signatures and combined their shares |

The worker flushes pending operations on an eligible poll, with a nine-second minimum between successful posts and a one-leaf minimum. Batch 89 cleared that interval before the order arrived. One persistent evaluator held the existing key with one Rayon thread on a two-vCPU host. Its container had a 0.8-vCPU quota and a 900 MiB memory limit. Per-operation times are successive differences in the worker's evaluation counter. The committee serves signed-out private reads over HTTP after finality. Its 15-second background poll serves on-chain work such as Hando's callback.

The transfer landed at block **11,109,862**, batch 89 at **11,109,871**, and finality at **11,109,931**. Diana's `pqcVerify` accepted the recorded 4,627-byte signature. The settlement contract rejected the result proof one block before finality and accepted it at the final block. The watchtower independently matched all six leaves and reported **zero finalized differences** after finality. [Payment](https://explore.qore.network/tx/CAED7E2C9BBAEC052C38A9E38C1D9D26105E826096B55E46C7E69183379A550C) · [Private read](https://explore.qore.network/tx/89B2F20EF7214284D0850B2CE4E15094E3209F28AD08858E162393EAEA6D5DB2) · [Watchtower](https://fhish-api.201-18-198-162.sslip.io/watchtower/status)

## Evaluator builds by posting epoch

Settlement V1 records ciphertext digests. It does not record the evaluator that produced them. Use the batch ID to select the engine and the Rayon thread count for replay. Both builds use tfhe-rs 1.8.2 and the revision’s Cargo.lock (SHA-256 `2c01b82f6d299736ece5fff83d22e5b048e2f7eb36d3d270ed9e284fd477397a`). [Machine-readable recipes](../deployments/diana.json) · [Epoch evidence](proof/watchtower-epochs-diana.json)

| Batches | Executable and SHA-256 | Source revision | Native build and replay |
| --- | --- | --- | --- |
| 0–48 | Workstation **replay** · `8623e0d05fbcc4561a47e888e660f71cacaa5852d86a6b2c9db51954de7a116c` | `87193a1038ad2c2ebe4daeda91e27b9b196d2e50` | Apple M4, `aarch64-apple-darwin`, Rust/Cargo 1.94.0, Xcode 26.5, macOS SDK 26.5, ld 1267.0. Native build without Docker. Two Rayon threads for replay. |
| 49 onward | VPS **producer and replay** · `a44661cd2a0ff101b7a46c36e0f04a030ed698c8ae800a84fb9abc3114786abb` | `b80a968ac233f4420cef0bd9b7eb4b05511bf678` | `x86_64-alpine-linux-musl`, Alpine 3.24.4 Rust/Cargo 1.96.1-r0, GCC 15.2.0-r5, binutils 2.45.1-r1. AMD EPYC 9355P, one Rayon thread for replay. |

**Workstation replay.** A clean release build on Apple M4 reproduced the replay binary byte-for-byte. The original workstation posting executable has no recorded SHA-256. The binary embeds Cargo registry paths, so use the original absolute Cargo home on the reproduction machine. Start in the repository root with Rust 1.94.0 and Xcode 26.5 selected. Use Cargo’s native default target and release profile with no extra Rust flags or stripping.

```sh
work=$(mktemp -d)
epoch=87193a1038ad2c2ebe4daeda91e27b9b196d2e50
git archive "$epoch" packages/engine | tar -xf - -C "$work"
(
  cd "$work"
  export CARGO_HOME=/Users/jaibajrang/.cargo CARGO_TARGET_DIR="$work/target"
  cargo +1.94.0 fetch --locked --manifest-path packages/engine/Cargo.toml
  cargo +1.94.0 build --manifest-path packages/engine/Cargo.toml --locked --offline --release --jobs 1
  printf '%s  %s\n' 8623e0d05fbcc4561a47e888e660f71cacaa5852d86a6b2c9db51954de7a116c \
    target/release/fhish-engine | shasum -a 256 -c -
)
```

**VPS epoch.** Use a separate Linux/amd64 builder. The base image was `node:24-alpine@sha256:a34ab6d7f6f4813f4d0c5469d74685604b962fbdbf5793a7bc7b4998ecb867c8`. Its amd64 manifest is `sha256:ec318aabf188af4e5488847eea4b24452650b9917140563e140762526a37f1df`. The successful build installed the 39 Alpine packages pinned in the manifest. Its compiler wrapper dropped tfhe’s staticlib and cdylib outputs. The deployed engine source, wrapper, successful build log and public binary were checked for this record. The executable is also available for direct hash verification. [Download the evaluator](https://fhish-api.201-18-198-162.sslip.io/replay/evaluator) · [Historical build script](../deploy/vps/build-engine.sh)

```sh
work=$(mktemp -d)
mkdir "$work/out"
manifest=deployments/diana.json
epoch=$(jq -r '.evaluatorEpochs.vps.sourceRevision' "$manifest")
git archive "$epoch" packages/engine | tar -xf - -C "$work"
git show f7ec97f7c31b85117935902075dbb03573f9b739:deploy/vps/rustc-wrapper.sh > "$work/wrapper.sh"
chmod +x "$work/wrapper.sh"
jq -r '.evaluatorEpochs.vps.build.apkPackages[]' "$manifest" > "$work/packages.txt"
image=$(jq -r '.evaluatorEpochs.vps | .dockerImage + "@" + .dockerImageDigest' "$manifest")
docker run --rm --platform linux/amd64 --cpus=2 -e CARGO_BUILD_JOBS=2 \
  -v "$work/packages/engine:/src:ro" -v "$work/wrapper.sh:/rustc-wrapper.sh:ro" \
  -v "$work/packages.txt:/packages.txt:ro" -v "$work/out:/out" "$image" sh -ec '
    xargs apk add --no-cache < /packages.txt
    cd /src
    RUSTC_WRAPPER=/rustc-wrapper.sh CARGO_TARGET_DIR=/build cargo build --release --locked
    strip /build/release/fhish-engine -o /out/fhish-engine
  '
printf '%s  %s\n' a44661cd2a0ff101b7a46c36e0f04a030ed698c8ae800a84fb9abc3114786abb \
  "$work/out/fhish-engine" | sha256sum -c -
```

## Workstation evaluation latency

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
