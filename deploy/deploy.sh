#!/usr/bin/env bash
# Pull main and restart. Run on EC2 as ubuntu: bash /srv/mediatsiya/deploy/deploy.sh
set -euo pipefail
cd /srv/mediatsiya
git pull --ff-only
cd backend
set -a; . /etc/mediatsiya.env; set +a  # manage.py needs DJANGO_SECRET_KEY too
.venv/bin/pip install -q -r requirements.txt
.venv/bin/python manage.py migrate --noinput
.venv/bin/python manage.py collectstatic --noinput -v0
sudo systemctl restart mediatsiya
sleep 3
curl -fsS localhost:8000/api/health && echo

# The site itself, on servers that host it (setup.sh installs only the backend).
if systemctl cat mediatsiya-web >/dev/null 2>&1; then
  cd ../web
  npm install --no-save --no-audit --no-fund  # --no-save: a rewritten package-lock.json would block the next git pull
  rm -rf ~/next-prev
  [ ! -d .next ] || cp -a .next ~/next-prev
  # without "live" the build silently answers from mock data
  if ! NEXT_PUBLIC_API_MODE=live npm run build; then
    [ ! -d ~/next-prev ] || { rm -rf .next && cp -a ~/next-prev .next; }
    echo "WEB BUILD FAILED: the previous site is kept" >&2
    exit 1
  fi
  sudo systemctl restart mediatsiya-web
  sleep 5
  curl -fsS -o /dev/null localhost:3000/ && echo "web ok"
fi
