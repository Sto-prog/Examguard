#!/usr/bin/env bash
set -Eeuo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

if ! command -v mkcert >/dev/null 2>&1; then
  echo "mkcert is required to serve ExamGuard over trusted HTTPS on your LAN."
  echo "Install it with: sudo apt install mkcert libnss3-tools"
  exit 1
fi

LAN_IP="$(ip -o -4 addr show scope global 2>/dev/null | awk '
  {
    iface=$2; sub(/@.*/, "", iface);
    split($4, address, "/"); ip=address[1];
    private = (ip ~ /^10\./ || ip ~ /^192\.168\./ || ip ~ /^172\.(1[6-9]|2[0-9]|3[01])\./)
    if (iface ~ /^(wl|wlan|wlp|en|eth)/ && private) { print ip; exit; }
  }')"
if [[ -z "$LAN_IP" ]]; then
  LAN_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i=1;i<=NF;i++) if ($i=="src") {print $(i+1); exit}}')"
fi
if [[ -z "$LAN_IP" ]]; then
  echo "Could not detect a LAN IPv4 address. Connect to Wi-Fi/Ethernet and try again."
  exit 1
fi

mkdir -p certs
mkcert -install
mkcert -key-file certs/examguard-key.pem -cert-file certs/examguard-cert.pem "$LAN_IP" localhost 127.0.0.1 ::1

ENV_FILE="$PROJECT_ROOT/.env.local"
touch "$ENV_FILE"
upsert_env() {
  local key="$1" value="$2"
  if grep -qE "^${key}=" "$ENV_FILE"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

upsert_env VITE_HTTPS_KEY certs/examguard-key.pem
upsert_env VITE_HTTPS_CERT certs/examguard-cert.pem
upsert_env VITE_API_BASE_URL /api
upsert_env VITE_API_PROXY_TARGET http://127.0.0.1:3000
upsert_env VITE_LIVEKIT_PROXY_TARGET ws://127.0.0.1:7880

LIVEKIT_CONFIG="$PROJECT_ROOT/infrastructure/livekit/livekit.yaml"
if [[ ! -f "$LIVEKIT_CONFIG" ]]; then
  echo "LiveKit configuration not found at $LIVEKIT_CONFIG"
  exit 1
fi
if grep -qE '^[[:space:]]*node_ip:' "$LIVEKIT_CONFIG"; then
  sed -i -E "s|^([[:space:]]*node_ip:).*|\1 ${LAN_IP}|" "$LIVEKIT_CONFIG"
else
  echo "node_ip: ${LAN_IP}" >> "$LIVEKIT_CONFIG"
fi

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "Restarting LiveKit with advertised LAN address ${LAN_IP}..."
  if ! docker compose -f infrastructure/docker-compose.yml up -d livekit; then
    echo "Docker Compose could not restart LiveKit automatically. After fixing Docker permissions/service state, run:"
    echo "  docker compose -f infrastructure/docker-compose.yml up -d livekit"
  fi
else
  echo "Docker Compose was not found; restart LiveKit manually after this script."
fi

CA_ROOT="$(mkcert -CAROOT)"
cat <<EOF

ExamGuard LAN HTTPS setup is ready.

Open this address on the laptop and other devices on the same Wi-Fi:
  https://${LAN_IP}:5173

Next steps:
  1. Start the backend:  cd backend && npm run start:dev
  2. Start the frontend: npm run dev
  3. Trust mkcert's root certificate on each other device:
       ${CA_ROOT}/rootCA.pem
     Copy rootCA.pem securely to each device and install/trust it in the OS/browser.
  4. Allow local firewall traffic if UFW is enabled:
       sudo ufw allow 5173/tcp
       sudo ufw allow 7881/tcp
       sudo ufw allow 50000:50100/udp

Keep every device on the same Wi-Fi/LAN. Guest Wi-Fi, AP/client isolation, VPN routing,
or firewall rules can block device-to-device media traffic. Do not expose these
self-hosted development credentials/ports to the public internet.
EOF
