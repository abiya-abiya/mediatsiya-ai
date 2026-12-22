from django.contrib import admin

from .models import Case, CaseEvent, Payout, Review


class CaseEventInline(admin.TabularInline):
    model = CaseEvent
    extra = 0


@admin.register(Case)
class CaseAdmin(admin.ModelAdmin):
    list_display = ["code", "status", "dispute_type", "region", "amount_uzs", "mediator", "created_at"]
    list_filter = ["status", "dispute_type", "region"]
    search_fields = ["code", "respondent_name", "description"]
    # Not for the operator (docs 04, "Ruxsatlar"; Art. 6, 27): positions, AI brief, agreement text, and the token that opens the respondent's room.
    exclude = ["invite_token", "claimant_position", "respondent_position", "brief", "agreement", "invite_text"]
    inlines = [CaseEventInline]


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ["case", "stars", "at"]
    list_filter = ["stars"]


@admin.register(Payout)
class PayoutAdmin(admin.ModelAdmin):
    """v1: the operator transfers the money by bank and sees here what each mediator is owed."""

    list_display = ["case", "mediator", "amount_uzs", "commission_uzs", "reason", "at"]
    list_filter = ["reason"]
