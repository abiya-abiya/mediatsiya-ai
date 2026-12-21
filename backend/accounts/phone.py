"""SMS codes for confirming a phone (FT-6) and accepting an invitation (docs 06, "Qaysi amalga qanday tasdiq kerak").

shortcut: no SMS provider yet, so `send_code` returns the code and the page shows it as a demo; plug in the provider
in `send_code` and stop returning the code once an SMS contract exists.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .models import PhoneCode

TTL = timedelta(minutes=5)
MAX_ATTEMPTS = 5


def phone_key(phone: str) -> str:
    """"+998 90 123-45-67" and "901234567" match: the last 9 digits."""
    return "".join(ch for ch in str(phone or "") if ch.isdigit())[-9:]


def masked(phone: str) -> str:
    k = phone_key(phone)
    return f"+998 {k[:2]} *** ** {k[-2:]}" if len(k) == 9 else ""


def _hmac(phone: str, purpose: str, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{phone}:{purpose}:{code}".encode(), hashlib.sha256).hexdigest()


def send_code(phone: str, purpose: str) -> str:
    key = phone_key(phone)
    recent = PhoneCode.objects.filter(phone=key, created_at__gt=timezone.now() - timedelta(minutes=10)).count()
    if recent >= 5:  # per-number limit against SMS flooding
        raise ValueError("Juda koʻp urinish. 10 daqiqadan keyin qayta urinib koʻring")
    code = f"{secrets.randbelow(1_000_000):06d}"
    PhoneCode.objects.filter(phone=key, purpose=purpose, used_at__isnull=True).update(used_at=timezone.now())
    PhoneCode.objects.create(phone=key, purpose=purpose, code_hmac=_hmac(key, purpose, code), expires_at=timezone.now() + TTL)
    return code


def check_code(phone: str, purpose: str, code: str) -> str | None:
    """Uses up a matching code. Returns an error text, or None when the code is right."""
    key = phone_key(phone)
    row = PhoneCode.objects.filter(phone=key, purpose=purpose, used_at__isnull=True).order_by("-created_at").first()
    if row is None or row.expires_at < timezone.now():
        return "Kod muddati oʻtgan. Yangi kod soʻrang"
    if row.attempts >= MAX_ATTEMPTS:
        return "Urinishlar tugadi. Yangi kod soʻrang"
    if not hmac.compare_digest(row.code_hmac, _hmac(key, purpose, str(code).strip())):
        row.attempts += 1
        row.save(update_fields=["attempts"])
        return "Kod notoʻgʻri"
    row.used_at = timezone.now()
    row.save(update_fields=["used_at"])
    return None
