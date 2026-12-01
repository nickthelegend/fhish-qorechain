#!/usr/bin/env bash
# Install only the admission gate on the existing Diana gateway's private bridge.
set -euo pipefail
cd "$(dirname "$0")"
bridge=$(docker network inspect coolify --format '{{(index .IPAM.Config 0).Gateway}}')
[[ $bridge =~ ^10\.[0-9]+\.[0-9]+\.[0-9]+$ ]]
cat >/etc/systemd/system/fhish-input-admission.service <<UNIT
[Unit]
Description=Fhish Diana input scheme admission
After=docker.service
[Service]
DynamicUser=yes
ExecStart=/usr/bin/python3 -I /usr/local/lib/fhish/input-admission.py $bridge 18720
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
MemoryMax=48M
TasksMax=32
Restart=on-failure
[Install]
WantedBy=multi-user.target
UNIT
install -d -m 0755 /usr/local/lib/fhish
install -m 0644 input-admission.py /usr/local/lib/fhish/input-admission.py
systemctl daemon-reload
systemctl enable fhish-input-admission
systemctl restart fhish-input-admission
curl --fail --silent --retry 4 --retry-connrefused -H 'Content-Type: application/json' \
  --data '{"scheme":"fhish-tfhe-zkv2-1"}' "http://$bridge:18720/input" >/dev/null
# Allow only the reverse proxy to reach this private host listener.
proxy=$(docker inspect coolify-proxy --format '{{(index .NetworkSettings.Networks "coolify").IPAddress}}')
[[ $proxy =~ ^10\.[0-9]+\.[0-9]+\.[0-9]+$ ]]
iface=$(ip -o route get "$proxy" | awk '{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1);exit}}')
[[ $iface =~ ^br-[0-9a-f]+$ ]]
ufw allow in on "$iface" proto tcp from "$proxy" to "$bridge" port 18720 comment 'Fhish input admission'
# Traefik watches the dynamic configuration directory and reloads this single route.
config=/data/coolify/proxy/dynamic/fhish-input-admission.yaml
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
cat >"$tmp" <<YAML
http:
  routers:
    fhish-input-admission:
      rule: "Host(\`fhish-api.201-18-198-162.sslip.io\`) && Path(\`/input\`) && Method(\`POST\`)"
      entryPoints: [https]
      tls: {certResolver: letsencrypt}
      priority: 150
      service: hk-fhish@docker
      middlewares: [fhish-input-scheme]
  middlewares:
    fhish-input-scheme:
      forwardAuth:
        address: "http://$bridge:18720/input"
        preserveRequestMethod: true
        forwardBody: true
        maxBodySize: 1048576
        authRequestHeaders: [Content-Type]
YAML
install -m 0644 "$tmp" "$config.next"
mv "$config.next" "$config"
