#!/bin/sh
# One run of someone's code. Called as root; the code itself is not root.
#
#   cell.sh <online|offline> <repo> <out> <seconds> <command...>
#
# Offline runs get a throwaway layer over the disk, so every run starts from the
# same files and only the clock differs. They also get no network: a site being
# down, or a certificate expiring somewhere else, must not look like a time bug.
set -eu
net=$1 repo=$2 out=$3 limit=$4; shift 4
user=traveller; home=/home/$user
export TC_REPO="$repo" TC_OUT="$out" TC_LIMIT="$limit" TC_USER="$user" TC_HOME="$home" TC_NET="$net"

inside='
set -eu
if [ "$TC_NET" = offline ]; then
  ip link set lo up
  mkdir -p /run/tc-cell
  mount -t tmpfs -o mode=755 tmpfs /run/tc-cell
  for d in "$TC_REPO" "$TC_HOME"; do
    n=$(echo "$d" | tr / _); mkdir -p "/run/tc-cell/$n/up" "/run/tc-cell/$n/work"
    chown "$TC_USER:" "/run/tc-cell/$n/up"
    mount -t overlay overlay -o "lowerdir=$d,upperdir=/run/tc-cell/$n/up,workdir=/run/tc-cell/$n/work" "$d"
  done
  mount -t tmpfs -o mode=1777 tmpfs /tmp
fi
cd "$TC_REPO"
exec setpriv --reuid "$TC_USER" --regid "$TC_USER" --init-groups --no-new-privs \
  env -i HOME="$TC_HOME" USER="$TC_USER" LANG=C.UTF-8 TZ="${TC_TZ:-UTC}" CI=1 TC_OUT="$TC_OUT" \
    PATH="$TC_REPO/.venv/bin:$TC_REPO/node_modules/.bin:$TC_PATH" PYTHONPATH="$TC_REPORTERS" \
    PYTHONDONTWRITEBYTECODE=1 UV_PYTHON_PREFERENCE=managed UV_LINK_MODE=copy \
    SETUPTOOLS_SCM_PRETEND_VERSION=99.0.0 npm_config_update_notifier=false \
  timeout -k 5 "$TC_LIMIT" "$@"
'
if [ "$net" = offline ]; then
  exec unshare -m -n -p -f --kill-child --mount-proc sh -c "$inside" cell "$@"
fi
exec unshare -m -p -f --kill-child --mount-proc sh -c "$inside" cell "$@"
