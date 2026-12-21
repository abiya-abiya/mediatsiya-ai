"""The mediation procedure under the Law "On Mediation": the written procedure agreement (Art. 19, 20), its term
(Art. 23), and how a mediation ends without an agreement (Art. 7, 11, 24, 28).

The agreement text is a fixed template, not AI output: the respondent sees exactly this text before confirming.
"""

from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .models import COMMISSION_RATE, Case, CaseStatus, DisputeType, Payout

TERM_DAYS = 30  # Art. 23: the procedure should end within 30 days; the parties may extend it once by up to 30 days
LANG_NAME = {
    "uz": "oʻzbek", "ru": "rus", "en": "ingliz", "kaa": "qoraqalpoq", "tr": "turk", "tg": "tojik", "kk": "qozoq",
    "ky": "qirgʻiz", "tk": "turkman",
}
LAPSE_DAYS = 7  # the second share must come within 7 days, or the procedure agreement is not made (docs 02, "Toʻlov qoidalari")
MODES = {
    "online": "onlayn: Murosa platformasidagi maxfiy suhbat va video aloqa orqali",
    "ofis": "yuzma-yuz, mediator ofisida",
    "aralash": "onlayn yoki mediator ofisida; har bir uchrashuvning shaklini mediator taklif qiladi, taraf qabul qiladi",
}
SIGNINGS = {
    "birga": "taraflar mediator ofisida birga yigʻilib, kelishuvning qogʻoz nusxasini imzolaydi",
    "alohida": "har bir taraf kelishuvning PDF nusxasini chop etib alohida imzolaydi va mediatorga yuboradi",
}
TERMINATED_LABEL = {
    "claimant": "Murojaatchi mediatsiyani tugatdi",
    "respondent": "Ikkinchi tomon mediatsiyani tugatdi",
    "mediator": "Mediator: kelishuvga erishish imkoni yoʻq, mediatsiya tugatildi",
    "expired": "Mediatsiya muddati oʻtdi, mediatsiya tugatildi",
}


def default_language(mediator) -> str:
    return "uz" if "uz" in mediator.languages else (mediator.languages or ["uz"])[0]


def _date(dt) -> str:
    return timezone.localtime(dt).strftime("%d.%m.%Y")


def _som(n: int) -> str:
    return f"{n:,}".replace(",", " ") + " soʻm"


def terms(case: Case, mediator, language: str, start) -> dict:
    """The procedure agreement for `case` with `mediator`, starting at `start`. Before the mediator quotes,
    the catalog price stands in as a starting price."""
    quoted = case.fee_uzs is not None
    fee = case.fee_uzs if quoted else mediator.price_uzs
    c_share, r_share = case.shares() if quoted else (fee - fee // 2, fee // 2)
    mode = case.meeting_mode or "aralash"
    signing = case.signing or "alohida"
    deadline = start + timedelta(days=TERM_DAYS)
    subject = (case.classification or {}).get("summary") or case.description
    amount = f", {_som(case.amount_uzs)}" if case.amount_uzs else ""
    if not quoted:
        money = (f"Mediator haqi: katalogdagi boshlangʻich narx {_som(fee)}. Yakuniy narxni mediator ishni olgach aytadi; u, ulushlar va "
                 "pul qaytarish sharti shu bandga yoziladi va taraflar ularni alohida qabul qiladi (28-modda).")
    elif fee == 0:
        money = "Mediatsiya tekin oʻtkaziladi (28-modda): taraflar mediatorga haq toʻlamaydi."
    else:
        split = "teng ulushda" if c_share - r_share in (0, 1) else "oʻzaro kelishilgan ulushda"
        money = (f"Mediator haqi {_som(fee)}: butun mediatsiya jarayoni uchun, natijadan qatʼi nazar. Taraflar {split} toʻlaydi: murojaatchi "
                 f"{_som(c_share)}, ikkinchi tomon {_som(r_share)} (28-modda). Har bir taraf shu kelishuvni qabul qilib, oʻz ulushini toʻlaydi; "
                 f"pul Murosa platformasi hisobida saqlanadi. Ikkinchi ulush {LAPSE_DAYS} kun ichida toʻlanmasa, kelishuv tuzilmagan hisoblanadi va "
                 f"toʻlangan ulush qaytariladi. Mediatsiya tugagach (mediativ kelishuv bilan yoki kelishuvsiz, taraf voz kechsa yoki muddat oʻtsa) "
                 f"{round(COMMISSION_RATE * 100)} % platforma xizmat haqi ushlab qolinib, qolgani mediatorga oʻtkaziladi. Pul faqat mediator "
                 "mediatsiyadan voz kechsa toʻliq qaytariladi (28-modda).")
    clauses = [
        ("1. Taraflar", f"Murojaatchi: {case.claimant_name()}. Ikkinchi tomon: {case.respondent_name or '—'}. Taraflar mediatsiyada shaxsan yoki vakili orqali ishtirok etadi (10-modda)."),
        ("2. Nizo predmeti", f"{DisputeType(case.dispute_type).label}{amount}: {subject[:400]}"),
        ("3. Mediator", f"{mediator.name}, Adliya vazirligi Mediatorlar reyestri № {mediator.registry_no}. Mediator mustaqil va xolis; mustaqilligiga taʼsir qiluvchi holat yuzaga kelsa, bu haqda taraflarga aytadi va mediatsiyadan voz kechadi (9, 13-moddalar)."),
        ("4. Tartib-taomil tartibi", "Mediator taraflar bilan birgalikda va har biri bilan alohida uchrashuvlar oʻtkazadi, ogʻzaki va yozma tavsiyalar beradi (13-modda). Muloqot Murosa platformasidagi maxfiy suhbat va uchrashuvlar orqali olib boriladi. Yarashishga majburlash taqiqlanadi (7-modda)."),
        ("5. Til, joy va uchrashuv shakli", f"Mediatsiya {LANG_NAME.get(language, language)} tilida oʻtkaziladi. Uchrashuvlar shakli: {MODES[mode]}. Mediator manzili: {mediator.address or 'kelishiladi'}. Har bir uchrashuv taraf uni qabul qilgandagina belgilanadi."),
        ("6. Sana va muddat", f"Mediatsiya {_date(start)} kuni, ushbu kelishuv tuzilgan kundan boshlanadi (19-modda) va {_date(deadline)} gacha ({TERM_DAYS} kun) tugallanishi kerak. Taraflarning oʻzaro roziligi bilan muddat bir marta {TERM_DAYS} kungacha uzaytirilishi mumkin; muddat oʻtsa, mediatsiya tugatiladi (23, 24-moddalar). Mediatsiya davomida daʼvo muddatining oʻtishi toʻxtatib turiladi (21-modda)."),
        ("7. Taraflarning huquqlari", "Har bir taraf mediatordan va mediatsiyaning istalgan bosqichida unda ishtirok etishdan voz kechishga haqli (7, 11-moddalar); bunda toʻlangan haq 9-band boʻyicha hisob-kitob qilinadi. Mediativ kelishuvga erishilsa, u majburiy kuchga ega, ixtiyoriy bajarilmasa sudga murojaat qilinadi (29, 29¹-moddalar)."),
        ("8. Maxfiylik", "Mediatsiya davomida maʼlum boʻlgan maʼlumotlar uni bergan tarafning yozma roziligisiz oshkor qilinmaydi. Mediator bir tarafdan olgan maʼlumotni ikkinchi tarafga faqat uning roziligi bilan aytadi (6, 26, 27-moddalar)."),
        ("9. Xarajatlar", money),
        ("10. Kelishuvni imzolash", f"Mediativ kelishuv yozma shaklda tuziladi: {SIGNINGS[signing]}. Mediator kelishuvni tasdiqlab, imzolangan nusxani platformaga yuklagach, kelishuv tuzilgan hisoblanadi (29-modda). Notarial tasdiq talab qilinmaydi."),
    ]
    return {
        "title": f"Mediatsiya tartib-taomilini amalga oshirish toʻgʻrisidagi kelishuv № {case.code}",
        "language": language,
        "started_at": start.isoformat(),
        "deadline": deadline.isoformat(),
        "clauses": [{"title": t, "body": b} for t, b in clauses],
        "note": "Taraflar ushbu kelishuvni platformada elektron tarzda qabul qilgan va oʻz ulushini toʻlagan (tekin mediatsiyada — qabul qilgan) kundan u tuzilgan hisoblanadi (19, 20-moddalar).",
    }


def preview(case: Case) -> dict | None:
    """The terms a party is asked to accept: the respondent when confirming the proposed mediator (catalog price),
    both parties once the mediator quoted (start = now, indicative)."""
    if case.status == CaseStatus.ACCEPTED and case.mediator and case.quoted_at:
        m = case.mediator
    elif case.proposed_mediator:
        m = case.proposed_mediator
    else:
        return None
    return {**terms(case, m, case.proposed_language or default_language(m), timezone.now()), "draft": True}


def clear_procedure(case: Case):
    case.procedure, case.procedure_deadline = None, None
    case.extension_requested_by, case.extended = "", False


def clear_quote(case: Case):
    case.fee_uzs = case.quoted_at = case.claimant_share_uzs = None
    case.meeting_mode = case.signing = ""
    case.claimant_accepted_at = case.respondent_accepted_at = None


def settle(case: Case, refund: bool, reason: str) -> None:
    """Art. 28: what the parties paid into escrow goes back only when the mediator withdraws or the procedure
    agreement was never made; otherwise it goes to the mediator, minus the platform commission. Caller saves `case`."""
    from .views import add_event

    if not (case.claimant_paid_at or case.respondent_paid_at):
        return
    if refund:
        case.claimant_paid_at = case.respondent_paid_at = None
        add_event(case, "refunded")
        return
    c_share, r_share = case.shares()
    paid = (c_share if case.claimant_paid_at else 0) + (r_share if case.respondent_paid_at else 0)
    commission = round(paid * COMMISSION_RATE)
    # shortcut: one payout per (case, mediator); the same mediator chosen again after a drop is not paid twice. Key it by
    # a mediator_assignment row (docs 05) when assignments get their own table.
    Payout.objects.get_or_create(case=case, mediator_id=case.mediator_id,
                                 defaults={"amount_uzs": paid - commission, "commission_uzs": commission, "reason": reason})
    add_event(case, "paid_out")


def terminate(case: Case, by: str, reason: str = "") -> None:
    """Art. 7, 24: end the mediation without an agreement. Money: clause 9 of the procedure agreement."""
    from .views import add_event

    with transaction.atomic():
        started = case.status == CaseStatus.SCHEDULED
        case.proposed_mediator, case.proposed_session_at, case.proposed_language = None, None, ""
        case.extension_requested_by = ""
        case.termination_reason = reason[:300]
        case.status = CaseStatus.TERMINATED
        case.save()
        add_event(case, f"terminated_{by}")
        settle(case, refund=not started, reason="expired" if by == "expired" else "terminated")
        case.save()


def lapse_if_due(case: Case) -> Case:
    """One share paid, the other not within LAPSE_DAYS: the procedure agreement is not made, the paid share returns."""
    from .views import add_event

    if case.status != CaseStatus.ACCEPTED or not case.quoted_at:
        return case
    paid = [t for t in (case.claimant_paid_at, case.respondent_paid_at) if t]
    if len(paid) == 1 and paid[0] < timezone.now() - timedelta(days=LAPSE_DAYS):
        with transaction.atomic():
            add_event(case, "procedure_lapsed")
            settle(case, refund=True, reason="")
            case.claimant_accepted_at = case.respondent_accepted_at = None
            case.save()
    return case


def expire_if_due(case: Case) -> Case:
    if case.status == CaseStatus.SCHEDULED and case.procedure_deadline and case.procedure_deadline < timezone.now():
        terminate(case, "expired")
    return lapse_if_due(case)


def expire_due() -> None:
    """Lazy stand-in for the hourly cron (docs 04, "Davriy vazifalar")."""
    from django.db.models import Q

    for case in Case.objects.filter(status=CaseStatus.SCHEDULED, procedure_deadline__lt=timezone.now()):
        terminate(case, "expired")
    cutoff = timezone.now() - timedelta(days=LAPSE_DAYS)
    one_paid = Q(claimant_paid_at__lt=cutoff, respondent_paid_at__isnull=True) | Q(respondent_paid_at__lt=cutoff, claimant_paid_at__isnull=True)
    for case in Case.objects.filter(one_paid, status=CaseStatus.ACCEPTED):
        lapse_if_due(case)


def quote(case: Case, data) -> str | None:
    """The mediator takes the case and names the final terms. Returns an error or None."""
    from .views import add_event

    if case.status != CaseStatus.ACCEPTED or not case.mediator_id:
        return "Shartlarni taraflar mediatorni tasdiqlagandan keyin aytish mumkin"
    if case.claimant_paid_at or case.respondent_paid_at:
        return "Taraf toʻlov qilgan: shartlarni endi oʻzgartirib boʻlmaydi"
    try:
        fee = int(data.get("fee_uzs"))
        share = data.get("claimant_share_uzs")
        share = None if share in (None, "") else int(share)
    except (TypeError, ValueError):
        return "Narxni butun soʻmda kiriting"
    if not 0 <= fee <= 50_000_000:
        return "Narx 0 dan 50 mln soʻmgacha boʻlishi mumkin (0 — tekin mediatsiya)"
    if share is not None and not 0 <= share <= fee:
        return "Murojaatchi ulushi 0 va narx oraligʻida boʻlishi kerak"
    if data.get("meeting_mode") not in MODES or data.get("signing") not in SIGNINGS:
        return "Uchrashuv shakli va imzolash usulini tanlang"
    case.fee_uzs, case.quoted_at = fee, timezone.now()
    case.claimant_share_uzs = None if share == fee - fee // 2 else share
    case.meeting_mode, case.signing = data["meeting_mode"], data["signing"]
    case.claimant_accepted_at = case.respondent_accepted_at = None  # changed terms must be accepted again
    with transaction.atomic():
        case.save()
        add_event(case, "quoted")
    return None


def accept_terms(case: Case, party: str) -> str | None:
    """A party accepts the procedure agreement (Art. 19, 20). The mediation starts once both accepted and paid."""
    from .views import add_event

    if case.status != CaseStatus.ACCEPTED or not case.quoted_at:
        return "Mediator hali shartlarni aytmagan"
    field = f"{party}_accepted_at"
    if getattr(case, field):
        return "Siz shartlarni allaqachon qabul qilgansiz"
    with transaction.atomic():
        setattr(case, field, timezone.now())
        case.save()
        add_event(case, f"terms_accepted_{party}")
        maybe_start(case)
    return None


def maybe_start(case: Case) -> None:
    """Both accepted and both paid (or the mediation is free): the procedure agreement is made, the 30 days start."""
    from .views import set_status

    if not (case.claimant_accepted_at and case.respondent_accepted_at):
        return
    if case.fee_uzs and not (case.claimant_paid_at and case.respondent_paid_at):
        return
    m = case.mediator
    case.procedure = terms(case, m, case.proposed_language or default_language(m), timezone.now())
    case.procedure_deadline = timezone.datetime.fromisoformat(case.procedure["deadline"])
    case.extension_requested_by, case.extended, case.proposed_language = "", False, ""
    case.save()
    set_status(case, CaseStatus.SCHEDULED)


def can_terminate(case: Case, by: str) -> bool:
    allowed = {
        "claimant": {CaseStatus.NEW, CaseStatus.INVITED, CaseStatus.ACCEPTED, CaseStatus.SCHEDULED},
        "respondent": {CaseStatus.ACCEPTED, CaseStatus.SCHEDULED},  # before accepting, the respondent simply declines
        "mediator": {CaseStatus.SCHEDULED},
    }
    return case.status in allowed[by]


def extend(case: Case, party: str) -> str | None:
    """Art. 23: one party asks, the other agrees; once, by 30 days, before the term ends. Returns an error or None."""
    from .views import add_event

    if case.status != CaseStatus.SCHEDULED or not case.procedure_deadline:
        return "Muddatni faqat mediatsiya davomida uzaytirish mumkin"
    if case.extended:
        return "Muddat allaqachon bir marta uzaytirilgan"
    if case.extension_requested_by == party:
        return "Siz allaqachon soʻragansiz, ikkinchi tomon roziligi kutilmoqda"
    if case.extension_requested_by:  # the other party asked: this is the mutual consent
        case.procedure_deadline += timedelta(days=TERM_DAYS)
        case.extended, case.extension_requested_by = True, ""
        if case.procedure:
            case.procedure = {**case.procedure, "deadline": case.procedure_deadline.isoformat(), "extended": True}
        case.save()
        add_event(case, "extended")
    else:
        case.extension_requested_by = party
        case.save(update_fields=["extension_requested_by", "updated_at"])
        add_event(case, f"extension_requested_{party}")
    return None
