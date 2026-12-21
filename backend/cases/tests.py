from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from .models import Case


class InviteFlowTest(APITestCase):
    def test_invite_flow(self):
        claimant = User.objects.get(username="ariza")  # created by accounts 0002_demo_users
        self.client.force_authenticate(claimant)
        res = self.client.post("/api/cases/", {
            "description": "Ijarachim 3 oydan beri toʻlamayapti, qarzi 9 million soʻm.",
            "dispute_type": "ijara", "region": "toshkent-sh", "amount_uzs": 9000000,
            "respondent": {"name": "Bekzod Umarov", "phone": "+998931112233"},
            "invite_text": "Assalomu alaykum, mediatsiyani taklif qilaman.",
        }, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["status"], "invited")
        token = Case.objects.get(pk=res.data["id"]).invite_token

        self.client.force_authenticate(None)  # the respondent has no account
        res = self.client.get(f"/api/invite/{token}/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["claimant_name"], "Aziz Karimov")

        # accepting needs the SMS code sent to the number the claimant gave (demo: the code comes back)
        res = self.client.post(f"/api/invite/{token}/respond/", {"accept": True, "position": None, "code": "000000"}, format="json")
        self.assertEqual(res.status_code, 400)
        code = self.client.post(f"/api/invite/{token}/send-code/").data["demo_code"]
        res = self.client.post(f"/api/invite/{token}/respond/", {"accept": True, "position": None, "code": code}, format="json")
        self.assertEqual(res.data, {"status": "accepted"})
        self.assertEqual(self.client.get("/api/invite/nope/").status_code, 404)

        # a vakil applies for someone else: the represented party is the claimant on the invitation
        self.client.force_authenticate(claimant)
        behalf = {"kind": "person", "name": "Nodira Karimova", "basis": "ishonchnoma", "doc_no": "AB-12", "doc_date": "2026-01-10", "declaration": True}
        body = {"description": "Qoʻshnim devorimni buzdi, tuzatib bermayapti.", "dispute_type": "boshqa", "region": "buxoro", "invite_text": "Salom"}
        for bad in ({"declaration": False}, {"basis": "rahbar"}, {"doc_date": "2999-01-01"}, {"kind": "company"}):  # company: no STIR
            res = self.client.post("/api/cases/", {**body, "on_behalf_of": {**behalf, **bad}}, format="json")
            self.assertEqual(res.status_code, 400, bad)
        res = self.client.post("/api/cases/", {**body, "on_behalf_of": behalf}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["on_behalf_of"]["doc_no"], "AB-12")
        self.client.force_authenticate(None)
        res = self.client.get(f"/api/invite/{res.data['invite_token']}/")
        self.assertEqual(res.data["claimant_name"], "Nodira Karimova (vakili: Aziz Karimov)")
        self.assertNotIn("AB-12", str(res.data))
