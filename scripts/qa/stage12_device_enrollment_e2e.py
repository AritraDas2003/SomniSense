from __future__ import annotations

import re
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
    patient_name = f"E2E Physical {uuid.uuid4().hex[:12]}"

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        forbidden_requests = track_forbidden_service_requests(page)
        try:
            reject_invalid_login(page, config.frontend_url)
            sign_in(page, config.frontend_url, config.admin_user, config.admin_password)
            assert_no_sensitive_web_storage(page)

            page.goto(f"{config.frontend_url}/devices/new", wait_until="networkidle")
            page.get_by_label("Device type").select_option("PHYSICAL")
            page.get_by_label("Model name").fill("E2E physical device")
            page.get_by_role("button", name="Register device").click()
            page.get_by_role("heading", name="Device registered").wait_for(state="visible", timeout=15_000)
            device_code = page.locator(".created-patient-meta strong").inner_text().strip()
            assert re.fullmatch(r"DEV-[A-Z0-9]{8}", device_code), f"Unexpected generated device code: {device_code}"
            enrollment_badge = page.locator(".success-panel .status-badge").first.inner_text().strip().upper()
            assert enrollment_badge == "PENDING", (
                f"A newly registered physical device must be pending enrollment; the badge shows {enrollment_badge!r}."
            )
            device_path = page.get_by_role("link", name=re.compile("Complete enrollment")).get_attribute("href")
            assert device_path, "The pending device must link to its enrollment details."
            device_id = device_path.rstrip("/").split("/")[-1]

            page.goto(f"{config.frontend_url}/patients/new", wait_until="networkidle")
            page.get_by_label("Full name").fill(patient_name)
            page.get_by_label("Monitoring source").select_option("PHYSICAL")
            page.get_by_role("button", name="Create patient").click()
            page.get_by_role("heading", name="Patient added").wait_for(state="visible", timeout=15_000)
            patient_path = page.get_by_role("link", name="View patient").get_attribute("href")
            assert patient_path, "Created patient should link to its profile."
            patient_id = patient_path.rstrip("/").split("/")[-1]

            page.goto(f"{config.frontend_url}/devices", wait_until="networkidle")
            page.get_by_label("Patient").select_option(patient_id)
            page.get_by_text("No active, enrolled devices match this physical patient.", exact=True).wait_for(
                state="visible",
                timeout=10_000,
            )
            assert page.get_by_role("button", name="Assign device").is_disabled(), "Pending physical devices must not be selectable."

            status, _, text = api_request(
                page,
                config.backend_url,
                "POST",
                "/device-assignments",
                {"deviceId": device_id, "patientId": patient_id, "replaceExisting": False},
            )
            assert status == 409 and "DEVICE_NOT_AVAILABLE" in text, (
                f"Expected backend rejection for pending device assignment, received {status}: {text}"
            )

            duplicate_status, _, duplicate_text = api_request(
                page,
                config.backend_url,
                "POST",
                "/devices",
                {"deviceCode": device_code, "deviceType": "PHYSICAL", "modelName": "Duplicate"},
            )
            assert duplicate_status == 409, f"Expected duplicate device conflict, received {duplicate_status}: {duplicate_text}"

            page.reload(wait_until="networkidle")
            device_row = page.get_by_role("row").filter(has_text=device_code)
            device_row.wait_for(state="visible", timeout=10_000)
            row_text = device_row.inner_text().upper()
            assert "PENDING" in row_text and "UNASSIGNED" in row_text, f"Unexpected physical device row: {row_text}"
            assert_no_sensitive_web_storage(page)
            assert_no_forbidden_service_requests(forbidden_requests)
            print("[PASS] Physical pending enrollment, blocked assignment, duplicate device rejection, and persistence.")
            return 0
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    raise SystemExit(main())
