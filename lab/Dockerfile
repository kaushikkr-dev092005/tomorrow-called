# Local stand-in for the traveller Sprite. A container cannot move its own clock,
# so here the engine falls back to libfaketime. Used for development only.
FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv python3-pip faketime git sudo golang file && rm -rf /var/lib/apt/lists/*
WORKDIR /work
