from django.db import transaction
from django.db.models import F
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.views import role_of
from mediators.models import Mediator

from .models import Case, CaseEvent, CaseStatus, Review
from .procedure import clear_procedure, clear_quote, expire_due, expire_if_due, maybe_start, settle
from .serializers import CaseSerializer

EVENT_LABELS = {
    "created": "Murojaat yaratildi",
    "invited": "Ikkinchi tomonga taklif yuborildi",
    "accepted": "Ikkinchi tomon rozi boʻldi",
    "declined": "Ikkinchi tomon rad etdi",
    "scheduled": "Tartib-taomil kelishuvi tuzildi, mediatsiya boshlandi (30 kun)",
    "mediator_confirmed": "Ikkinchi tomon mediatorni tasdiqladi, mediator shartlarni aytishi kutilmoqda",
    "quoted": "Mediator ishni oldi va narx hamda tartib-taomil shartlarini aytdi",
    "terms_accepted_claimant": "Murojaatchi tartib-taomil kelishuvini qabul qildi",
    "terms_accepted_respondent": "Ikkinchi tomon tartib-taomil kelishuvini qabul qildi",
    "procedure_lapsed": "Ikkinchi ulush 7 kun ichida toʻlanmadi: tartib-taomil kelishuvi tuzilmadi",
    "signed_uploaded": "Mediator imzolangan kelishuv nusxasini yukladi",
    "mediator_proposed": "Murojaatchi mediatorni taklif qildi",
    "mediator_rejected": "Ikkinchi tomon taklif qilingan mediatorni rad etdi",
    "mediator_dropped_claimant": "Murojaatchi mediatordan voz kechdi",
    "mediator_dropped_respondent": "Ikkinchi tomon mediatordan voz kechdi",
    "refunded": "Toʻlangan ulush toʻliq qaytarildi",
    "mediator_dropped_mediator": "Mediator ishdan bosh tortdi (9, 13-moddalar)",
    "terminated_claimant": "Murojaatchi mediatsiyani tugatdi",
    "terminated_respondent": "Ikkinchi tomon mediatsiyani tugatdi",
    "terminated_mediator": "Mediator: kelishuvga erishish imkoni yoʻq, mediatsiya tugatildi",
    "terminated_expired": "Mediatsiya muddati oʻtdi, mediatsiya tugatildi (23, 24-moddalar)",
    "paid_out": "Mediator haqi (platforma xizmat haqi ushlab qolinib) mediatorga oʻtkazildi",
    "extension_requested_claimant": "Murojaatchi muddatni 30 kunga uzaytirishni soʻradi",
    "extension_requested_respondent": "Ikkinchi tomon muddatni 30 kunga uzaytirishni soʻradi",
    "extended": "Taraflar roziligi bilan muddat 30 kunga uzaytirildi (23-modda)",
    "agreed": "Kelishuvga erishildi",
    "closed": "Ish yopildi",
    "paid_claimant": "Murojaatchi mediator haqining ulushini toʻladi",
    "paid_respondent": "Ikkinchi tomon mediator haqining ulushini toʻladi",
    "reviewed": "Murojaatchi mediatorni baholadi",
}
CREATE_FIELDS = [
    "description", "dispute_type", "region", "amount_uzs", "respondent", "classification", "comparison",
    "invite_text", "claimant_position", "on_behalf_of",
]
PATCH_FIELDS = [
    "status", "classification", "comparison", "invite_text", "claimant_position", "brief", "agreement", "region",
    "amount_uzs", "respondent",
]


def add_event(case, kind):
    CaseEvent.objects.create(case=case, kind=kind, label=EVENT_LABELS.get(kind, kind))


def set_status(case, status):
    if case.status != status:
        case.status = status
        agreed = status == CaseStatus.AGREED and not case.agreed_at
        if agreed:
            case.agreed_at = timezone.now()
            if case.mediator_id:
                Mediator.objects.filter(pk=case.mediator_id).update(resolved=F("resolved") + 1)
        case.save()
        add_event(case, status)
        if agreed:
            settle(case, refund=False, reason="agreed")
            case.save()


def visible_cases(user):
    qs = Case.objects.select_related("claimant__profile", "mediator", "proposed_mediator", "review").prefetch_related("events", "payouts")
    role = role_of(user)
    if role == "admin":
        return qs.none()  # positions, brief and agreement text are the parties' (docs 04, "Ruxsatlar"); the panel uses /api/admin/
    if role == "mediator":
        return qs.filter(mediator__user=user)
    return qs.filter(claimant=user)


def next_code():
    year = timezone.localdate().year
    n = Case.objects.count() + 1
    while Case.objects.filter(code=f"MD-{year}-{n:04d}").exists():  # seeded codes may skip numbers
        n += 1
    return f"MD-{year}-{n:04d}"


def pick(data, fields):
    return {k: data[k] for k in fields if k in data}


def invalid(ser):
    """The web client shows only `detail`, so flatten DRF field errors into it (None when valid)."""
    if ser.is_valid():
        return None
    if "on_behalf_of" in ser.errors:
        return Response({"detail": "Vakillik maʼlumotlarini toʻliq va toʻgʻri kiriting"}, status=400)
    return Response({"detail": "Notoʻgʻri maʼlumot: " + ", ".join(ser.errors)}, status=400)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def case_list(request):
    if request.method == "GET":
        expire_due()
        return Response(CaseSerializer(visible_cases(request.user)[:50], many=True).data)
    if len(str(request.data.get("description") or "").strip()) < 20:
        return Response({"detail": "Nizoni batafsilroq yozing"}, status=400)
    ser = CaseSerializer(data=pick(request.data, CREATE_FIELDS))
    if error := invalid(ser):
        return error
    invited = bool(ser.validated_data.get("invite_text", "").strip())
    with transaction.atomic():
        case = ser.save(
            claimant=request.user, code=next_code(), status=CaseStatus.INVITED if invited else CaseStatus.NEW
        )
        add_event(case, "created")
        if invited:
            add_event(case, "invited")
    return Response(CaseSerializer(visible_cases(request.user).get(pk=case.pk)).data, status=201)


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def case_detail(request, pk):
    case = expire_if_due(get_object_or_404(visible_cases(request.user), pk=pk))
    if request.method == "PATCH":
        ser = CaseSerializer(case, data=pick(request.data, PATCH_FIELDS), partial=True)
        if error := invalid(ser):
            return error
        status = ser.validated_data.pop("status", None)
        if status == CaseStatus.AGREED and case.status != CaseStatus.SCHEDULED:
            return Response({"detail": "Kelishuvni faqat mediatsiya davom etayotganda muhrlash mumkin"}, status=400)
        if status == CaseStatus.AGREED:
            from rooms.logic import both_approved  # B: rooms app

            probe = Case(agreement=ser.validated_data.get("agreement", case.agreement))
            probe.pk = case.pk
            if not both_approved(probe):
                return Response({"detail": "Ikkala tomon kelishuv loyihasini tasdiqlamagan"}, status=400)
            # FT-25, Art. 29: the parties sign on paper, the mediator approves and uploads the signed copy
            if not case.documents.filter(kind="signed_agreement").exists():
                return Response({"detail": "Avval taraflar imzolagan kelishuv nusxasini yuklang"}, status=400)
        with transaction.atomic():
            ser.save()
            if status:
                set_status(case, status)
        case = visible_cases(request.user).get(pk=pk)
    return Response(CaseSerializer(case).data)


class BookSerializer(serializers.Serializer):
    mediator_id = serializers.CharField()
    session_at = serializers.DateTimeField()
    language = serializers.CharField(required=False, allow_blank=True)


def available_mediators():
    return Mediator.objects.filter(approved=True, removed_at__isnull=True)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def case_book(request, pk):
    """Art. 8, 22: the claimant only proposes a mediator; the case moves on once the respondent confirms."""
    case = get_object_or_404(Case, pk=pk, claimant=request.user)
    if case.status != CaseStatus.ACCEPTED:
        return Response({"detail": "Mediatorni ikkinchi tomon rozi boʻlgandan keyin taklif qilish mumkin"}, status=400)
    if case.mediator_id:
        return Response({"detail": "Mediator allaqachon tasdiqlangan. Boshqasini tanlash uchun avval undan voz keching"}, status=400)
    ser = BookSerializer(data=request.data)
    if error := invalid(ser):
        return error
    case.proposed_mediator = available_mediators().filter(pk=ser.validated_data["mediator_id"]).first()
    if case.proposed_mediator is None:
        return Response({"detail": "Bu mediator hozir mavjud emas"}, status=404)
    case.proposed_session_at = ser.validated_data["session_at"]
    from .procedure import default_language

    lang = ser.validated_data.get("language") or default_language(case.proposed_mediator)
    if lang not in case.proposed_mediator.languages:
        return Response({"detail": "Mediator bu tilda mediatsiya oʻtkazmaydi"}, status=400)
    case.proposed_language = lang
    with transaction.atomic():
        case.save(update_fields=["proposed_mediator", "proposed_session_at", "proposed_language", "updated_at"])
        add_event(case, "mediator_proposed")
    return Response(CaseSerializer(visible_cases(request.user).get(pk=pk)).data)


def answer_proposal(case, mediator_id, accept):
    """The respondent confirms or rejects the proposed mediator. Confirming hands the case to the mediator, who then
    quotes the final terms; the mediation itself starts with the procedure agreement. Returns an error Response or None."""
    if case.status != CaseStatus.ACCEPTED or not case.proposed_mediator_id:
        return Response({"detail": "Tasdiqlanadigan mediator taklifi yoʻq"}, status=400)
    if mediator_id != case.proposed_mediator_id:  # the claimant changed the proposal meanwhile
        return Response({"detail": "Mediator taklifi oʻzgardi, sahifani yangilang"}, status=409)
    with transaction.atomic():
        if accept:
            m = available_mediators().filter(pk=mediator_id).first()
            if m is None:
                return Response({"detail": "Bu mediator hozir mavjud emas"}, status=400)
            case.mediator, case.session_at = m, case.proposed_session_at
            clear_quote(case)
            clear_procedure(case)
            case.proposed_mediator, case.proposed_session_at = None, None  # proposed_language stays until the start
            case.save()
            add_event(case, "mediator_confirmed")
        else:
            case.proposed_mediator, case.proposed_session_at = None, None
            case.save(update_fields=["proposed_mediator", "proposed_session_at", "updated_at"])
            add_event(case, "mediator_rejected")
    return None


def drop_mediator(case, party):
    """Art. 11: a party may refuse the mediator; Art. 9, 13: the mediator may withdraw. The room is wiped so the next
    mediator cannot read what was said in confidence (Art. 6, 27). Money (Art. 28, clause 9): back to the parties only
    when the mediator withdraws or the procedure agreement was not made yet; otherwise it goes to the mediator."""
    from rooms.models import Approval, Document, Meeting, Message

    if case.status not in (CaseStatus.ACCEPTED, CaseStatus.SCHEDULED) or not case.mediator_id:
        return Response({"detail": "Mediatordan faqat kelishuv imzolanguncha voz kechish mumkin"}, status=400)
    with transaction.atomic():
        settle(case, refund=party == "mediator" or case.status != CaseStatus.SCHEDULED, reason="dropped")
        Message.objects.filter(case=case).delete()
        Meeting.objects.filter(case=case).delete()
        Approval.objects.filter(case=case).delete()
        Document.objects.filter(case=case, kind=Document.Kind.SIGNED).delete()
        case.mediator = case.session_at = None
        case.claimant_paid_at = case.respondent_paid_at = None
        case.brief = case.agreement = None
        clear_quote(case)
        clear_procedure(case)
        case.status = CaseStatus.ACCEPTED  # not set_status: that would log "rozi boʻldi" again
        case.save()
        add_event(case, f"mediator_dropped_{party}")
    return None


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def case_drop_mediator(request, pk):
    case = get_object_or_404(Case, pk=pk, claimant=request.user)
    if error := drop_mediator(case, "claimant"):
        return error
    return Response(CaseSerializer(visible_cases(request.user).get(pk=pk)).data)


class ReviewSerializer(serializers.Serializer):
    stars = serializers.IntegerField(min_value=0, max_value=5)
    comment = serializers.CharField(max_length=500, required=False, allow_blank=True)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def case_review(request, pk):
    case = get_object_or_404(Case.objects.select_related("mediator"), pk=pk, claimant=request.user)
    if case.status not in (CaseStatus.AGREED, CaseStatus.CLOSED) or not case.mediator_id:
        return Response({"detail": "Baho faqat ish yakunlangandan keyin qoʻyiladi"}, status=400)
    if Review.objects.filter(case=case).exists():
        return Response({"detail": "Bu ish uchun baho allaqachon qoʻyilgan"}, status=400)
    ser = ReviewSerializer(data=request.data)
    if error := invalid(ser):
        return error
    stars = ser.validated_data["stars"]
    with transaction.atomic():
        Review.objects.create(case=case, stars=stars, comment=ser.validated_data.get("comment", "").strip())
        m = Mediator.objects.select_for_update().get(pk=case.mediator_id)
        # running average, so seeded ratings (no Review rows) keep their weight
        m.rating = round((m.rating * m.reviews + stars) / (m.reviews + 1), 2)
        m.reviews += 1
        m.save(update_fields=["rating", "reviews"])
        add_event(case, "reviewed")
    return Response(CaseSerializer(visible_cases(request.user).get(pk=pk)).data)


def pay_share(case, party):
    """Demo escrow: marks one party's share as paid. No card data reaches the server. Paying comes after accepting
    the procedure terms; the last payment makes the procedure agreement and starts the mediation."""
    if case.status != CaseStatus.ACCEPTED or not case.fee_uzs:
        return Response({"detail": "Toʻlov mediator shartlarini aytgandan keyin, mediatsiya boshlanguncha qabul qilinadi"}, status=400)
    if not getattr(case, f"{party}_accepted_at"):
        return Response({"detail": "Avval tartib-taomil kelishuvini qabul qiling"}, status=400)
    field = f"{party}_paid_at"
    if getattr(case, field):
        return Response({"detail": "Bu ulush allaqachon toʻlangan"}, status=400)
    with transaction.atomic():
        setattr(case, field, timezone.now())
        case.save(update_fields=[field, "updated_at"])
        add_event(case, f"paid_{party}")
        maybe_start(case)
    return None


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def case_pay(request, pk):
    case = get_object_or_404(Case, pk=pk, claimant=request.user)
    if error := pay_share(case, "claimant"):
        return error
    return Response(CaseSerializer(visible_cases(request.user).get(pk=pk)).data)


def invite_case(token):
    case = Case.objects.select_related("claimant__profile").filter(invite_token=token).first()
    if case is None:
        raise NotFound("Taklif topilmadi yoki muddati oʻtgan")
    return case


@api_view(["GET"])
@authentication_classes([])  # public: the respondent opens it on a phone without an account
def invite_detail(request, token):
    from accounts.phone import masked

    case = invite_case(token)
    return Response({
        "code": case.code,
        "claimant_name": case.claimant_name(),
        "dispute_type": case.dispute_type,
        "amount_uzs": case.amount_uzs,
        "invite_text": case.invite_text,
        "status": case.status,
        "phone_masked": masked(case.respondent_phone),  # an SMS code to this number confirms the answer
    })


@api_view(["POST"])
@authentication_classes([])
def invite_send_code(request, token):
    """Docs 06: accepting needs the link plus an SMS code to the number the claimant gave. Demo: the code is returned."""
    from accounts.phone import masked, send_code

    case = invite_case(token)
    if not case.respondent_phone:
        return Response({"detail": "Ikkinchi tomon telefoni koʻrsatilmagan"}, status=400)
    try:
        code = send_code(case.respondent_phone, "accept_invite")
    except ValueError as e:
        return Response({"detail": str(e)}, status=429)
    return Response({"sent_to": masked(case.respondent_phone), "demo_code": code})


class RespondSerializer(serializers.Serializer):
    accept = serializers.BooleanField()
    position = serializers.JSONField(required=False, allow_null=True)
    code = serializers.CharField(required=False, allow_blank=True)


@api_view(["POST"])
@authentication_classes([])
def invite_respond(request, token):
    from accounts.phone import check_code

    case = invite_case(token)
    ser = RespondSerializer(data=request.data)
    if error := invalid(ser):
        return error
    # Once a mediator is proposed or confirmed (quote, paid shares), a late tap on the old link must not roll the case back.
    open_answer = case.status in (CaseStatus.NEW, CaseStatus.INVITED, CaseStatus.DECLINED) or (
        case.status == CaseStatus.ACCEPTED and not case.mediator_id and not case.proposed_mediator_id
    )
    if open_answer:
        accept = ser.validated_data["accept"]
        if accept and case.status != CaseStatus.ACCEPTED and case.respondent_phone:
            if error := check_code(case.respondent_phone, "accept_invite", ser.validated_data.get("code", "")):
                return Response({"detail": error}, status=400)
        with transaction.atomic():
            case.respondent_position = ser.validated_data.get("position")
            case.save()
            set_status(case, CaseStatus.ACCEPTED if accept else CaseStatus.DECLINED)
    return Response({"status": case.status})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_invites(request):
    """FT-6: invitations addressed to the signed-in user's phone, once the phone is confirmed with an SMS code."""
    from accounts.phone import phone_key

    profile = getattr(request.user, "profile", None)
    key = phone_key(profile.phone if profile else "")
    if len(key) < 9 or not profile.phone_verified_at:
        return Response([])
    rows = Case.objects.select_related("claimant__profile").exclude(claimant=request.user).exclude(respondent_phone="")
    out = []
    for c in rows.order_by("-created_at")[:500]:  # shortcut: phone match in Python; index a normalized column at scale
        if phone_key(c.respondent_phone) == key:
            out.append({"code": c.code, "claimant_name": c.claimant_name(), "dispute_type": c.dispute_type,
                        "status": c.status, "invite_token": c.invite_token, "created_at": c.created_at})
    return Response(out[:20])


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def notifications(request):
    """FT-26: in-site notifications, read from the case history the user may see. POST marks them read."""
    from accounts.models import Profile

    profile, _ = Profile.objects.get_or_create(
        user=request.user, defaults={"full_name": request.user.get_full_name() or request.user.username, "role": role_of(request.user)}
    )
    if request.method == "POST":
        profile.seen_at = timezone.now()
        profile.save(update_fields=["seen_at"])
        return Response({"unread": 0})
    if role_of(request.user) == "admin":
        return Response({"unread": 0, "items": []})  # the operator panel is the admin's inbox
    home = "/mediator/" if role_of(request.user) == "mediator" else "/ishlar/"
    events = CaseEvent.objects.filter(case__in=visible_cases(request.user).values("pk")).select_related("case").order_by("-at")[:20]
    items = [{"case_id": str(e.case_id), "code": e.case.code, "label": e.label, "at": e.at, "href": f"{home}{e.case_id}",
              "unread": not profile.seen_at or e.at > profile.seen_at} for e in events]
    return Response({"unread": sum(i["unread"] for i in items), "items": items})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def payouts(request):
    """FT-14: what reached the mediator's account, case by case (after the platform commission)."""
    from .models import Payout

    rows = Payout.objects.filter(mediator__user=request.user).select_related("case").order_by("-at")
    items = [{"code": p.case.code, "case_id": str(p.case_id), "amount_uzs": p.amount_uzs, "commission_uzs": p.commission_uzs,
              "reason": p.reason, "at": p.at, "paid_at": p.paid_at} for p in rows[:100]]
    paid = sum(p.amount_uzs for p in rows if p.paid_at)
    # total: earned so far; paid: already sent by bank (the operator records it); due: earned, not sent yet
    return Response({"total_uzs": sum(p.amount_uzs for p in rows), "paid_uzs": paid, "due_uzs": sum(p.amount_uzs for p in rows) - paid, "items": items})
