#!/bin/bash
# ============================================================
# Job du Jour — installation sur VM Oracle Cloud (Ubuntu)
# Usage : copier le projet sur la VM puis : bash setup-vm.sh
# ============================================================
set -e

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_NAME="jobdujour"
SERVICE_USER="$(whoami)"
PORT=3001

echo "==> Installation de Node.js 22..."
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
else
  echo "Node $(node -v) déjà installé."
fi

echo "==> Installation des dépendances..."
cd "$APP_DIR"
npm install

echo "==> Création de la configuration de production..."
JWT_SECRET=$(openssl rand -hex 32)
cat > "$APP_DIR/.env.production" <<EOF
NODE_ENV=production
PORT=$PORT
JWT_SECRET=$JWT_SECRET
CORS_ORIGIN=https://jobdujour.vercel.app
DB_PATH=$APP_DIR/database.sqlite
PAIEMENT_MODE=simulation
WHATSAPP_MODE=simulation
EOF
chmod 600 "$APP_DIR/.env.production"

echo "==> Création du service systemd..."
sudo tee /etc/systemd/system/$APP_NAME.service > /dev/null <<EOF
[Unit]
Description=Job du Jour — API backend
After=network.target

[Service]
Type=simple
User=$SERVICE_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$APP_DIR/.env.production
ExecStart=$(command -v node) server/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now $APP_NAME

echo "==> Ouverture du port $PORT dans le pare-feu local..."
sudo iptables -C INPUT -p tcp --dport $PORT -j ACCEPT 2>/dev/null || \
  sudo iptables -I INPUT -p tcp --dport $PORT -j ACCEPT
sudo netfilter-persistent save 2>/dev/null || true

echo ""
echo "============================================================"
echo "  ✅ Job du Jour installé et démarré !"
echo "  API locale : http://localhost:$PORT/api/health"
echo ""
echo "  IP publique de la VM :"
IP=$(curl -s -4 -m 10 ifconfig.me || hostname -I | awk '{print $1}')
echo "  → http://$IP:$PORT"
echo ""
echo "  ⚠️  N'OUBLIE PAS : ouvrir le port $PORT dans la console"
echo "  Oracle Cloud → ton instance → Subnet → Security List →"
echo "  Add Ingress Rules → TCP $PORT depuis 0.0.0.0/0"
echo "============================================================"
