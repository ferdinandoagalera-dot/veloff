#!/usr/bin/env bash
# Deploy do VELOFF a partir do Linux: mesmos passos do deploy.ps1.
#
# Uso:
#   ./deploy.sh            # envia para o servidor e reinicia o veloff.service
#   ./deploy.sh --dry-run  # monta o pacote e mostra o que iria, sem acessar o servidor
#
# Servidor e pasta vêm do .env.deploy. A entrada é por chave SSH: ~/.ssh/veloff_deploy
# (ou outra, em DEPLOY_KEY).
set -euo pipefail
cd "$(dirname "$0")"

cfg() {
  local value
  value=$(sed -n "s/^$1=//p" .env.deploy | tr -d '\r')
  [ -n "$value" ] || { echo "Variável $1 ausente em .env.deploy" >&2; return 1; }
  printf '%s' "$value"
}
host=$(cfg DEPLOY_HOST)
port=$(cfg DEPLOY_PORT)
user=$(cfg DEPLOY_USER)
dir=$(cfg DEPLOY_PATH)
key=${DEPLOY_KEY:-$HOME/.ssh/veloff_deploy}

items=(
  .htaccess index.html styles.css app.js admin.html admin.js
  live.html live.js live.css sw.js manifest.webmanifest
  js icons vendor fonts server server.js package.json README.md site demo
)

if compgen -G 'site/assets/gif/*.gif' >/dev/null; then
  echo 'Há GIFs novos em site/assets/gif: converta antes com gen-scenarios.ps1.' >&2
  exit 1
fi

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/site-root"
cp -r -- "${items[@]}" "$stage/site-root/"

# build.json (versão) e history.json (histórico), no mesmo formato do gen-build-info.ps1.
node - "$stage/site-root" <<'NODE'
const { execFileSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const out = process.argv[2];
const records = git('log', '--date=iso-strict', '--pretty=format:%h%x1f%ad%x1f%s%x1f%b%x1e')
  .split('\x1e').map((r) => r.trim()).filter(Boolean);
const history = records.map((record, i) => {
  const [hash, date = '', subject = '', body = ''] = record.split('\x1f').map((s) => s.trim());
  return { version: records.length - i, hash, date, subject, body };
});
const two = (n) => String(n).padStart(2, '0');
const now = new Date();
const build = {
  version: records.length,
  commit: git('rev-parse', '--short', 'HEAD').trim(),
  uncommitted: Boolean(git('status', '--porcelain').trim()),
  deployedAt: `${two(now.getDate())}/${two(now.getMonth() + 1)}/${now.getFullYear()} ${two(now.getHours())}:${two(now.getMinutes())}`,
};
writeFileSync(`${out}/build.json`, JSON.stringify(build, null, 2));
writeFileSync(`${out}/history.json`, JSON.stringify(history, null, 2));
console.log(`Versão ${build.version} (${build.commit})`);
NODE

archive="$stage/veloff.tar.gz"
# Dono e permissões fixos: as desta máquina (777) não podem ir para o servidor.
tar -C "$stage/site-root" --owner=0 --group=0 --mode='u=rwX,go=rX' -czf "$archive" .
echo "Pacote: $(du -h "$archive" | cut -f1) para $dir"
if [ "${1:-}" = --dry-run ]; then
  tar -tzf "$archive" | cut -d/ -f2 | sort -u | tr '\n' ' '
  echo
  exit 0
fi

# curve25519-sha256: o servidor ainda não tem os métodos pós-quânticos exigidos por algumas distribuições.
opts=(-o BatchMode=yes -o ConnectTimeout=15 -o IdentitiesOnly=yes -o KexAlgorithms=+curve25519-sha256 -i "$key")
remote="/tmp/veloff-deploy-$(date +%s)-$$.tar.gz"
ssh "${opts[@]}" -p "$port" "$user@$host" "mkdir -p '$dir'"
scp "${opts[@]}" -P "$port" "$archive" "$user@$host:$remote"
ssh "${opts[@]}" -p "$port" "$user@$host" \
  "tar -xzf '$remote' -C '$dir' && rm -f '$remote' && systemctl restart veloff.service && systemctl is-active veloff.service"
echo "Deploy concluído em $dir"
