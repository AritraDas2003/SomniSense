from __future__ import annotations

import re
import uuid

from playwright.sync_api import sync_playwright

from stage12_e2e_support import (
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
    patient_name = f"E2E Section 12 {uuid.uuid4().hex[:12]}"

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        forbidden_requests = track_forbidden_service_requests(page)
        try:
            page.goto(f"{config.frontend_url}/dashboard", wait_until="networkidle")
            page.wait_for_url(lambda url: "/login" in url, timeout=10_000)
            reject_invalid_login(page, config.frontend_url)
            sign_in(page, config.frontend_url, config.admin_user, config.admin_password)
            assert_no_sensitive_web_storage(page)

            page.goto(f"{config.frontend_url}/patients/new", wait_until="networkidle")
            page.get_by_label("Full name").fill(patient_name)
            page.get_by_label("Monitoring source").select_option("SIMULATED")
            page.get_by_role("button", name="Create patient").click()
            page.get_by_role("heading", name="Patient added").wait_for(state="visible", timeout=15_000)
            patient_code = page.locator(".created-patient-meta strong").inner_text().strip()
            assert re.fullmatch(r"PT-[2-9A-HJ-NP-Z]{8}", patient_code), f"Unexpected generated patient code: {patient_code}"

            page.goto(f"{config.frontend_url}/patients", wait_until="networkidle")
            page.get_by_text(patient_name, exact=True).wait_for(state="visible", timeout=15_000)
            page.reload(wait_until="networkidle")
            page.get_by_text(patient_code, exact=True).wait_for(state="visible", timeout=15_000)
            assert_no_sensitive_web_storage(page)
            assert_no_forbidden_service_requests(forbidden_requests)
            print("[PASS] Invalid login, authenticated patient creation, generated code, API persistence, and browser boundary.")
            return 0
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    raise SystemExit(main())
