from django.conf import settings
from django.db import models
from django.utils import timezone


class Role(models.TextChoices):
    CLAIMANT = "claimant", "Murojaatchi"
    MEDIATOR = "mediator", "Mediator"
    ADMIN = "admin", "Administrator"


class Profile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    role = models.CharField("Rol", max_length=16, choices=Role.choices, default=Role.CLAIMANT)
    full_name = models.CharField("F.I.Sh.", max_length=120)
    phone = models.CharField("Telefon", max_length=20, blank=True)
    phone_verified_at = models.DateTimeField("Telefon tasdiqlangan", null=True, blank=True)  # SMS code (FT-6)
    # FT-24: separate, revocable consents. Default "now" so demo and admin-made users can work; registration sets them.
    consent_pd_at = models.DateTimeField("Shaxsiy maʼlumotlarga rozilik", null=True, blank=True, default=timezone.now)
    consent_ai_at = models.DateTimeField("AI ishlatilishiga rozilik", null=True, blank=True, default=timezone.now)
    seen_at = models.DateTimeField("Xabarlar oʻqilgan", null=True, blank=True)  # FT-26: in-site notifications

    class Meta:
        verbose_name = "Profil"
        verbose_name_plural = "Profillar"

    def __str__(self):
        return self.full_name


class PhoneCode(models.Model):
    """A one-time SMS code. Only its HMAC is stored; 6 digits, 5 minutes, 5 attempts (docs 04, "Xavfsizlik")."""

    phone = models.CharField(max_length=20)  # the last 9 digits, see accounts.phone.phone_key
    purpose = models.CharField(max_length=20)  # verify_phone | accept_invite
    code_hmac = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)


def split_full_name(full_name: str) -> tuple[str, str]:
    """F.I.Sh. order: "Nuraliyev Ibrohim Bahodir oʻgʻli" -> last "Nuraliyev", first "Ibrohim Bahodir oʻgʻli"."""
    parts = full_name.split()
    if len(parts) < 2:
        return full_name.strip(), ""
    return " ".join(parts[1:])[:150], parts[0][:150]
