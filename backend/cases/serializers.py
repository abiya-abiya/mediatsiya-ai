from rest_framework import serializers

from accounts.views import not_future, user_json
from mediators.serializers import MediatorSerializer

from .models import Case, CaseEvent
from .procedure import preview


def signatories(case):
    """Art. 29: full names and addresses the parties gave when approving the agreement."""
    from rooms.models import Approval

    out = {"claimant": None, "respondent": None}
    for a in Approval.objects.filter(case=case, decision="approved").exclude(address=""):
        rep = {"full_name": a.rep_full_name, "address": a.rep_address} if a.rep_full_name else None
        out[a.party] = {"full_name": a.full_name, "address": a.address, "representative": rep}
    return out


class BehalfSerializer(serializers.Serializer):
    """Whom a vakil acts for, and the document that gives the authority.
    shortcut: the document is self-declared, nobody checks it; add e-ishonchnoma or file review before real use."""

    BASES = {"person": ("ishonchnoma", "qonuniy"), "company": ("rahbar", "ishonchnoma")}

    kind = serializers.ChoiceField(choices=["person", "company"])
    name = serializers.CharField(min_length=3, max_length=160)
    phone = serializers.RegexField(r"^\+?[0-9 ()-]{9,20}$", required=False, allow_blank=True, default="")
    stir = serializers.RegexField(r"^[0-9]{9}$", required=False, allow_blank=True, default="")
    basis = serializers.ChoiceField(choices=["ishonchnoma", "qonuniy", "rahbar"])
    doc_no = serializers.CharField(max_length=60)
    doc_date = serializers.DateField(validators=[not_future])
    declaration = serializers.BooleanField(write_only=True)  # "I am authorised to act for them"

    def validate(self, attrs):
        if not attrs.pop("declaration"):
            raise serializers.ValidationError({"declaration": "kerak"})
        if attrs["basis"] not in self.BASES[attrs["kind"]]:
            raise serializers.ValidationError({"basis": "mos emas"})
        if attrs["kind"] == "person":
            attrs["stir"] = ""
        elif not attrs["stir"]:
            raise serializers.ValidationError({"stir": "kerak"})
        return {**attrs, "doc_date": attrs["doc_date"].isoformat()}


class CaseEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = CaseEvent
        fields = ["kind", "label", "at"]


class CaseSerializer(serializers.ModelSerializer):
    claimant = serializers.SerializerMethodField()
    respondent = serializers.DictField(write_only=True, required=False)  # {name, phone}
    mediator = MediatorSerializer(read_only=True)
    proposed_mediator = MediatorSerializer(read_only=True)
    events = CaseEventSerializer(many=True, read_only=True)
    review = serializers.SerializerMethodField()
    payment = serializers.SerializerMethodField()
    procedure = serializers.SerializerMethodField()
    signatories = serializers.SerializerMethodField()
    quote = serializers.SerializerMethodField()

    class Meta:
        model = Case
        fields = [
            "id", "code", "status", "dispute_type", "region", "amount_uzs", "description", "claimant",
            "on_behalf_of", "respondent", "invite_token", "classification", "comparison", "invite_text", "claimant_position",
            "respondent_position", "brief", "mediator", "session_at", "agreement", "agreed_at", "events",
            "created_at", "updated_at", "review", "payment",
            "proposed_mediator", "proposed_session_at", "procedure", "procedure_deadline", "extended",
            "extension_requested_by", "termination_reason", "signatories", "quote",
        ]
        read_only_fields = [
            "id", "code", "invite_token", "respondent_position", "session_at", "agreed_at", "created_at",
            "proposed_session_at", "procedure_deadline", "extended", "extension_requested_by", "termination_reason",
            "updated_at",
        ]

    def get_claimant(self, case):
        u = user_json(case.claimant)
        profile = getattr(case.claimant, "profile", None)
        return {"id": u["id"], "name": case.claimant_name(), "phone": profile.phone if profile else ""}

    def get_review(self, case):
        r = getattr(case, "review", None)
        return {"stars": r.stars, "comment": r.comment, "at": r.at} if r else None

    def get_payment(self, case):
        return case.payment()

    def get_procedure(self, case):
        return case.procedure or preview(case)

    def get_quote(self, case):
        return case.quote()

    def get_signatories(self, case):
        return signatories(case)

    def validate_on_behalf_of(self, value):
        if value is None:
            return None
        ser = BehalfSerializer(data=value)
        ser.is_valid(raise_exception=True)
        return ser.validated_data

    def validate_respondent(self, value):
        return {"respondent_name": str(value.get("name") or ""), "respondent_phone": str(value.get("phone") or "")}

    def validate(self, attrs):
        attrs.update(attrs.pop("respondent", {}))
        return attrs

    def to_representation(self, case):
        data = super().to_representation(case)
        data["respondent"] = {"name": case.respondent_name, "phone": case.respondent_phone}
        return data
