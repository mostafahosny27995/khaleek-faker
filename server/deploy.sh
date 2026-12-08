#!/usr/bin/env bash
# نشر الـ Worker: التوكن في ملف، ومش بيتطبع ولا بيتكتب في أي log
set -euo pipefail
TOKEN_FILE="${1:?path to the token file}"
export CLOUDFLARE_API_TOKEN="$(tr -d '\n\r ' < "$TOKEN_FILE")"
export CLOUDFLARE_ACCOUNT_ID=d3e60c67b74776cfa45819e00c73fcba
cd "$(dirname "$0")"
curl -fsS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" https://api.cloudflare.com/client/v4/user/tokens/verify >/dev/null \
  || { echo "TOKEN_INVALID"; exit 2; }
KV_ID=$(npx --yes wrangler@4 kv namespace list --json 2>/dev/null | jq -r '.[] | select(.title|test("REMINDERS")) | .id' | head -1)
if [ -z "$KV_ID" ]; then
  KV_ID=$(npx --yes wrangler@4 kv namespace create REMINDERS 2>&1 | grep -o 'id = "[a-f0-9]*"' | cut -d'"' -f2)
fi
grep -q 'binding = "REMINDERS"' wrangler.toml || printf '\n[[kv_namespaces]]\nbinding = "REMINDERS"\nid = "%s"\n' "$KV_ID" >> wrangler.toml
node -e "
const fs=require('fs');const f='/tmp/kf-vapid.json';
if(!fs.existsSync(f)){const c=require('crypto');const e=c.createECDH('prime256v1');e.generateKeys();
const b=x=>Buffer.from(x).toString('base64url');
fs.writeFileSync(f,JSON.stringify({publicKey:b(e.getPublicKey()),privateKey:b(e.getPrivateKey())}));}
"
PUB=$(jq -r .publicKey /tmp/kf-vapid.json); PRIV=$(jq -r .privateKey /tmp/kf-vapid.json)
printf '%s' "$PUB" | npx --yes wrangler@4 secret put VAPID_PUBLIC >/dev/null
printf '%s' "$PRIV" | npx --yes wrangler@4 secret put VAPID_PRIVATE >/dev/null
npx --yes wrangler@4 deploy 2>&1 | tail -12
echo "KV_ID=$KV_ID"
