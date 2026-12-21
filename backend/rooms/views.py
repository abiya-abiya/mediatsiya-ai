"""Room endpoints (contract/api.md, "Rooms"). Mediator and claimant use their token; the respondent uses the invite token."""

from __future__ import annotations

import hashlib
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from accounts.views import role_of
from cases.models import Case
from cases.procedure import accept_terms, can_terminate, expire_if_due, extend, preview, quote, terminate
from cases.serializers import signatories
from mediators.serializers import MediatorSerializer

from .logic import agreement_hash, approvals_state, both_approved, clash
from .models import Approval, Document, Meeting, Message, Party

TZ = ZoneInfo("Asia/Tashkent")  # all people in a case live on Tashkent time
PARTY_LABEL = {"claimant": "murojaatchi", "respondent": "ikkinchi tomon"}


# ---------------- access ----------------


def case_for_user(request, case_id) -> tuple[Case, str]:
    """Returns (case, actor) where actor is "mediator" or "claimant"."""
    case = expire_if_due(get_object_or_404(Case.objects.select_related("claimant__profile", "mediator"), pk=case_id))
    user = request.user
    if case.mediator and case.mediator.user_id == user.id:
        return case, "mediator"
    if case.claimant_id == user.id:
        return case, "claimant"
    if role_of(user) == "admin":
        return case, "mediator"
    raise NotFound("Ish topilmadi")


def case_for_token(token) -> Case:
    case = Case.objects.select_related("claimant__profile", "mediator").filter(invite_token=token).first()
    if case is None:
        raise NotFound("Taklif topilmadi yoki muddati oʻtgan")
    return expire_if_due(case)


def require_active(case):
    """Writes are allowed only while the mediation runs; a terminated case is read-only (Art. 24)."""
    if case.status == "terminated":
        raise PermissionDenied("Mediatsiya tugatilgan")


def require_mediator(case):
    if not case.mediator_id:
        raise PermissionDenied("Mediator hali tayinlanmagan")


def require_started(case):
    """Chat and meetings open with the procedure agreement (Art. 19): after both parties accepted the terms and paid."""
    require_active(case)
    if case.status == "accepted":
        raise PermissionDenied("Suhbat va uchrashuvlar tartib-taomil kelishuvi tuzilgach ochiladi")


# ---------------- json ----------------


def name_of(case, party):
    if party == "claimant":
        return case.claimant_name()
    return case.respondent_name or "Ikkinchi tomon"


def message_json(m: Message):
    return {"id": m.id, "party": m.party, "sender": m.sender, "text": m.text, "at": m.created_at.isoformat()}


def meeting_json(m: Meeting):
    return {
        "id": str(m.id), "party": m.party, "start": m.start.isoformat(), "minutes": m.minutes, "mode": m.mode,
        "place": m.place, "note": m.note, "status": m.status,
    }


def represented_json(case):
    """The represented claimant, without phone or document: the respondent sees this too."""
    b = case.on_behalf_of
    return {"kind": b["kind"], "name": b["name"], "representative": case.account_name()} if b else None


def room_json(case, actor):
    """What the viewer may see. A party sees only its own chat and meetings."""
    parties = ["claimant", "respondent"] if actor == "mediator" else [actor]
    threads = []
    for p in parties:
        msgs = Message.objects.filter(case=case, party=p)
        last = msgs.last()
        unread = msgs.exclude(sender="mediator").filter(read_by_mediator=False).count() if actor == "mediator" else msgs.filter(sender="mediator", read_by_party=False).count()
        threads.append({"party": p, "name": name_of(case, p), "unread": unread, "last": message_json(last) if last else None})
    meetings = Meeting.objects.filter(case=case, party__in=parties).exclude(status=Meeting.Status.CANCELLED)
    return {
        "case_id": str(case.id),
        "code": case.code,
        "status": case.status,
        "viewer": actor,
        "mediator": {"name": case.mediator.name, "registry_no": case.mediator.registry_no} if case.mediator else None,
        "names": {"claimant": name_of(case, "claimant"), "respondent": name_of(case, "respondent")},
        "represented": represented_json(case),
        "threads": threads,
        "meetings": [meeting_json(m) for m in meetings],
        "agreement": case.agreement,
        "agreement_hash": agreement_hash(case.agreement),
        "approvals": approvals_state(case),
        "payment": case.payment(),
        "quote": case.quote(),
        "proposed_mediator": MediatorSerializer(case.proposed_mediator).data if case.proposed_mediator else None,
        "proposed_session_at": case.proposed_session_at,
        "procedure": case.procedure or preview(case),
        "procedure_deadline": case.procedure_deadline,
        "extended": case.extended,
        "extension_requested_by": case.extension_requested_by,
        "termination_reason": case.termination_reason,
        "signatories": signatories(case),
    }


# ---------------- shared handlers ----------------


def handle_messages(request, case, actor, party):
    require_mediator(case)
    if party not in ("claimant", "respondent"):
        return Response({"detail": "Suhbat tanlanmagan"}, status=400)
    if request.method == "POST":
        require_started(case)
        text = str(request.data.get("text", "")).strip()
        if not text:
            return Response({"detail": "Xabar boʻsh"}, status=400)
        if len(text) > 2000:
            return Response({"detail": "Xabar juda uzun"}, status=400)
        m = Message.objects.create(
            case=case, party=party, sender=actor, text=text, read_by_mediator=actor == "mediator", read_by_party=actor != "mediator"
        )
        return Response(message_json(m), status=201)
    qs = Message.objects.filter(case=case, party=party)
    if actor == "mediator":
        qs.exclude(sender="mediator").filter(read_by_mediator=False).update(read_by_mediator=True)
    else:
        qs.filter(sender="mediator", read_by_party=False).update(read_by_party=True)
    return Response([message_json(m) for m in qs])


def handle_answer(request, case, party, meeting_id):
    require_active(case)
    m = get_object_or_404(Meeting, pk=meeting_id, case=case, party=party)
    status = request.data.get("status")
    if status not in (Meeting.Status.ACCEPTED, Meeting.Status.DECLINED):
        return Response({"detail": "Notoʻgʻri javob"}, status=400)
    if m.status != Meeting.Status.PROPOSED:
        return Response({"detail": "Bu uchrashuvga allaqachon javob berilgan"}, status=400)
    m.status = status
    m.save(update_fields=["status"])
    verb = "qabul qildi" if status == Meeting.Status.ACCEPTED else "rad etdi"
    Message.objects.create(case=case, party=party, sender=party, text=f"Uchrashuvni {verb}: {m.start.astimezone(TZ):%d.%m %H:%M}", read_by_party=True)
    return Response(meeting_json(m))


def handle_approve(request, case, party):
    require_active(case)
    if not case.agreement:
        return Response({"detail": "Kelishuv loyihasi hali yoʻq"}, status=400)
    decision = request.data.get("decision")
    if decision not in ("approved", "changes"):
        return Response({"detail": "Notoʻgʻri qaror"}, status=400)
    comment = str(request.data.get("comment", ""))[:500]
    full_name = " ".join(str(request.data.get("full_name", "")).split())[:160]
    address = str(request.data.get("address", "")).strip()[:250]
    behalf = case.on_behalf_of if party == "claimant" else None
    rep_full_name = " ".join(str(request.data.get("rep_full_name", "")).split())[:160] if behalf else ""
    rep_address = str(request.data.get("rep_address", "")).strip()[:250] if behalf else ""
    # Art. 29: surname, first name, patronymic and a residence or postal address of each party; a company has one name
    name_ok = len(full_name) >= 3 if behalf and behalf["kind"] == "company" else len(full_name.split()) >= 3
    if decision == "approved" and (not name_ok or len(address) < 10):
        return Response({"detail": "Familiya, ism, otasining ismi va yashash joyi (pochta manzili) kerak (29-modda)"}, status=400)
    if decision == "approved" and behalf and (len(rep_full_name.split()) < 3 or len(rep_address) < 10):
        return Response({"detail": "Vakilning familiyasi, ismi, otasining ismi va yashash joyi kerak (29-modda)"}, status=400)
    Approval.objects.update_or_create(
        case=case, party=party,
        defaults={"decision": decision, "comment": comment, "agreement_hash": agreement_hash(case.agreement), "at": timezone.now(),
                  "full_name": full_name, "address": address, "rep_full_name": rep_full_name, "rep_address": rep_address},
    )
    text = "Kelishuv loyihasini tasdiqladi." if decision == "approved" else f"Kelishuvga oʻzgartirish soʻradi: {comment or '—'}"
    Message.objects.create(case=case, party=party, sender=party, text=text, read_by_party=True)
    return Response({"approvals": approvals_state(case)})


# ---------------- mediator / claimant ----------------


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def room(request, case_id):
    case, actor = case_for_user(request, case_id)
    return Response(room_json(case, actor))


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def messages(request, case_id):
    case, actor = case_for_user(request, case_id)
    party = (request.query_params.get("party") or request.data.get("party")) if actor == "mediator" else actor
    return handle_messages(request, case, actor, party)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def meetings(request, case_id):
    case, actor = case_for_user(request, case_id)
    if actor != "mediator":
        raise PermissionDenied("Uchrashuvni faqat mediator belgilaydi")
    require_mediator(case)
    require_started(case)
    d = request.data
    party = d.get("party")
    mode = d.get("mode") or "online"
    # FT-11: an online meeting only if the parties chose online in the procedure agreement, an office one only if office
    if case.meeting_mode and case.meeting_mode != "aralash" and mode != case.meeting_mode:
        return Response({"detail": "Tartib-taomil kelishuvida uchrashuv shakli: " + ("faqat onlayn" if case.meeting_mode == "online" else "faqat ofisda")}, status=400)
    start = parse_datetime(str(d.get("start", "")))
    minutes = int(d.get("minutes") or 45)
    if party not in ("claimant", "respondent") or not start:
        return Response({"detail": "Tomon va vaqtni tanlang"}, status=400)
    if timezone.is_naive(start):
        start = timezone.make_aware(start)
    if start < timezone.now():
        return Response({"detail": "Oʻtib ketgan vaqtni tanlab boʻlmaydi"}, status=400)
    if not 15 <= minutes <= 180:
        return Response({"detail": "Davomiylik 15–180 daqiqa boʻlishi kerak"}, status=400)
    other = clash(case, start, start + timedelta(minutes=minutes))
    if other:
        who = PARTY_LABEL[other.party] if other.case_id == case.id else f"boshqa ish ({other.case.code})"
        t = other.start.astimezone(TZ)
        return Response({"detail": f"Bu vaqtda {who} bilan uchrashuv bor ({t:%H:%M}, {other.minutes} daq.). Boshqa vaqt tanlang."}, status=409)
    m = Meeting.objects.create(
        case=case, party=party, start=start, minutes=minutes, mode=mode, place=str(d.get("place", ""))[:200], note=str(d.get("note", ""))[:300]
    )
    Message.objects.create(case=case, party=party, sender="mediator", text=f"Uchrashuv taklif qilindi: {start.astimezone(TZ):%d.%m %H:%M}, {minutes} daqiqa. Iltimos, tasdiqlang.", read_by_mediator=True)
    return Response(meeting_json(m), status=201)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def meeting_action(request, meeting_id):
    m = get_object_or_404(Meeting.objects.select_related("case"), pk=meeting_id)
    case, actor = case_for_user(request, m.case_id)
    if actor == "mediator":
        if request.data.get("status") != Meeting.Status.CANCELLED:
            return Response({"detail": "Mediator faqat bekor qila oladi"}, status=400)
        m.status = Meeting.Status.CANCELLED
        m.save(update_fields=["status"])
        return Response(meeting_json(m))
    return handle_answer(request, case, actor, meeting_id)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def approve(request, case_id):
    case, actor = case_for_user(request, case_id)
    if actor != "claimant":
        raise PermissionDenied("Kelishuvni faqat tomonlar tasdiqlaydi")
    return handle_approve(request, case, "claimant")


# ---------------- respondent (invite token, no account) ----------------


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_room(request, token):
    return Response(room_json(case_for_token(token), "respondent"))


@api_view(["GET", "POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_messages(request, token):
    return handle_messages(request, case_for_token(token), "respondent", "respondent")


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_meeting_answer(request, token, meeting_id):
    return handle_answer(request, case_for_token(token), "respondent", meeting_id)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_approve(request, token):
    return handle_approve(request, case_for_token(token), "respondent")


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_pay(request, token):
    from cases.views import pay_share

    case = case_for_token(token)
    if error := pay_share(case, "respondent"):
        return error
    return Response(room_json(case, "respondent"))


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_mediator(request, token):
    """Respondent: {mediator_id, accept} confirms or rejects the claimant's proposed mediator."""
    from cases.views import answer_proposal

    case = case_for_token(token)
    if error := answer_proposal(case, str(request.data.get("mediator_id", "")), bool(request.data.get("accept"))):
        return error
    return Response(room_json(case_for_token(token), "respondent"))


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_drop_mediator(request, token):
    from cases.views import drop_mediator

    case = case_for_token(token)
    if error := drop_mediator(case, "respondent"):
        return error
    return Response(room_json(case_for_token(token), "respondent"))


# ---------------- Art. 7, 9, 11, 23, 24, 28: ending, refusing, extending ----------------


def handle_terminate(request, case, by):
    if not can_terminate(case, by):
        return Response({"detail": "Bu bosqichda mediatsiyani tugatib boʻlmaydi"}, status=400)
    terminate(case, by, str(request.data.get("reason", "")))
    return None


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def terminate_view(request, case_id):
    """Claimant: withdraws at any stage (Art. 7, 11). Mediator: no agreement is possible (Art. 24)."""
    case, actor = case_for_user(request, case_id)
    if actor == "mediator" and not (case.mediator and case.mediator.user_id == request.user.id):
        raise PermissionDenied("Faqat ishning mediatori")
    if error := handle_terminate(request, case, actor):
        return error
    return Response(room_json(case, actor))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def refuse_view(request, case_id):
    """Art. 9, 13, 28: the mediator declines the case before quoting or withdraws later; the parties get their money
    back in full and choose another mediator."""
    from cases.views import drop_mediator

    case, actor = case_for_user(request, case_id)
    if not (case.mediator and case.mediator.user_id == request.user.id):
        raise PermissionDenied("Faqat ishning mediatori")
    if error := drop_mediator(case, "mediator"):
        return error
    return Response({"ok": True})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def extend_view(request, case_id):
    case, actor = case_for_user(request, case_id)
    if actor != "claimant":
        raise PermissionDenied("Muddatni taraflar uzaytiradi")
    if error := extend(case, "claimant"):
        return Response({"detail": error}, status=400)
    return Response(room_json(case, actor))


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_terminate(request, token):
    case = case_for_token(token)
    if error := handle_terminate(request, case, "respondent"):
        return error
    return Response(room_json(case, "respondent"))


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_extend(request, token):
    case = case_for_token(token)
    if error := extend(case, "respondent"):
        return Response({"detail": error}, status=400)
    return Response(room_json(case, "respondent"))


# ---------------- the steps inside "Rozi": quote, accept the procedure terms ----------------


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def quote_view(request, case_id):
    """Mediator: {fee_uzs, claimant_share_uzs?, meeting_mode, signing}. 0 = free mediation."""
    case, actor = case_for_user(request, case_id)
    if not (case.mediator and case.mediator.user_id == request.user.id):
        raise PermissionDenied("Faqat ishning mediatori")
    if error := quote(case, request.data):
        return Response({"detail": error}, status=400)
    return Response(room_json(case, actor))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def procedure_view(request, case_id):
    case, actor = case_for_user(request, case_id)
    if actor != "claimant":
        raise PermissionDenied("Shartlarni taraflar qabul qiladi")
    if error := accept_terms(case, "claimant"):
        return Response({"detail": error}, status=400)
    return Response(room_json(case, actor))


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_procedure(request, token):
    case = case_for_token(token)
    if error := accept_terms(case, "respondent"):
        return Response({"detail": error}, status=400)
    return Response(room_json(case, "respondent"))


# ---------------- FT-3, FT-25: documents ----------------

MAX_DOC = 5 * 1024 * 1024  # Netlify's proxy cuts bodies at ~6-8 MB
MAGIC = [(b"%PDF-", "application/pdf"), (b"\x89PNG\r\n\x1a\n", "image/png"), (b"\xff\xd8\xff", "image/jpeg")]


def doc_json(d: Document):
    return {"id": d.id, "kind": d.kind, "name": d.original_name, "mime": d.mime, "size": d.size, "uploaded_by": d.uploaded_by,
            "at": d.created_at.isoformat()}


def visible_docs(case, actor):
    """Evidence is confidential like a position: its owner and the mediator see it (Art. 27). The signed agreement: all."""
    qs = Document.objects.filter(case=case)
    return qs if actor == "mediator" else qs.filter(Q(kind=Document.Kind.SIGNED) | Q(uploaded_by=actor))


def handle_documents(request, case, actor):
    from cases.views import add_event

    if request.method == "GET":
        return Response([doc_json(d) for d in visible_docs(case, actor)])
    require_active(case)
    f = request.FILES.get("file")
    if f is None:
        return Response({"detail": "Fayl tanlanmagan"}, status=400)
    if f.size > MAX_DOC:
        return Response({"detail": "Fayl 5 MB dan katta boʻlmasligi kerak"}, status=400)
    head = f.read(8)
    f.seek(0)
    mime = next((m for sig, m in MAGIC if head.startswith(sig)), None)  # by content, not by the name the user gave
    if mime is None:
        return Response({"detail": "Faqat PDF, JPG yoki PNG fayl yuklash mumkin"}, status=400)
    kind = Document.Kind.SIGNED if actor == "mediator" else Document.Kind.EVIDENCE
    # shortcut: the scan is not tied to the agreement version; editing the text afterwards does not void it. Store the
    # agreement hash on the document if mediators start editing after the signing.
    if kind == Document.Kind.SIGNED and (case.status != "scheduled" or not both_approved(case)):
        return Response({"detail": "Imzolangan nusxani ikkala tomon matnni tasdiqlagach yuklang"}, status=400)
    digest = hashlib.sha256()
    for chunk in f.chunks():
        digest.update(chunk)
    f.seek(0)
    d = Document.objects.create(case=case, uploaded_by=actor, kind=kind, file=f, original_name=f.name[:200], mime=mime, size=f.size,
                                sha256=digest.hexdigest())
    if kind == Document.Kind.SIGNED:
        add_event(case, "signed_uploaded")
    return Response(doc_json(d), status=201)


def document_file(case, actor, doc_id):
    d = get_object_or_404(visible_docs(case, actor), pk=doc_id)
    return FileResponse(d.file.open("rb"), content_type=d.mime, filename=d.original_name)


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def documents(request, case_id):
    case, actor = case_for_user(request, case_id)
    return handle_documents(request, case, actor)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def document(request, case_id, doc_id):
    case, actor = case_for_user(request, case_id)
    return document_file(case, actor, doc_id)


@api_view(["GET", "POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_documents(request, token):
    return handle_documents(request, case_for_token(token), "respondent")


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def t_document(request, token, doc_id):
    return document_file(case_for_token(token), "respondent", doc_id)
