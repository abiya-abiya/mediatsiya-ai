"""The operator panel (FT-18): mediator applications, cases, payouts to mediators and user accounts.

What the operator may see follows docs 04, "Ruxsatlar": never the parties' positions, their chats, the AI brief or the
agreement text, only that an agreement exists. Every answer here is built from an explicit allow-list for that reason.
"""

from django.contrib.auth import get_user_model
from django.core.paginator import Paginator
from django.db.models import Count, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from accounts.phone import masked
from accounts.views import role_of
from cases.models import Case, CaseEvent, CaseStatus, Payout
from mediators.models import Mediator


class IsOperator(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and role_of(request.user) == "admin"


def paged(request, qs, row):
    page = Paginator(qs, 25).get_page(request.query_params.get("page"))
    return Response({"count": page.paginator.count, "page": page.number, "pages": page.paginator.num_pages,
                     "results": [row(x) for x in page.object_list]})


MEDIATOR_STATUS = {
    "pending": Q(approved=False, rejected_at__isnull=True, removed_at__isnull=True),
    "approved": Q(approved=True, removed_at__isnull=True),
    "rejected": Q(approved=False, rejected_at__isnull=False, removed_at__isnull=True),
    "removed": Q(removed_at__isnull=False),
}


def held_uzs(case):
    """The shares sitting in escrow: paid, not yet paid out or refunded."""
    claimant, respondent = case.shares()
    return (claimant if case.claimant_paid_at else 0) + (respondent if case.respondent_paid_at else 0)


@api_view(["GET"])
@permission_classes([IsOperator])
def overview(request):
    by_status = dict(Case.objects.values_list("status").annotate(n=Count("pk")))
    open_money = Case.objects.filter(status__in=[CaseStatus.ACCEPTED, CaseStatus.SCHEDULED], fee_uzs__gt=0).prefetch_related("payouts")
    payouts = Payout.objects.aggregate(
        due=Sum("amount_uzs", filter=Q(paid_at__isnull=True)), due_n=Count("pk", filter=Q(paid_at__isnull=True)), commission=Sum("commission_uzs"))
    events = CaseEvent.objects.select_related("case").order_by("-at")[:12]
    pending = Mediator.objects.filter(MEDIATOR_STATUS["pending"]).order_by("-registry_date")
    return Response({
        "cases": {"total": sum(by_status.values()), "by_status": by_status},
        "mediators": {"approved": Mediator.objects.filter(MEDIATOR_STATUS["approved"]).count(), "pending": pending.count()},
        "users": get_user_model().objects.count(),
        "money": {
            "held_uzs": sum(held_uzs(c) for c in open_money if not c.payouts.exists()),
            "payouts_due_uzs": payouts["due"] or 0, "payouts_due": payouts["due_n"], "commission_uzs": payouts["commission"] or 0,
        },
        "applications": [{"id": m.id, "name": m.name, "registry_no": m.registry_no, "region": m.region} for m in pending[:5]],
        "recent": [{"case_id": str(e.case_id), "code": e.case.code, "label": e.label, "at": e.at} for e in events],
    })


def mediator_row(m):
    return {
        "id": m.id, "name": m.name, "status": m.status, "registry_no": m.registry_no, "registry_date": m.registry_date,
        "certificate_no": m.certificate_no, "certificate_date": m.certificate_date, "areas": m.areas, "languages": m.languages,
        "region": m.region, "address": m.address, "phone": m.phone, "email": m.email, "price_uzs": m.price_uzs, "years": m.years,
        "bio": m.bio, "rating": m.rating, "resolved": m.resolved, "username": m.user.username if m.user else "",
        "joined": m.user.date_joined if m.user else None, "active_cases": m.active_cases,
        "review_note": m.review_note, "rejected_at": m.rejected_at, "removed_at": m.removed_at,
    }


@api_view(["GET"])
@permission_classes([IsOperator])
def mediators(request):
    q = request.query_params
    qs = Mediator.objects.select_related("user").annotate(active_cases=Count("cases", filter=Q(cases__status=CaseStatus.SCHEDULED)))
    if q.get("status") in MEDIATOR_STATUS:
        qs = qs.filter(MEDIATOR_STATUS[q["status"]])
    if q.get("q"):
        qs = qs.filter(Q(name__icontains=q["q"]) | Q(registry_no__icontains=q["q"]) | Q(phone__icontains=q["q"]))
    return paged(request, qs.order_by("name"), mediator_row)


@api_view(["POST"])
@permission_classes([IsOperator])
def mediator_action(request, pk):
    m = get_object_or_404(Mediator, pk=pk)
    action, note = request.data.get("action"), str(request.data.get("note") or "").strip()[:500]
    if action == "approve" and m.status in ("pending", "rejected"):
        m.approved, m.rejected_at, m.review_note = True, None, note
    elif action == "reject" and m.status == "pending":
        if not note:
            return Response({"detail": "Rad etish sababini yozing: arizachi uni koʻradi"}, status=400)
        m.rejected_at, m.review_note = timezone.now(), note
    elif action == "remove" and m.status == "approved":
        m.removed_at, m.review_note = timezone.localdate(), note
    elif action == "restore" and m.status == "removed":
        m.removed_at = None
    else:
        return Response({"detail": "Bu holatda bu amal mumkin emas"}, status=400)
    m.save()
    m.active_cases = m.cases.filter(status=CaseStatus.SCHEDULED).count()
    return Response(mediator_row(m))


def case_row(c):
    return {
        "id": str(c.id), "code": c.code, "status": c.status, "dispute_type": c.dispute_type, "region": c.region,
        "amount_uzs": c.amount_uzs, "claimant": c.claimant_name(), "respondent": c.respondent_name,
        "mediator": c.mediator.name if c.mediator else "", "fee_uzs": c.fee_uzs, "created_at": c.created_at, "updated_at": c.updated_at,
    }


@api_view(["GET"])
@permission_classes([IsOperator])
def cases(request):
    q = request.query_params
    qs = Case.objects.select_related("claimant__profile", "mediator").order_by("-created_at")
    for param, field in (("status", "status"), ("type", "dispute_type"), ("region", "region")):
        if q.get(param):
            qs = qs.filter(**{field: q[param]})
    if q.get("q"):
        s = q["q"].strip()
        qs = qs.filter(Q(code__icontains=s) | Q(respondent_name__icontains=s) | Q(claimant__profile__full_name__icontains=s) | Q(mediator__name__icontains=s))
    return paged(request, qs, case_row)


@api_view(["GET"])
@permission_classes([IsOperator])
def case_detail(request, pk):
    c = get_object_or_404(Case.objects.select_related("claimant__profile", "mediator").prefetch_related("events", "payouts", "documents"), pk=pk)
    profile = getattr(c.claimant, "profile", None)
    return Response({
        **case_row(c),
        "description": c.description,
        "claimant_phone": masked(profile.phone if profile else ""), "respondent_phone": masked(c.respondent_phone),
        "represented": bool(c.on_behalf_of),
        "mediator_id": c.mediator_id, "proposed_mediator": c.proposed_mediator.name if c.proposed_mediator else "",
        "quote": c.quote(), "payment": c.payment(), "held_uzs": held_uzs(c) if not c.payouts.exists() else 0,
        "payouts": [payout_row(p) for p in c.payouts.all()],
        "procedure_deadline": c.procedure_deadline, "agreed_at": c.agreed_at, "termination_reason": c.termination_reason,
        "has_agreement": bool(c.agreement), "documents": c.documents.count(),
        "events": [{"label": e.label, "at": e.at} for e in c.events.all()],
    })


def payout_row(p):
    return {"id": p.id, "case_id": str(p.case_id), "code": p.case.code, "mediator": p.mediator.name, "mediator_phone": p.mediator.phone,
            "amount_uzs": p.amount_uzs, "commission_uzs": p.commission_uzs, "reason": p.reason, "at": p.at,
            "paid_at": p.paid_at, "reference": p.reference}


@api_view(["GET"])
@permission_classes([IsOperator])
def payouts(request):
    qs = Payout.objects.select_related("case", "mediator").order_by("paid_at", "at")  # unpaid first, oldest first
    if request.query_params.get("status") == "due":
        qs = qs.filter(paid_at__isnull=True)
    elif request.query_params.get("status") == "paid":
        qs = qs.filter(paid_at__isnull=False).order_by("-paid_at")
    return paged(request, qs, payout_row)


@api_view(["POST"])
@permission_classes([IsOperator])
def payout_paid(request, pk):
    p = get_object_or_404(Payout.objects.select_related("case", "mediator"), pk=pk)
    ref = str(request.data.get("reference") or "").strip()[:60]
    if not ref:
        return Response({"detail": "Bank toʻlov topshirigʻi raqamini yozing"}, status=400)
    if p.paid_at:
        return Response({"detail": "Bu oʻtkazma allaqachon toʻlangan"}, status=400)
    p.paid_at, p.reference = timezone.now(), ref
    p.save(update_fields=["paid_at", "reference"])
    return Response(payout_row(p))


def user_row(u):
    profile = getattr(u, "profile", None)
    return {"id": u.id, "username": u.username, "name": profile.full_name if profile else u.username, "role": role_of(u),
            "phone": profile.phone if profile else "", "phone_verified": bool(profile and profile.phone_verified_at),
            "is_active": u.is_active, "joined": u.date_joined, "last_login": u.last_login, "cases": u.n_filed + u.n_mediated}


@api_view(["GET"])
@permission_classes([IsOperator])
def users(request):
    q = request.query_params
    qs = get_user_model().objects.select_related("profile").annotate(n_filed=Count("cases", distinct=True), n_mediated=Count("mediator__cases", distinct=True)).order_by("-date_joined")
    if q.get("role"):
        qs = qs.filter(profile__role=q["role"])
    if q.get("state") in ("active", "blocked"):
        qs = qs.filter(is_active=q["state"] == "active")
    if q.get("q"):
        s = q["q"].strip()
        qs = qs.filter(Q(username__icontains=s) | Q(profile__full_name__icontains=s) | Q(profile__phone__icontains=s))
    return paged(request, qs, user_row)


@api_view(["POST"])
@permission_classes([IsOperator])
def user_block(request, pk):
    u = get_object_or_404(get_user_model().objects.select_related("profile").annotate(n_filed=Count("cases", distinct=True), n_mediated=Count("mediator__cases", distinct=True)), pk=pk)
    if u.pk == request.user.pk or role_of(u) == "admin":
        return Response({"detail": "Administratorni bloklab boʻlmaydi"}, status=400)
    u.is_active = bool(request.data.get("is_active"))
    u.save(update_fields=["is_active"])
    if not u.is_active:
        Token.objects.filter(user=u).delete()  # signs them out at once
    return Response(user_row(u))
