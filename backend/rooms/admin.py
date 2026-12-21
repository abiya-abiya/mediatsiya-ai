from django.contrib import admin

from .models import Approval, Document, Meeting, Message


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ("case", "party", "sender", "text", "created_at")
    list_filter = ("party", "sender")


@admin.register(Meeting)
class MeetingAdmin(admin.ModelAdmin):
    list_display = ("case", "party", "start", "minutes", "mode", "status")
    list_filter = ("status", "party")


@admin.register(Approval)
class ApprovalAdmin(admin.ModelAdmin):
    list_display = ("case", "party", "decision", "at")


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    """Only that a document exists: its content stays with the parties and the mediator (docs 04, "Ruxsatlar")."""

    list_display = ("case", "kind", "uploaded_by", "size", "created_at")
    list_filter = ("kind",)
    exclude = ("file",)

    def has_change_permission(self, request, obj=None):
        return False
