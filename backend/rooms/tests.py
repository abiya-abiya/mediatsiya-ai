import tempfile
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from accounts.models import Profile
from cases.models import Case
from mediators.models import Mediator


@override_settings(MEDIA_ROOT=tempfile.mkdtemp())
class RoomRulesTest(TestCase):
    def test_meeting_clash_and_agreement_gate(self):
        User = get_user_model()
        med_user = User.objects.create_user("m", password="x")
        Profile.objects.create(user=med_user, role="mediator", full_name="Dilnoza")
        claimant = User.objects.create_user("c", password="x")
        Profile.objects.create(user=claimant, role="claimant", full_name="Aziz")
        med = Mediator.objects.create(id="m-99", user=med_user, name="Dilnoza", registry_no="MR-1", region="toshkent-sh", price_uzs=1)
        case = Case.objects.create(code="MD-T-1", dispute_type="ijara", region="toshkent-sh", description="x" * 30, claimant=claimant,
                                   respondent_name="Bekzod", mediator=med, status="scheduled")
        mediator, client = APIClient(), APIClient()
        mediator.credentials(HTTP_AUTHORIZATION="Token " + Token.objects.create(user=med_user).key)
        client.credentials(HTTP_AUTHORIZATION="Token " + Token.objects.create(user=claimant).key)
        start = (timezone.now() + timedelta(days=1)).replace(microsecond=0)

        # meetings with the two parties may not overlap
        r = mediator.post(f"/api/rooms/{case.id}/meetings/", {"party": "claimant", "start": start.isoformat(), "minutes": 60}, format="json")
        self.assertEqual(r.status_code, 201)
        r = mediator.post(f"/api/rooms/{case.id}/meetings/", {"party": "respondent", "start": (start + timedelta(minutes=30)).isoformat(), "minutes": 45}, format="json")
        self.assertEqual(r.status_code, 409)
        r = mediator.post(f"/api/rooms/{case.id}/meetings/", {"party": "respondent", "start": (start + timedelta(minutes=60)).isoformat(), "minutes": 45}, format="json")
        self.assertEqual(r.status_code, 201)

        # the agreement can be sealed only after both parties approved the current text
        agreement = {"title": "K", "clauses": [{"title": "1", "body": "a"}], "citations": [], "source": "ai"}
        self.assertEqual(mediator.patch(f"/api/cases/{case.id}/", {"agreement": agreement}, format="json").status_code, 200)
        self.assertEqual(mediator.patch(f"/api/cases/{case.id}/", {"status": "agreed"}, format="json").status_code, 400)
        self.assertEqual(client.post(f"/api/rooms/{case.id}/approve/", {"decision": "approved", "full_name": "Karimov Aziz Bahodirovich", "address": "Toshkent sh., Chilonzor 5-uy"}, format="json").status_code, 200)
        self.assertEqual(APIClient().post(f"/api/rooms/t/{case.invite_token}/approve/", {"decision": "approved", "full_name": "Karimov Aziz Bahodirovich", "address": "Toshkent sh., Chilonzor 5-uy"}, format="json").status_code, 200)
        # FT-25: sealing needs the signed paper copy, uploaded by the mediator (PDF/JPG/PNG by content)
        self.assertEqual(mediator.patch(f"/api/cases/{case.id}/", {"status": "agreed"}, format="json").status_code, 400)
        fake = SimpleUploadedFile("scan.pdf", b"not a pdf", content_type="application/pdf")
        self.assertEqual(mediator.post(f"/api/rooms/{case.id}/documents/", {"file": fake}).status_code, 400)
        scan = SimpleUploadedFile("scan.pdf", b"%PDF-1.4 signed", content_type="application/pdf")
        self.assertEqual(mediator.post(f"/api/rooms/{case.id}/documents/", {"file": scan}).status_code, 201)
        self.assertEqual(mediator.patch(f"/api/cases/{case.id}/", {"status": "agreed"}, format="json").status_code, 200)

        # Art. 29: a vakil must also give their own full name and residence; a company has no patronymic
        Case.objects.filter(pk=case.pk).update(status="scheduled", on_behalf_of={"kind": "company", "name": "Baraka MChJ"})
        body = {"decision": "approved", "full_name": "Baraka MChJ", "address": "Toshkent sh., Chilonzor 5-uy"}
        self.assertEqual(client.post(f"/api/rooms/{case.id}/approve/", body, format="json").status_code, 400)
        body.update(rep_full_name="Karimov Aziz Bahodirovich", rep_address="Toshkent sh., Yunusobod 7-uy")
        self.assertEqual(client.post(f"/api/rooms/{case.id}/approve/", body, format="json").status_code, 200)
        signer = client.get(f"/api/cases/{case.id}/").data["signatories"]["claimant"]
        self.assertEqual((signer["full_name"], signer["representative"]["full_name"]), ("Baraka MChJ", "Karimov Aziz Bahodirovich"))
