# nginx edge for tap.tmcltd.com

This host (shared with `agpunjab.tmcltd.com` / the pension portal) fronts every
service with **nginx on :80/:443 + certbot/Let's Encrypt**, not the Caddy edge in
`deploy/edge/Caddyfile`. These files attach TAP to `tap.tmcltd.com` the same way
pension is attached. The API stays on `127.0.0.1:5171`; nginx is the only public
entry point.

Already in place: DNS `tap.tmcltd.com → 138.252.175.95` (same IP as agpunjab), the
console build in `console/dist`, and the API on :5171.

## One-time install (run as root)

```sh
# 1. The API must trust proxy headers from localhost and should NOT be the --reload
#    dev server. Run it with --proxy-headers (so it sees https behind nginx):
#      uvicorn app.main:create_app --factory --host 127.0.0.1 --port 5171 \
#        --proxy-headers --forwarded-allow-ips 127.0.0.1 --no-server-header

# 2. Tell the API its public URL (used for verify/reset/invite links and the
#    tenant OpenAI base_url). Add to backend/.env, then restart the API:
echo 'TAP_PUBLIC_BASE_URL=https://tap.tmcltd.com' >> backend/.env

# 3. Issue the certificate (nginx plugin; needs no tap vhost to exist yet):
certbot certonly --nginx -d tap.tmcltd.com

# 4. Install the snippet and the vhost:
install -m644 deploy/edge/nginx/tap-proxy.conf /etc/nginx/snippets/tap-proxy.conf
install -m644 deploy/edge/nginx/tap.conf       /etc/nginx/conf.d/tap.conf

# 5. Validate (guards the live pension site) and reload:
nginx -t && systemctl reload nginx
```

Certbot renews automatically; nginx reads the cert from
`/etc/letsencrypt/live/tap.tmcltd.com/`.
