"""Run in /opt/hk/fhish after worker startup. Emit public measurements only."""
import json
import os
import pwd
import subprocess
from datetime import datetime, timezone
from pathlib import Path

base = Path("/opt/hk/fhish")
roles = ["coprocessor", "node0", "node1", "node2"]

def run(*args):
    return subprocess.check_output(args, text=True).strip()

report = {"measuredAt": datetime.now(timezone.utc).isoformat(), "network": "diana", "roles": []}
namespaces = set()
for role in roles:
    cid = run("docker", "compose", "-f", "compose.yml", "-f", "compose.relayer.yml", "ps", "-q", role)
    check = lambda fmt: run("docker", "inspect", "-f", fmt, cid)
    mounts = json.loads(check("{{json .Mounts}}"))
    own = base / "state" / role
    expected = {str(base / "diana.json"), str(base / "state/public"), str(own / "signer"),
                str(own / "data"), str(own / ("coprocessor.mldsa.seed" if role == "coprocessor" else "keys"))}
    if role == "coprocessor" and "inputCrsHash" in json.loads((base/"diana.json").read_text()):
        expected.add(str(base/"proof-release/bin/fhish-input-verifier"))
    assert {m["Source"] for m in mounts} == expected
    assert all(m["RW"] == (m["Source"] == str(own / "data")) for m in mounts)
    pid = check("{{.State.Pid}}")
    namespaces.add(os.readlink("/proc/" + pid + "/ns/mnt"))
    assert check("{{.HostConfig.Privileged}} {{.HostConfig.ReadonlyRootfs}}") == "false true"
    uid = os.stat("/proc/" + pid).st_uid
    if role.startswith("node"):
        assert uid == 32110 + int(role[-1]) and pwd.getpwuid(uid).pw_name == "fhish-" + role
        assert (own/"keys/shares.sealed").stat().st_uid == uid
        assert (own/"keys").stat().st_mode & 0o077 == 0
    assert check("{{.HostConfig.Memory}}") == check("{{.HostConfig.MemorySwap}}")
    assert check("{{.State.Health.Status}}") == "healthy"
    item = {"role":role,"healthy":True,"hostUid":uid,"roleOnlySecretMounts":True,"writableMounts":["data"],"swapDisabled":True}
    if role != "coprocessor":
        item.update(json.loads(run("docker","exec",cid,"node","scripts/privacy/custody-node.mjs","diana",role,"/repo/.data/diana","--isolated")))
        item["rejectedSiblingEnvelopes"] = []
        for sibling in [r for r in roles[1:] if r != role]:
            envelope = (base / "state" / sibling / "keys/shares.sealed").read_bytes()
            result = subprocess.check_output(["docker","exec","-i",cid,"node","scripts/privacy/custody-node.mjs","diana",role,"/repo/.data/diana","--reject-sibling",sibling], input=envelope)
            assert json.loads(result) == {"role":role,"rejected":sibling}
            item["rejectedSiblingEnvelopes"].append(sibling)
    report["roles"].append(item)
assert len(namespaces) == len(roles)
assert len({r["kemPublicKeyHash"] for r in report["roles"][1:]}) == 3
public_files = ["key_set.json","public_key.bin","server_key.bin"]
if "inputCrsHash" in json.loads((base/"diana.json").read_text()):
    public_files.append("crs.bin")
assert sorted(p.name for p in (base/"state/public").iterdir()) == sorted(public_files)
legacy = [str(p.relative_to(base)) for p in base.rglob("*") if p.name.endswith("shares.json") or p.name == "client_key.bin"]
assert legacy == []
report.update(mountNamespaces=len(namespaces), plaintextOrClientKeyFiles=legacy, physicalHosts=1, independentOperators=1)
print(json.dumps(report,indent=2))
