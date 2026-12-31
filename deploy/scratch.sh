#!/usr/bin/env bash
# From your machine: makes the computer that runs visitors' own lines of code.
#
# It is a fork of the traveller taken before any project was sent there, with a disk
# that resets whenever it sleeps, no way onto the internet, and no connectors.
#   deploy/scratch.sh <checkpoint of the traveller>
set -euo pipefail
export MSYS_NO_PATHCONV=1
ORG="${FLY_ORG:-personal}"; AHEAD="${TC_AHEAD:-ahead}"; NAME=scratch; CHECKPOINT="$1"
fly sprites fork -o "$ORG" "$AHEAD" --checkpoint "$CHECKPOINT" --name "$NAME" --ephemeral-disk
fly sprites grants create -o "$ORG" here-to-scratch --source here --target "$NAME/rounds" --description 'The public page sends visitors'"'"' lines of code here'
echo '{"rules":[{"domain":"*","action":"deny"}]}' | fly sprites network-policy set -o "$ORG" -s "$NAME" --file - --yes
