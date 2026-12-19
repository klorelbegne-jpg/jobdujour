#!/bin/bash
# Démarre le backend + le tunnel Cloudflare publics pour Job du Jour.
# À lancer après chaque redémarrage du PC :  bash demarrer-stack.sh
#
# Ce script met à jour VITE_API_URL sur Vercel et redéploie automatiquement
# si l'URL du tunnel change — plus aucune intervention manuelle nécessaire.
set -euo pipefail
export PATH="$HOME/.trae/binaries/node/versions/26.14.0/bin:$PATH"
cd "$(dirname "$0")"

# ── 1. Backend API ────────────────────────────────────────────────────────────
if curl -sf -m 3 http://localhost:3001/api/health > /dev/null; then
  echo "✓ API déjà en cours sur le port 3001."
else
  CORS_ORIGIN="https://jobdujour.vercel.app" PORT=3001 \
    nohup node server/index.js > /tmp/jdj-api.log 2>&1 &
  echo "✓ API démarrée (PID $!)"
fi

# ── 2. Tunnel Cloudflare ──────────────────────────────────────────────────────
# Arrêt du tunnel précédent (l'URL allait changer de toute façon).
pkill -9 -f "cloudflared tunnel" 2>/dev/null || true
pkill -9 -f "run-tunnel.sh"      2>/dev/null || true
sleep 1
: > /tmp/cf-tunnel.log

setsid nohup "$HOME/.local/bin/cloudflared" tunnel \
  --protocol http2 --url http://localhost:3001 \
  >> /tmp/cf-tunnel.log 2>&1 < /dev/null &
TUNNEL_PID=$!
echo "✓ Tunnel démarré (PID $TUNNEL_PID) — attente de l'URL…"

# Attend jusqu'à 20 s que cloudflared publie son URL.
API_URL=""
for i in $(seq 1 20); do
  sleep 1
  API_URL=$(grep -oE "https://[a-z0-9-]+\.trycloudflare\.com" /tmp/cf-tunnel.log | tail -1)
  [ -n "$API_URL" ] && break
done

if [ -z "$API_URL" ]; then
  echo "✗ Impossible d'obtenir l'URL du tunnel. Vérifiez /tmp/cf-tunnel.log."
  exit 1
fi
echo ""
echo "=== URL publique de l'API ==="
echo "  $API_URL"
echo ""

# ── 3. Mise à jour Vercel si l'URL a changé ───────────────────────────────────
# Lecture de l'URL précédemment déployée (stockée en cache local).
CACHE_FILE="$HOME/.cache/jdj-last-api-url"
LAST_URL=$(cat "$CACHE_FILE" 2>/dev/null || echo "")

if [ "$API_URL" = "$LAST_URL" ]; then
  echo "✓ URL inchangée — Vercel déjà à jour, pas de redéploiement."
else
  echo "→ Nouvelle URL détectée. Mise à jour de VITE_API_URL sur Vercel…"
  npx vercel env rm VITE_API_URL production -y 2>/dev/null || true
  printf '%s\n' "$API_URL" | npx vercel env add VITE_API_URL production
  echo "→ Redéploiement en production…"
  npx vercel --prod --yes
  mkdir -p "$(dirname "$CACHE_FILE")"
  echo "$API_URL" > "$CACHE_FILE"
  echo "✓ Vercel mis à jour et redéployé."
fi

echo ""
echo "✓ Stack prête."
echo "  Frontend : https://jobdujour.vercel.app"
echo "  API      : $API_URL"
echo ""
echo "Pour relancer le tunnel si cloudflared s'arrête :"
echo "  bash run-tunnel.sh"
