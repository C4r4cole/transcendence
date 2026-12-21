#!/bin/sh
set -e

mkdir -p /etc/nginx/certs

SAN="DNS:localhost,IP:127.0.0.1"

if [ -n "${TLS_IP:-}" ]; then
    SAN="$SAN,IP:$TLS_IP"
fi

PREVIOUS_SAN=$(cat /etc/nginx/certs/san.txt 2>/dev/null || true)

if [ ! -f /etc/nginx/certs/localhost.crt ] ||
   [ ! -f /etc/nginx/certs/localhost.key ] ||
   [ "$PREVIOUS_SAN" != "$SAN" ]; then
    openssl req -x509 -newkey rsa:2048 -nodes \
        -keyout /etc/nginx/certs/localhost.key \
        -out /etc/nginx/certs/localhost.crt \
        -days 365 \
        -subj "/CN=localhost" \
        -addext "subjectAltName=$SAN"
    printf '%s\n' "$SAN" > /etc/nginx/certs/san.txt
fi
