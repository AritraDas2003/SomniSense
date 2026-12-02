from __future__ import annotations

import uuid

from playwright.sync_api import sync_playwright

from stage12_e2e_support import (
    api_request,
    assert_no_forbidden_service_requests,
    assert_no_sensitive_web_storage,
    load_config,
    reject_invalid_login,
    sign_in,
    track_forbidden_service_requests,
    verify_unauthenticated_api,
)


def main() -> int:
    config = load_config()
    verify_unauthenticated_api(config.backend_url)
    suffix = uuid.uuid4().hex[:12]
    username = f"e2e.operator.{suffix}"
    email = f"{username}@somnisense.local"

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        admin_context = browser.new_context(viewport={"width": 1440, "height": 900})
        admin_page = admin_context.new_page()
        forbidden_requests = track_forbidden_service_requests(admin_page)
        operator_context = None
        try:
            reject_invalid_login(admin_page, config.frontend_url)
            sign_in(admin_page, config.frontend_url, config.admin_user, config.admin_password)
            admin_page.goto(f"{config.frontend_url}/staff", wait_until="networkidle")
            admin_page.get_by_role("heading", name="Manage Staff").wait_for(state="visible", timeout=15_000)
            admin_page.get_by_label("Username", exact=True).fill(username)
            admin_page.get_by_label("Work email").fill(email)
            admin_page.get_by_role("button", name="Create staff account").click()
            credential = admin_page.locator('section[role="status"] code').inner_text().strip()
            assert len(credential) == 16, "The backend should issue a one-time 16-character temporary password."
            assert_no_sensitive_web_storage(admin_page)

            staff_row = admin_page.get_by_role("row").filter(has_text=username)
            staff_row.wait_for(state="visible", timeout=15_000)
            admin_page.reload(wait_until="networkidle")
            admin_page.get_by_label("Search username or email").fill(username)
            staff_row = admin_page.get_by_role("row").filter(has_text=username)
            staff_row.wait_for(state="visible", timeout=15_000)

            operator_context = browser.new_context()
            operator_page = operator_context.new_page()
            sign_in(operator_page, config.frontend_url, username, credential)
            assert_no_sensitive_web_storage(operator_page)
            status, _, body = api_request(operator_page, config.backend_url, "GET", "/users")
            assert status == 403, f"An OPERATOR must not access the staff API; received {status}: {body}"

            patient = {
                "fullName": f"E2E History {suffix}",
                "alias": f"HISTORY-{suffix}",
                "sourceType": "SIMULATED",
            }
            status, patient_body, text = api_request(admin_page, config.backend_url, "POST", "/patients", patient)
            assert status == 201, f"Could not create session-history patient: {text}"
            device_code = f"SIM-HIST-{suffix.upper()}"
            status, device_body, text = api_request(
                admin_page,
                config.backend_url,
                "POST",
                "/devices",
                {"deviceCode": device_code, "deviceType": "SIMULATED", "modelName": "E2E history simulator"},
            )
            assert status == 201, f"Could not create session-history device: {text}"
            status, assignment_body, text = api_request(
                admin_page,
                config.backend_url,
                "POST",
                "/device-assignments",
                {"deviceId": device_body["id"], "patientId": patient_body["id"], "replaceExisting": False},
            )
            assert status == 201, f"Could not assign session-history device: {text}"
            status, session_body, text = api_request(
                admin_page,
                config.backend_url,
                "POST",
                "/sessions",
                {"patientId": patient_body["id"], "deviceAssignmentId": assignment_body["id"]},
            )
            assert status == 201, f"Could not create monitoring session: {text}"
            status, ended_body, text = api_request(
                admin_page,
                config.backend_url,
                "POST",
                f"/sessions/{session_body['id']}/end",
                {},
            )
            assert status == 200 and ended_body["status"] == "ENDED", f"Could not end session: {text}"

            admin_page.goto(f"{config.frontend_url}/sessions", wait_until="networkidle")
            history_row = admin_page.get_by_role("row").filter(has_text=session_body["sessionCode"])
            history_row.wait_for(state="visible", timeout=15_000)
            assert "ENDED" in history_row.inner_text().upper(), "Ended session should be present in session history."
            history_row.get_by_role("link", name="View").click()
            admin_page.get_by_role("heading", name=session_body["sessionCode"]).wait_for(
                state="visible",
                timeout=15_000,
            )
            assert "ENDED" in admin_page.locator(".status-badge").inner_text().upper(), "Session details should show the final status."
            admin_page.reload(wait_until="networkidle")
            admin_page.get_by_role("heading", name=session_body["sessionCode"]).wait_for(
                state="visible",
                timeout=15_000,
            )

            assert_no_sensitive_web_storage(admin_page)
            assert_no_forbidden_service_requests(forbidden_requests)
            admin_page.get_by_role("button", name="Sign out").click()
            admin_page.wait_for_url(lambda url: "/login" in url, timeout=10_000)
            admin_page.goto(f"{config.frontend_url}/staff", wait_until="networkidle")
            admin_page.wait_for_url(lambda url: "/login" in url, timeout=10_000)
            print("[PASS] Admin staff creation, one-time password, operator 403, persisted session history, and logout.")
            return 0
        finally:
            if operator_context:
                operator_context.close()
            admin_context.close()
            browser.close()


if __name__ == "__main__":
    raise SystemExit(main())
