#!/usr/bin/env bash
# Mesure les modèles sur le serveur, dans un conteneur à part, sans gêner la production.
#
#   bash bench-serveur.sh                            les modèles par défaut
#   bash bench-serveur.sh whisper-small              ceux-là
#   SANTE_URL=https://… bash bench-serveur.sh        relève aussi le temps de réponse du site
#
# Ce que fait le script :
#  - il ne touche à aucun conteneur, volume ni réseau existant ;
#  - il donne au conteneur 2 processeurs au plus et la priorité la plus basse ;
#  - avant chaque modèle, il vérifie la mémoire et le disque libres, et passe son tour s'il en manque ;
#  - il télécharge les modèles depuis Hugging Face dans ./travail, qu'il efface à la fin.
set -euo pipefail
cd "$(dirname "$0")"
IMAGE=${IMAGE:-python:3.13-slim}
NOM=comms-asr-bench
MODELES=("$@")
[ ${#MODELES[@]} -gt 0 ] || MODELES=(@MODELES@)

# Mémoire donnée au conteneur, en Mo : le pic mesuré sur le PC, avec de la marge
limite() {
  case "$1" in
    whisper-base*) echo 900 ;;
    whisper-small*|canary-180m*) echo 1300 ;;
    whisper-medium*|parakeet-v3*) echo 2800 ;;
    *) echo 3500 ;;
  esac
}

chrono_site() { curl -o /dev/null -s -m 10 -w '%{time_total}' "$SANTE_URL" || echo échec; }

surveille_site() {
  while sleep 2; do echo "$(chrono_site)"; done >> travail/site.log
}

nettoie() {
  [ -z "${VEILLE:-}" ] || kill "$VEILLE" 2>/dev/null || true
  docker rm -f "$NOM" >/dev/null 2>&1 || true
  # Les fichiers du conteneur appartiennent à root : on les efface depuis un conteneur
  docker run --rm -u 0 --entrypoint sh -v "$PWD/travail:/t" "$IMAGE" -c 'rm -rf /t/* /t/.[!.]*' || true
  rmdir travail 2>/dev/null || true
}
trap nettoie EXIT

mkdir -p travail
echo "== Machine =="
grep -m1 'model name' /proc/cpuinfo; echo "processeurs : $(nproc)"
grep -o -w -m1 -E 'avx2|avx512f|avx512_vnni|avx_vnni' /proc/cpuinfo | sort -u | xargs echo "instructions :"
free -m; uptime
[ -z "${SANTE_URL:-}" ] || echo "site, au repos : $(chrono_site) $(chrono_site) $(chrono_site) s"

dans_conteneur() { # mémoire en Mo, commande
  local memoire=$1; shift
  docker run --rm --name "$NOM" -u 0 --cpus 2 --cpu-shares 2 --blkio-weight 10 \
    --memory "${memoire}m" --memory-swap "${memoire}m" --oom-score-adj 1000 \
    -v "$PWD/essai:/essai:ro" -v "$PWD/travail:/travail" \
    -e COMMS_ASR_DATA=/travail -e PYTHONPATH=/travail/lib -e HF_HUB_DISABLE_TELEMETRY=1 \
    -e PYTHONDONTWRITEBYTECODE=1 -w /essai --entrypoint nice "$IMAGE" -n 19 "$@"
}

echo "== Installation =="
dans_conteneur 900 pip install -q --no-cache-dir --root-user-action ignore --target /travail/lib \
  @PAQUETS@
cp -r essai/voix travail/

touch travail/site.log
if [ -n "${SANTE_URL:-}" ]; then surveille_site & VEILLE=$!; fi

for modele in "${MODELES[@]}"; do
  echo "== $modele =="
  besoin=$(limite "$modele")
  libre=$(free -m | awk '/^Mem/ {print $7}')
  disque=$(df -Pm . | awk 'NR==2 {print $4}')
  if [ "$libre" -lt $((besoin + 500)) ]; then
    echo "passé : $libre Mo de mémoire disponible, il en faut $((besoin + 500))"; continue
  fi
  if [ "$disque" -lt 6000 ]; then echo "passé : $disque Mo de disque libre, il en faut 6000"; continue; fi
  dans_conteneur 900 python fetch.py "${modele%+hot}" >/dev/null 2>travail/fetch.log \
    || { echo "téléchargement raté"; tail -3 travail/fetch.log; continue; }
  dans_conteneur "$besoin" python bench.py "$modele" || echo "mesure ratée (mémoire : $besoin Mo)"
  dans_conteneur 300 rm -rf "/travail/models/${modele%+hot}"
done

if [ -n "${SANTE_URL:-}" ]; then
  echo "site, pendant les mesures : $(grep -c . travail/site.log) relevés," \
    "$(grep -c échec travail/site.log || true) échecs, le plus lent $(sort -g travail/site.log | tail -1) s"
fi
