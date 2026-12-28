#!/bin/sh
# Prepares a fresh Ubuntu server, once, as root: setup-server.sh <domain> '<deploy public key>'
# Safe to run again: it keeps an existing .env and with it the world and all secrets.
set -eu
domain="${1:?usage: setup-server.sh <domain> <deploy public key>}"
key="${2:?usage: setup-server.sh <domain> <deploy public key>}"
dir=/opt/orions-frontier

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
# Only what is missing: an upgrade could restart Docker and the services on it.
apt-get install -y -q --no-upgrade git openssl cron
# Leaves a Docker that is already there alone, other services may run on it.
command -v docker >/dev/null || apt-get install -y -q docker.io docker-compose-v2

id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/sh deploy
usermod -aG docker deploy
install -d -o deploy -g deploy "$dir"
[ -d "$dir/.git" ] ||
  su deploy -c "git clone --quiet https://github.com/momoathome/orions-frontier.git $dir"

# The key may only run deploy.sh, with the commit it sends as the argument.
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
printf 'command="%s/deploy/deploy.sh \\"$SSH_ORIGINAL_COMMAND\\"",restrict %s\n' "$dir" "$key" \
  >/home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

if [ ! -f "$dir/.env" ]; then
  vapid="$(docker run --rm node:24-alpine node -e '
    const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const { x, y, d } = privateKey.export({ format: "jwk" });
    const part = (value) => Buffer.from(value, "base64url");
    const open = Buffer.concat([Buffer.from([4]), part(x), part(y)]).toString("base64url");
    console.log("VAPID_PUBLIC_KEY=" + open + "\nVAPID_PRIVATE_KEY=" + d);')"
  (
    umask 077
    sed -e "s/^DOMAIN=.*/DOMAIN=$domain/" \
      -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 32)/" \
      -e "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" \
      -e "s/^WORLD_SEED=.*/WORLD_SEED=$(openssl rand -hex 32)/" \
      -e '/^VAPID_/d' "$dir/.env.production.example" >"$dir/.env.tmp"
    echo "$vapid" >>"$dir/.env.tmp"
  )
  chown deploy:deploy "$dir/.env.tmp"
  mv "$dir/.env.tmp" "$dir/.env"
fi

echo "30 3 * * * $dir/deploy/backup.sh >/dev/null" | crontab -u deploy -

echo
echo "Now set SMTP_URL and MAIL_FROM in $dir/.env, then these GitHub variables:"
echo "DEPLOY_HOST_KEY=$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
