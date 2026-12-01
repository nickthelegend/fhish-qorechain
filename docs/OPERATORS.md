# Run Diana committee node 2 or 3 on an independent host

Diana numbers its workers from zero. The second seat is `node1` (port 8711, UID 32111). The third is `node2` (port 8712, UID 32112). Choose **one** seat per independent administrator. These are handoff instructions. All three live seats currently run on the project VPS.

## Agree on custody and connectivity

The committee contract pins each seat's ML-DSA public-key hash. The live service also needs that seat's funded Diana account, its scoped EVM window and the matching sealed TFHE bundle. A volunteer needs an authorized handoff from the current custodian. A fresh local ceremony creates a different key set. Moving one seat still leaves the original host with two seats and therefore a quorum. Earlier copies of the credentials can still open old ciphertexts. [Committee contract](../packages/contracts/src/FhishCommittee.sol) · [Active ceremony record](proof/dealer-transcript-diana.json)

Use Linux amd64 with Docker on the receiving host and Docker Compose v2 on the original host. Connect the hosts over an authenticated, routed private network such as WireGuard. In the Bash examples, set `OLD_IP` and `NEW_IP` to their actual private interface IPv4 addresses on **both** hosts. Restrict the Docker-published ports in the forwarding firewall to the other tunnel peer. The node needs outbound HTTPS to Diana's EVM RPC, native REST and Tendermint RPC. Node-to-node partials and signatures use the private network. The public gateway exposes only status and recipient-bound decryption for a seat. [Worker entry point](../deploy/vps/worker.mjs) · [Gateway routes](../deploy/vps/gateway.mjs)

```bash
set -euo pipefail
N=1                         # use 2 for the third seat
case "$N" in 1|2) ;; *) exit 1 ;; esac
: "${OLD_IP:?set original host tunnel IP}" "${NEW_IP:?set receiving host tunnel IP}"
ROLE=node$N
PORT=$((8710 + N))
NODE_UID=$((32110 + N))
OTHER=$((3 - N))             # the other nonzero seat stays on the original host
```

## Stage the existing image and role directory

1. On the original host, in `/opt/hk/fhish`, identify the exact image of the running seat. Export that existing image. Deliver the image archive and its image ID to the recipient over the authenticated channel. This image contains the worker and evaluator. Runtime secrets are bind mounts outside the image.

   ```bash
   service=(docker compose -f compose.yml -f compose.relayer.yml)
   IMAGE_ID=$(docker inspect --format '{{.Image}}' "$("${service[@]}" ps -q "$ROLE")")
   docker image save --output "worker-$ROLE.tar" "$IMAGE_ID"
   docker image inspect "$IMAGE_ID" --format '{{.Id}} {{.Os}}/{{.Architecture}}'
   ```

2. On the new host load the archive with `docker image load --input "worker-$ROLE.tar"`. Set `IMAGE_ID` to the full `sha256:…` from the custodian and compare `docker image inspect "$IMAGE_ID" --format '{{.Id}} {{.Os}}/{{.Architecture}}'` on both machines.
3. Create a private directory on the new host, e.g. `install -d -m 0700 /opt/fhish-seat`, and set `SEAT=/opt/fhish-seat`. Install the public `diana.json` manifest there. Under `$SEAT/public/` install the existing public TFHE files `key_set.json`, `public_key.bin`, `server_key.bin` and `crs.bin`. Check the key-set ID below. [Deployment manifest](../deployments/diana.json)
4. During the scheduled handoff the custodian provisions only the selected seat through the parties' private credential channel. Under `$SEAT/$ROLE/` the worker requires `signer` (that seat's registered EVM service credential), `keys/mldsa.seed`, `keys/kem.seed` and `keys/shares.sealed`. Its writable `data/ct/` is a ciphertext cache which the worker can repopulate. Keep sibling credentials and the coprocessor signer with their custodians. Check the sealed file against its SHA-256 in the active ceremony record. Run as host administrator:

   ```bash
   cd "$SEAT"
   test "$(jq -r .key_set_id public/key_set.json)" = "$(jq -r .keySetId diana.json)"
   sha256sum "$ROLE/keys/shares.sealed"
   install -d -o "$NODE_UID" -g "$NODE_UID" -m 0700 "$ROLE/data"
   chown -R "$NODE_UID:$NODE_UID" "$ROLE"
   chmod 0700 "$ROLE" "$ROLE/keys"
   chmod 0400 "$ROLE/signer" "$ROLE/keys/"{kem.seed,mldsa.seed,shares.sealed}
   chmod 0555 public && chmod 0444 public/* diana.json
   ```

## Move the service

On the original host, suspend scheduled releases for the cutover. Stop the old seat before starting its signer elsewhere. In `/opt/hk/fhish`, create an overlay to route the gateway and both remaining peers to the new seat and expose their private listeners to it. The image uses these literal DNS names. The example migrates one seat from the current three-seat host.

```bash
"${service[@]}" stop "$ROLE"
cat > "compose.remote-$ROLE.yml" <<YAML
services:
  $ROLE:
    profiles: [handed-off]
  gateway:
    extra_hosts: ["$ROLE=$NEW_IP"]
  node0:
    extra_hosts: ["$ROLE=$NEW_IP"]
    ports: ["$OLD_IP:8710:8710"]
  node$OTHER:
    extra_hosts: ["$ROLE=$NEW_IP"]
    ports: ["$OLD_IP:$((8710 + OTHER)):$((8710 + OTHER))"]
  coprocessor:
    ports: ["$OLD_IP:8701:8701"]
YAML
export FHISH_RELAYER_ENABLED=1
routed=("${service[@]}" -f "compose.remote-$ROLE.yml")
"${routed[@]}" config --quiet
for svc in coprocessor node0 "node$OTHER" gateway; do
  "${routed[@]}" up -d --pull never --no-deps --wait --wait-timeout 150 "$svc"
done
```

Use this overlay for subsequent original-host rollouts. Remove the handed-off role from the explicit `operator-users.sh` start loop before resuming automated releases. Explicit Compose service names bypass profiles. Preserve the gateway's relayer-enabled setting and the image pins of the running installation.

On the new host start **only** the chosen worker. Its private endpoint accepts peer traffic and the original gateway forwards the public API to it.

```bash
docker run -d --name "fhish-$ROLE" --restart unless-stopped --pull never \
  --user "$NODE_UID:$NODE_UID" --read-only --cap-drop ALL \
  --security-opt no-new-privileges --ulimit core=0 --memory 768m --memory-swap 768m --cpus 0.8 \
  --log-opt max-size=3m --log-opt max-file=2 \
  --add-host "node0:$OLD_IP" --add-host "node$OTHER:$OLD_IP" --add-host "coprocessor:$OLD_IP" \
  -p "$NEW_IP:$PORT:$PORT" -e "FHISH_ROLE=$ROLE" -e "PORT=$PORT" -e FHISH_HOST=0.0.0.0 \
  -e FHISH_RPC=https://evm-testnet.qore.host -e RAYON_NUM_THREADS=1 \
  -v "$SEAT/diana.json:/repo/deployments/diana.json:ro" \
  -v "$SEAT/public:/repo/.data/diana/keys/tfhe:ro" \
  -v "$SEAT/$ROLE/signer:/run/secrets/service-signer:ro" \
  -v "$SEAT/$ROLE/keys:/repo/.data/diana/keys/$ROLE:ro" \
  -v "$SEAT/$ROLE/data:/repo/.data/diana/$ROLE" \
  "$IMAGE_ID" node deploy/vps/worker.mjs
```

## Accept the handoff

The worker checks chain ID 9800, the manifest role address, the TFHE key set and the on-chain committee key before serving. It opens its sealed envelope and checks or renews the role's scoped signing window. Compare the direct and gateway identities, ignoring counters which change between requests.

```bash
expected=$(jq -r --arg role "$ROLE" '.roles[$role] | ascii_downcase' "$SEAT/diana.json")
for url in "http://$NEW_IP:$PORT/status" "https://fhish-qorechain.vercel.app/api/fhish/$ROLE/status"; do
  curl -fsS "$url" | jq -e --argjson n "$N" --arg addr "$expected" \
    'select(.network == "diana" and .node == $n and (.account | ascii_downcase) == $addr) |
     {node,account,kemPublicKeyHash}'
done
docker exec "fhish-$ROLE" node -e "Promise.all(['node0:8710','node$OTHER:$((8710+OTHER))','coprocessor:8701'].map(async h => { const r = await fetch('http://'+h+'/status'); if (!r.ok) throw Error(h+' '+r.status); console.log(h,r.status) }))"
```

Compare the reported KEM fingerprint to the active transcript. Have a recipient verify a signed response from the moved node on an authorized read. Record the public receipt and signer index. If connectivity or identity checks fail, stop the new signer, restore original-host routing, then start the old seat under the custodian's control. At acceptance, retire old access to the handed-off role and document any retained backups and their owners. [Custody evidence](proof/operator-users-diana.json) · [Limits of the current quorum](THREAT_MODEL.md#diana-single-operator-risk-matrix)
