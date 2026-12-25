#!/bin/sh
# runs on the server, in the folder with compose.prod.yaml and .env.prod: DEPLOY_IMAGE_TAG=sha-1234567 sh deploy.sh
set -eu
: "${DEPLOY_IMAGE_TAG:?}"
[ -f .env.prod ] || { echo ".env.prod is missing" >&2; exit 1; }
# a variable from the shell wins over the env file, so an old tag there cannot come back
export DEPLOY_IMAGE_TAG
compose() { docker compose --env-file .env.prod -f compose.prod.yaml "$@"; }

previous=$(cat .deployed-tag 2>/dev/null || true)
# migrations only add to the schema, so the previous version still runs on the new one
trap 'code=$?; if [ "$code" -ne 0 ] && [ -n "$previous" ]; then echo "deploy of $DEPLOY_IMAGE_TAG failed; go back with: DEPLOY_IMAGE_TAG=$previous sh deploy.sh" >&2; fi' EXIT

compose pull --quiet
compose up -d --wait postgres
# must succeed before the new version takes traffic
compose run --rm setup
compose up -d --force-recreate --no-deps --wait --wait-timeout 180 web worker

for service in web worker; do
  image=$(docker inspect --format '{{.Config.Image}}' "$(compose ps -q "$service")")
  case "$image" in *":$DEPLOY_IMAGE_TAG") echo "$service runs $image" ;; *) echo "$service still runs $image" >&2; exit 1 ;; esac
done
echo "$DEPLOY_IMAGE_TAG" > .deployed-tag
