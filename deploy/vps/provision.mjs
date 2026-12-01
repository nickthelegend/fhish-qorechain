// Install the original Diana checkpoint once. Transfer the exact files for each service directly over SSH.
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { accountKeys } from "../../packages/node/src/deploy.mjs";
import { clients, loadDeployment, ROOT } from "../../packages/node/src/lib.mjs";
const host = "root@201.18.198.162", root = "/opt/hk/fhish", state = ".data/diana";
const sshArgs = ["-i",path.join(os.homedir(),".ssh/hackathon_vps"),"-o","IdentitiesOnly=yes","-o","BatchMode=yes","-o","StrictHostKeyChecking=yes"];
process.chdir(ROOT);
const ssh = (command, input) => execFileSync("ssh", [...sshArgs, host, command], { input, stdio:["pipe","ignore","inherit"] });
const sync = (source, dest) => execFileSync("rsync", ["-rt", "-e", "ssh " + sshArgs.join(" "), ...source, host + ":" + root + "/state/" + dest + "/"], {stdio:"inherit"});
const keys = accountKeys("diana"), manifest = loadDeployment("diana");
const roles = ["coprocessor","node0","node1","node2"];
for (const role of roles) {
  if (clients("diana",keys[role]).account.address.toLowerCase() !== manifest.roles[role].toLowerCase()) throw Error("Wrong signer for " + role);
}
// A completed live checkpoint must never be replaced by an older workstation copy.
ssh(`cd ${root} && test ! -e state/.provisioned && test -z "$(docker ps -q --filter label=com.docker.compose.project=fhish --filter label=com.docker.compose.service=coprocessor)" && install -d -m 700 state state/public`);
const publicFiles = ["key_set.json","server_key.bin","public_key.bin"];
if (manifest.inputCrsHash) publicFiles.push("crs.bin");
sync(publicFiles.map(n => state + "/keys/tfhe/" + n),"public");
for (const role of roles) {
  const dir = root + "/state/" + role;
  ssh(`install -d -m 700 ${dir} ${dir}/data ${dir}/keys && umask 077 && cat > ${dir}/signer`, keys[role]);
  if (role === "coprocessor") {
    sync([state + "/keys/coprocessor.mldsa.seed"], role);
    sync([state + "/coprocessor/state.json",state + "/coprocessor/ct"],role + "/data");
  } else {
    sync(["shares.sealed","kem.seed","mldsa.seed"].map(n => state + "/keys/" + role + "/" + n),role + "/keys");
  }
  ssh(`chown -R 1000:1000 ${dir} && chmod 400 ${dir}/signer && find ${dir}/keys -type f -exec chmod 400 {} +`);
}
ssh(`cd ${root} && chown -R 1000:1000 state/public && chmod 700 state/public && touch state/.provisioned`);
console.log("Provisioned four Diana roles and the ciphertext checkpoint.");
