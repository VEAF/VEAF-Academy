#!/usr/bin/env bash
# Runs the files of deploy/ behind a real nginx-proxy, with HTTPS and visitors who have public addresses.
# It needs the images `veaf-academy`, `veaf-academy-accounts` and `veaf-academy-voice`. For the CI: it leaves its containers behind.
set -euo pipefail
trap 'echo "FAILED at line $LINENO"; docker compose logs --tail 30 || true; docker logs --tail 30 proxy || true' ERR

sentence=$(sed -n '2s/.*"name":"\([0-9a-f]*\)".*/\1/p' "$(dirname "$0")/../src/audio/sentences.json")
work=$(mktemp -d)
cp -r "$(dirname "$0")/../deploy/." "$work"
cd "$work"
for image in veaf-academy veaf-academy-accounts veaf-academy-voice; do docker tag "$image" "ghcr.io/veaf/$image:check"; done

# The addresses of this network are reserved for documentation: neither private, nor of anybody.
docker network create --subnet 172.30.0.0/24 webproxy
docker network create --subnet 203.0.113.0/24 internet
mkdir certs
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=academy.test -keyout certs/academy.test.key -out certs/academy.test.crt 2> /dev/null
docker run -d --name proxy --network webproxy -v "$work/certs:/etc/nginx/certs:ro" \
    -v /var/run/docker.sock:/tmp/docker.sock:ro nginxproxy/nginx-proxy:alpine
docker network connect --ip 203.0.113.2 internet proxy

site=https://academy.test
# visitor <last number of the address> <arguments of curl>
visitor() {
    local ip="203.0.113.$1"
    shift
    docker run --rm --network internet --ip "$ip" --add-host academy.test:203.0.113.2 curlimages/curl -ksS --max-time 20 "$@"
}
status() { visitor "$@" -o /dev/null -w '%{http_code}'; }
post() {
    local who="$1" path="$2" body="$3"
    shift 3
    status "$who" "$site$path" -H "Origin: $site" -H 'Content-Type: application/json' -d "$body" "$@"
}
expect() {
    echo "$1: $2"
    [ "$2" = "$3" ] || { echo "expected $3"; return 1; }
}

echo '--- The app alone'
printf 'VIRTUAL_HOST=academy.test\nTAG=check\n' > .env
./start.sh
for _ in $(seq 1 40); do [ "$(status 10 "$site/")" = 200 ] && break; sleep 1; done
visitor 10 "$site/" | grep -q 'id="app"'
expect 'session without accounts' "$(status 10 "$site/api/session")" 204
expect 'login without accounts' "$(post 10 /api/login '{}')" 502
expect 'feedback without the service' "$(post 10 /api/feedback '{}')" 502
expect 'voice without the service' "$(status 10 "$site/voice/radio/$sentence.mp3")" 204

echo '--- With the accounts'
echo COMPOSE_PROFILES=accounts,voice >> .env
secret="$(openssl rand -hex 16)"
# With a « $ », as in the advice of accounts.env.dist.
password="\$x$secret"
cat > accounts.env <<END
ACADEMY_ADMIN_NAME=Chef
ACADEMY_ADMIN_PASSWORD='$password'
ACADEMY_DISCORD_CLIENT_ID=1
ACADEMY_DISCORD_CLIENT_SECRET='$secret'
ACADEMY_DISCORD_GUILD_ID=2
ACADEMY_DISCORD_ROLE_IDS=3
ACADEMY_FEEDBACK_WEBHOOK=''
END
docker compose up -d --wait
sleep 11 # nginx keeps « no such name » for 10 s.
expect 'session' "$(status 10 "$site/api/session")" 200
expect 'feedback without a webhook' "$(post 10 /api/feedback '{"kind": "idea", "text": "test"}')" 404
# A flight may come with a remark: it goes through, and the service reads it. Nothing else may be that long.
long=$(printf 'x%.0s' $(seq 1 60000))
expect 'a long remark' "$(post 10 /api/feedback "{\"flight\": \"$long\"}")" 422
expect 'a long login' "$(post 10 /api/login "{\"name\": \"$long\"}")" 413
if docker run --rm --network webproxy curlimages/curl -sS --max-time 5 http://academy-accounts:8000/api/health; then
    echo 'the service must not be on the shared network'; exit 1
fi

login="{\"name\": \"Chef\", \"password\": \"$password\"}"
headers=$(visitor 10 "$site/api/login" -H "Origin: $site" -H 'Content-Type: application/json' -d "$login" -D - -o /dev/null | tr -d '\r')
grep -i '^set-cookie: __Host-academy=.*; HttpOnly;.*Path=/;.*SameSite=lax; Secure$' <<< "$headers" > /dev/null
cookie=$(sed -n 's/^[Ss]et-[Cc]ookie: \(__Host-academy=[^;]*\).*/\1/p' <<< "$headers")
expect 'login from another site' "$(status 10 "$site/api/login" -H 'Origin: http://academy.test' -H 'Content-Type: application/json' -d "$login")" 403
visitor 10 "$site/api/discord/start" -D - -o /dev/null | grep -i '^location: .*redirect_uri=https%3A%2F%2Facademy.test%2Fapi%2Fdiscord%2Fcallback' > /dev/null
echo 'cookie and address of Discord: right'

echo '--- One visitor who guesses is stopped, whatever they write in the headers. The others are not.'
wrong='{"name": "Chef", "password": "wrong"}'
for n in 1 2 3 4 5; do
    expect "guess $n" "$(post 11 /api/login "$wrong" -H "X-Forwarded-For: 198.51.100.$n" -H "X-Real-IP: 198.51.100.$n")" 401
done
expect 'guess 6' "$(post 11 /api/login "$wrong" -H 'X-Forwarded-For: 198.51.100.6')" 429
expect 'guess 7, as a private address' "$(post 11 /api/login "$wrong" -H 'X-Forwarded-For: 198.51.100.7, 10.0.0.1')" 429
expect 'another visitor' "$(post 12 /api/login "$login")" 200
docker compose logs --no-log-prefix academy-web | grep '^203.0.113.11 .*/api/login' > /dev/null
echo 'the log of the app shows the address of the visitor'

echo '--- A visitor whose address does not reach the proxy, such as IPv6 through the gateway of Docker'
# The proxy then sees a private address. Many visitors may share it, but it is the only one to trust.
inside=$(docker inspect --format '{{ .NetworkSettings.Networks.webproxy.IPAddress }}' proxy)
private() {
    docker run --rm --network webproxy --ip 172.30.0.50 --add-host "academy.test:$inside" curlimages/curl -ksS --max-time 20 -o /dev/null \
        -w '%{http_code}' "$site/api/login" -H "Origin: $site" -H 'Content-Type: application/json' -d "$wrong" -H "X-Forwarded-For: $1"
}
for n in 1 2 3 4 5; do expect "guess $n" "$(private "198.51.100.$n")" 401; done
expect 'guess 6' "$(private 198.51.100.6)" 429
if docker compose logs --no-log-prefix academy-web | grep '^198\.51\.100\.' > /dev/null; then
    echo 'the log shows an address written by the visitor'; exit 1
fi

echo '--- One visitor who asks too much is stopped, without holding the others'
crowd=$(visitor 13 -Z --parallel-max 100 "$site/api/session?[1-200]" -o /dev/null -w '%{http_code}\n' | sort | uniq -c)
echo "$crowd"
grep ' 429$' <<< "$crowd" > /dev/null
if grep -v -E ' (200|429)$' <<< "$crowd"; then exit 1; fi
expect 'another visitor' "$(status 14 "$site/api/session")" 200
expect 'the page, for the first one' "$(status 13 "$site/")" 200

echo '--- A copy, put back in a new container'
places() { visitor 10 "$site/api/admin" -H "Cookie: $cookie" -H "X-Academy-Account: 1" | grep -o '"places":[0-9]*'; }
set_places() { status 10 "$site/api/admin/places" -X PUT -H "Origin: $site" -H "Cookie: $cookie" -H "X-Academy-Account: 1" -H 'Content-Type: application/json' -d "{\"places\": $1}"; }
expect 'set 5 places' "$(set_places 5)" 204
copy=$(./backup.sh)
expect 'set 9 places' "$(set_places 9)" 204
head -c 5000 "$copy" > cut.db
if ./restore.sh cut.db; then echo 'a copy that is cut must be refused'; exit 1; fi
expect 'after a copy that is cut' "$(places)" '"places":9'
./restore.sh "$copy"
docker compose up -d --wait
expect 'after the restoration' "$(places)" '"places":5'
docker compose exec -T academy-accounts sh -c 'ls /data/accounts-replaced-*.db'

echo '--- The voice says what is in the list, and nothing else'
heard=$(visitor 15 "$site/voice/radio/$sentence.mp3?v=1" -o /dev/null -w '%{http_code} %{content_type} %{size_download}')
echo "$heard"
[[ "$heard" =~ ^200\ audio/mpeg\ [0-9]{4,}$ ]]
expect 'an unknown sentence' "$(status 15 "$site/voice/radio/0000000000000000.mp3")" 404
expect 'words' "$(status 15 "$site/voice/radio/bonjour.mp3")" 404
visitor 15 "$site/voice/radio/$sentence.mp3" -D - -o /dev/null | grep -i '^cache-control: public, max-age=2592000' > /dev/null
crowd=$(visitor 16 -Z --parallel-max 5 "$site/voice/radio/$sentence.mp3?x=[1-60]" -o /dev/null -w '%{http_code}\n' | sort | uniq -c)
echo "$crowd"
grep ' 429$' <<< "$crowd" > /dev/null
expect 'another visitor' "$(status 17 "$site/voice/radio/$sentence.mp3")" 200
if docker run --rm --network webproxy curlimages/curl -sS --max-time 5 http://academy-voice:8000/voice/health; then
    echo 'the voice must not be on the shared network'; exit 1
fi
docker compose stop academy-voice
sleep 11
expect 'without the voice' "$(status 17 "$site/voice/radio/$sentence.mp3")" 204

echo '--- The service stops: the app goes on'
docker compose stop academy-accounts
expect 'page' "$(status 10 "$site/")" 200
expect 'session' "$(status 10 "$site/api/session")" 204
if ./update.sh; then echo 'an update without a copy of the accounts must stop'; exit 1; fi
