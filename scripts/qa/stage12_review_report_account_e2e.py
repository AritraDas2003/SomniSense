from __future__ import annotations

import json
import re
import time
import uuid

from playwright.sync_api import sync_playwright

from stage12_e2e_support import (
    api_request,
    assert_no_forbidden_service_requests,
    assert_no_sensitive_web_storage,
    load_config,
    sign_in,
    track_forbidden_service_requests,
    verify_unauthenticated_api,
)

FLAGGED_WAIT_SECONDS = 150


def must(result, expected, what):
    status, body, text = result
    assert status in expected, f"{what}: expected {expected}, received {status}: {text[:300]}"
    return body


def main() -> int:
    config = load_config()
    verify_unauthenticated_api(config.backend_url)
    suffix = uuid.uuid4().hex[:10]
    username = f"e2e.reviewer.{suffix}"
    email = f"{username}@somnisense.local"
    new_password = f"New-{uuid.uuid4().hex}-pw"

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        admin_context = browser.new_context(viewport={"width": 1440, "height": 900})
        admin_page = admin_context.new_page()
        operator_context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        operator_page = operator_context.new_page()
        forbidden_requests = track_forbidden_service_requests(operator_page)
        try:
            # ---- admin creates an operator through the API; the operator changes the password in the UI
            sign_in(admin_page, config.frontend_url, config.admin_user, config.admin_password)
            created = must(
                api_request(admin_page, config.backend_url, "POST", "/users",
                            {"username": username, "email": email, "role": "OPERATOR"}),
                (201,), "create operator",
            )
            temporary_password = created["temporaryPassword"]

            sign_in(operator_page, config.frontend_url, username, temporary_password)
            operator_page.locator(".profile-button").click()
            operator_page.get_by_role("menuitem", name=re.compile("Account")).click()
            operator_page.wait_for_url(lambda url: url.rstrip("/").endswith("/account"), timeout=10_000)
            operator_page.get_by_role("heading", name="Account and password").wait_for(state="visible", timeout=10_000)
            assert username in operator_page.locator("main").inner_text(), "The account page must show the signed-in username."

            def fill_change(current: str, new: str, confirm: str) -> None:
                operator_page.get_by_label(re.compile("^Current password")).fill(current)
                operator_page.get_by_label(re.compile("^New password")).fill(new)
                operator_page.get_by_label(re.compile("^Repeat new password")).fill(confirm)
                operator_page.get_by_role("button", name="Change password").click()

            fill_change("definitely-wrong-password", new_password, new_password)
            operator_page.get_by_text("The current password is incorrect.").wait_for(state="visible", timeout=10_000)
            fill_change(temporary_password, new_password, new_password)
            operator_page.get_by_text("Your password was changed.").wait_for(state="visible", timeout=10_000)
            assert_no_sensitive_web_storage(operator_page)
            # This session stays valid after the change.
            status, _, text = api_request(operator_page, config.backend_url, "GET", "/auth/me")
            assert status == 200, f"The session must survive the password change: {status} {text}"

            operator_page.get_by_role("button", name="Sign out").click()
            operator_page.wait_for_url(lambda url: "/login" in url, timeout=10_000)
            operator_page.locator("#login-identifier").fill(username)
            operator_page.locator("#login-password").fill(temporary_password)
            operator_page.locator("button.login-submit").click()
            operator_page.get_by_role("alert").wait_for(state="visible", timeout=10_000)
            assert "/login" in operator_page.url, "The old password must stop working."
            sign_in(operator_page, config.frontend_url, username, new_password)

            # ---- a simulated session that produces flagged windows
            patient = must(api_request(operator_page, config.backend_url, "POST", "/patients",
                                       {"fullName": f"E2E Review {suffix}", "sourceType": "SIMULATED"}), (201,), "create patient")
            device = must(api_request(operator_page, config.backend_url, "POST", "/devices",
                                      {"deviceType": "SIMULATED", "modelName": "E2E review simulator"}), (201,), "register device")
            assignment = must(api_request(operator_page, config.backend_url, "POST", "/device-assignments",
                                          {"deviceId": device["id"], "patientId": patient["id"], "replaceExisting": False}),
                              (201,), "assign device")
            session = must(api_request(operator_page, config.backend_url, "POST", "/sessions",
                                       {"patientId": patient["id"], "deviceAssignmentId": assignment["id"]}),
                           (201,), "start session")
            must(api_request(operator_page, config.backend_url, "POST", f"/sessions/{session['id']}/simulation/start",
                             {"scenarioId": "severe_osa", "seed": 42}), (200, 201, 202), "start simulator")

            deadline = time.time() + FLAGGED_WAIT_SECONDS
            flagged = 0
            while time.time() < deadline and flagged < 2:
                time.sleep(5)
                body = must(api_request(operator_page, config.backend_url, "GET",
                                        f"/sessions/{session['id']}/predictions?size=100"), (200,), "list predictions")
                flagged = sum(1 for item in body["content"] if item["reviewStatus"] == "PENDING")
            assert flagged >= 2, "The simulator should have produced at least two windows that need review."

            # ---- review queue page: review one window with a note
            operator_page.goto(f"{config.frontend_url}/alerts", wait_until="networkidle")
            operator_page.get_by_role("heading", name="Event Review").wait_for(state="visible", timeout=15_000)
            row = operator_page.get_by_role("row").filter(has_text=patient["patientCode"]).first
            row.wait_for(state="visible", timeout=20_000)
            row.get_by_role("button", name=re.compile("^Review window ending")).click()
            dialog = operator_page.get_by_role("alertdialog")
            note = f"E2E note {suffix}"
            dialog.get_by_label(re.compile("^Note")).fill(note)
            dialog.get_by_role("button", name="Mark as reviewed").click()
            operator_page.get_by_text("Window marked as reviewed").first.wait_for(state="visible", timeout=15_000)

            reviewed = must(api_request(operator_page, config.backend_url, "GET",
                                        f"/prediction-reviews?status=REVIEWED&patientId={patient['id']}"), (200,), "reviewed queue")
            assert reviewed["totalElements"] == 1, f"Exactly one window should be reviewed, found {reviewed['totalElements']}."
            item = reviewed["content"][0]
            assert item["reviewedBy"]["username"] == username and item["reviewNote"] == note, f"Unexpected review record: {item}"
            assert item["predictionStatus"] == "NEEDS_REVIEW" and item["predictedClass"] == "APNEA_EVENT", "The model output must not change."

            operator_page.get_by_label("Show").select_option("REVIEWED")
            reviewed_row = operator_page.get_by_role("row").filter(has_text=note).first
            reviewed_row.wait_for(state="visible", timeout=15_000)
            assert username in reviewed_row.inner_text(), "The reviewed row should name the reviewer."
            assert reviewed_row.get_by_role("button", name=re.compile("^Review window ending")).count() == 0, "A reviewed window has no review button."

            # ---- monitoring workspace: review the newest flagged window there
            operator_page.goto(f"{config.frontend_url}/patients/{patient['id']}/monitoring", wait_until="networkidle")
            operator_page.get_by_role("tab", name="AI Analysis").click()
            operator_page.get_by_role("button", name="Mark as reviewed").wait_for(state="visible", timeout=30_000)
            operator_page.get_by_role("button", name="Mark as reviewed").click()
            operator_page.get_by_text(re.compile("Reviewed by")).first.wait_for(state="visible", timeout=15_000)
            assert username in operator_page.locator(".monitor-review-record").first.inner_text()
            reviewed = must(api_request(operator_page, config.backend_url, "GET",
                                        f"/prediction-reviews?status=REVIEWED&patientId={patient['id']}"), (200,), "reviewed queue 2")
            assert reviewed["totalElements"] == 2, f"Two windows should now be reviewed, found {reviewed['totalElements']}."

            # ---- finish the session, then open the complete report
            must(api_request(operator_page, config.backend_url, "POST", f"/sessions/{session['id']}/simulation/stop", {}),
                 (200,), "stop simulator")
            must(api_request(operator_page, config.backend_url, "POST", f"/sessions/{session['id']}/end", {}), (200,), "end session")
            time.sleep(4)
            report = must(api_request(operator_page, config.backend_url, "GET", f"/sessions/{session['id']}/report"), (200,), "report")
            assert report["readings"]["totalReadings"] > 60, "The report should contain the readings of the session."
            assert report["predictionSummary"]["reviewed"] == 2, "The report should count both reviews."
            assert "patientCode" in report["patient"] and "dateOfBirth" not in report["patient"], "No personal details in the report."

            operator_page.goto(f"{config.frontend_url}/sessions/{session['id']}/report", wait_until="networkidle")
            operator_page.get_by_role("heading", name=session["sessionCode"]).wait_for(state="visible", timeout=20_000)
            page_text = operator_page.locator("main").inner_text()
            assert str(report["readings"]["totalReadings"]) in page_text, "The page must show the stored reading count."
            assert str(report["predictionSummary"]["totalWindows"]) in page_text, "The page must show the window count."
            assert username in page_text and note in page_text, "The window list must show the reviewer and the note."
            assert "not a diagnosis" in page_text.lower(), "The report must say it is not a diagnosis."

            with operator_page.expect_download() as download_info:
                operator_page.get_by_role("button", name=re.compile("Download JSON")).click()
            downloaded = json.loads(open(download_info.value.path(), encoding="utf-8").read())
            assert downloaded["session"]["sessionCode"] == session["sessionCode"], "The downloaded file must be this session's report."

            operator_page.emulate_media(media="print")
            assert not operator_page.locator(".sidebar").is_visible(), "The application shell must be hidden when printing."
            assert not operator_page.get_by_role("button", name=re.compile("Print")).is_visible(), "Controls must be hidden when printing."
            operator_page.emulate_media(media="screen")

            assert_no_sensitive_web_storage(operator_page)
            assert_no_forbidden_service_requests(forbidden_requests)
            print("[PASS] Password change, review queue and workspace review, immutable model output, complete session report.")
            return 0
        finally:
            operator_context.close()
            admin_context.close()
            browser.close()


if __name__ == "__main__":
    raise SystemExit(main())
