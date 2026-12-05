#!/usr/bin/bash
# Called through GNU timeout (4 seconds total). No DNS, credentials or DB access.
set -eu
port=${PORT:-3001}
[[ "$port" =~ ^[0-9]{1,5}$ ]] || exit 1
(( 10#$port >= 1 && 10#$port <= 65535 )) || exit 1
exec 3<>/dev/tcp/127.0.0.1/"$port"
printf 'GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n' >&3
IFS= read -r status <&3
[[ "$status" =~ ^HTTP/1\.[01]\ 2[0-9][0-9]\  ]]
