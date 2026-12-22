#!/bin/bash
# Boucle de tunnel Cloudflare : relance cloudflared s'il plante ET met à jour
# Vercel automatiquement si l'URL change.
# Usage normal : lancé par demarrer-stack.sh. Peut aussi être lancé seul.
cd "$(dirname "$0")"
export PATH="$HOME/.trae/binaries/node/versions/26.14.0/bin:$PATH"
CACHE_FILE="$HOME/.cache/jdj-last-api-url"
# Binaire natif Vercel (téléchargé une fois) — évite le téléchargement npx à chaque fois.
VERCEL_BIN=$(ls -t "$HOME"/.cache/com.vercel.cli/native/*/linux-x64/vercel 2>/dev/null | head -1)
[ -z "$VERCEL_BIN" ] && VERCEL_BIN="vercel"

update_vercel() {
  local url="$1"
  # 1) Met à jour VITE_API_URL via l'API REST (fiable, pas de prompt).
  local token proj team env_id
  token=$(python3 -c "import json;print(json.load(open('$HOME/.local/share/com.vercel.cli/auth.json'))['token'])" 2>/dev/null)
  proj=$(python3 -c "import json;print(json.load(open('.vercel/project.json'))['projectId'])" 2>/dev/null)
  team=$(python3 -c "import json;print(json.load(open('.vercel/project.json'))['orgId'])" 2>/dev/null)
  if [ -n "$token" ] && [ -n "$proj" ]; then
    env_id=$(curl -s -m 20 -H "Authorization: Bearer $token" \
      "https://api.vercel.com/v9/projects/$proj/env?teamId=$team" | \
      python3 -c "import json,sys;d=json.load(sys.stdin);print(next((e['id'] for e in d.get('envs',[]) if e['key']=='VITE_API_URL' and 'production' in e.get('target',[])),''))" 2>/dev/null)
    if [ -n "$env_id" ]; then
      # PATCH : met à jour la valeur existante (atomique, pas de suppression).
      curl -s -m 20 -X PATCH -H "Authorization: Bearer $token" -H "Content-Type: application/json" \
        -d "{\"value\":\"$url\"}" \
        "https://api.vercel.com/v9/projects/$proj/env/$env_id?teamId=$team" > /dev/null
    else
      curl -s -m 20 -X POST -H "Authorization: Bearer $token" -H "Content-Type: application/json" \
        -d "{\"key\":\"VITE_API_URL\",\"value\":\"$url\",\"target\":[\"production\"],\"type\":\"encrypted\"}" \
        "https://api.vercel.com/v10/projects/$proj/env?teamId=$team" > /dev/null
    fi
    # Vérifie que la valeur stockée est bien la bonne (endpoint unitaire + decrypt).
    sleep 2
    NEW_ID=$(curl -s -m 20 -H "Authorization: Bearer $token" \
      "https://api.vercel.com/v9/projects/$proj/env?teamId=$team" | \
      python3 -c "import json,sys;d=json.load(sys.stdin);print(next((e['id'] for e in d.get('envs',[]) if e['key']=='VITE_API_URL' and 'production' in e.get('target',[])),''))" 2>/dev/null)
    STORED=$(curl -s -m 20 -H "Authorization: Bearer $token" \
      "https://api.vercel.com/v9/projects/$proj/env/$NEW_ID?teamId=$team&decrypt=true" | \
      python3 -c "import json,sys;print(json.load(sys.stdin).get('value',''))" 2>/dev/null)
    if [ "$STORED" != "$url" ]; then
      echo "ATTENTION: VITE_API_URL stockée='$STORED' au lieu de '$url'" >> /tmp/cf-tunnel.log
      return 1
    fi
  else
    # Repli : CLI interactif
    "$VERCEL_BIN" env rm VITE_API_URL production -y 2>/dev/null || true
    printf '%s\n' "$url" | "$VERCEL_BIN" env add VITE_API_URL production
  fi
  # 2) Redéploie en production.
  "$VERCEL_BIN" --prod --yes
  mkdir -p "$(dirname "$CACHE_FILE")"
  echo "$url" > "$CACHE_FILE"
}

while true; do
  # Efface le log pour que la nouvelle URL soit lisible sans ambiguïté.
  : > /tmp/cf-tunnel.log

  "$HOME/.local/bin/cloudflared" tunnel \
    --protocol http2 --url http://localhost:3001 \
    >> /tmp/cf-tunnel.log 2>&1 &
  CF_PID=$!

  # Attend l'URL (max 20 s).
  NEW_URL=""
  for i in $(seq 1 20); do
    sleep 1
    # Exclut api.trycloudflare.com (endpoint Cloudflare, pas le tunnel).
    NEW_URL=$(grep -oE "https://[a-z0-9-]+\.trycloudflare\.com" /tmp/cf-tunnel.log | grep -v "api\.trycloudflare\.com" | tail -1)
    [ -n "$NEW_URL" ] && break
  done

  if [ -n "$NEW_URL" ]; then
    LAST_URL=$(cat "$CACHE_FILE" 2>/dev/null || echo "")
    if [ "$NEW_URL" != "$LAST_URL" ]; then
      echo "[$(date -Is)] Nouvelle URL tunnel : $NEW_URL — mise à jour Vercel…" >> /tmp/cf-tunnel.log
      (
        if update_vercel "$NEW_URL" >> /tmp/cf-tunnel.log 2>&1; then
          echo "[$(date -Is)] Vercel redéployé avec $NEW_URL" >> /tmp/cf-tunnel.log
        else
          echo "[$(date -Is)] ÉCHEC mise à jour Vercel pour $NEW_URL" >> /tmp/cf-tunnel.log
        fi
      ) &
    fi
  fi

  # Attend que cloudflared se termine.
  wait $CF_PID 2>/dev/null
  echo "[$(date -Is)] cloudflared arrêté, redémarrage dans 5 s…" >> /tmp/cf-tunnel.log
  sleep 5
done
