from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from dataclasses import dataclass

from playwright.sync_api import Page


@dataclass(frozen=True)
class E2EConfig:
    frontend_url: str
    backend_url: str
    admin_user: str
    admin_password: str


def load_config() -> E2EConfig:
    values = {
        "E2E_FRONTEND_URL": os.environ.get("E2E_FRONTEND_URL", "http://127.0.0.1:5173"),
        "E2E_BACKEND_URL": os.environ.get("E2E_BACKEND_URL", "http://127.0.0.1:8081"),
        "E2E_ADMIN_USER": os.environ.get("E2E_ADMIN_USER", ""),
        "E2E_ADMIN_PASSWORD": os.environ.get("E2E_ADMIN_PASSWORD", ""),
    }
    missing = [key for key, value in values.items() if not value]
    if missing:
        raise RuntimeError(f"Missing E2E environment values: {', '.join(missing)}")
    return E2EConfig(
        frontend_url=values["E2E_FRONTEND_URL"].rstrip("/"),
        backend_url=values["E2E_BACKEND_URL"].rstrip("/"),
        admin_user=values["E2E_ADMIN_USER"],
        admin_password=values["E2E_ADMIN_PASSWORD"],
    )


def verify_unauthenticated_api(backend_url: str) -> None:
    request = urllib.request.Request(f"{backend_url}/api/v1/dashboard/summary")
    try:
        urllib.request.urlopen(request, timeout=5)
    except urllib.error.HTTPError as error:
        if error.code == 401:
            return
        raise AssertionError(f"Expected unauthenticated dashboard request to return 401, received {error.code}") from error
    raise AssertionError("Unauthenticated dashboard request unexpectedly succeeded")


def reject_invalid_login(page: Page, frontend_url: str) -> None:
    page.goto(f"{frontend_url}/login", wait_until="networkidle")
    page.locator("#login-identifier").fill("invalid-e2e-account")
    page.locator("#login-password").fill("invalid-e2e-password")
    page.locator("button.login-submit").click()
    page.get_by_role("alert").wait_for(state="visible", timeout=10_000)
    assert "/login" in page.url, "Invalid credentials must keep the user on the login page."


def sign_in(page: Page, frontend_url: str, username: str, password: str) -> None:
    page.goto(f"{frontend_url}/login", wait_until="networkidle")
    page.locator("#login-identifier").fill(username)
    page.locator("#login-password").fill(password)
    page.locator("button.login-submit").click()
    page.wait_for_url(lambda url: "/dashboard" in url, timeout=15_000)
    page.get_by_role("navigation", name="Main navigation").wait_for(state="visible", timeout=15_000)


def api_request(page: Page, backend_url: str, method: str, path: str, body: dict | None = None) -> tuple[int, object, str]:
    result = page.evaluate(
        """async ({ backendUrl, method, path, body }) => {
          const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]+)/);
          const headers = {};
          if (body !== null) {
            headers['Content-Type'] = 'application/json';
            headers['X-XSRF-TOKEN'] = match ? decodeURIComponent(match[1]) : '';
          }
          const response = await fetch(`${backendUrl}/api/v1${path}`, {
            method,
            credentials: 'include',
            headers,
            body: body === null ? undefined : JSON.stringify(body),
          });
          return { status: response.status, text: await response.text() };
        }""",
        {"backendUrl": backend_url, "method": method, "path": path, "body": body},
    )
    try:
        parsed = json.loads(result["text"]) if result["text"] else {}
    except json.JSONDecodeError:
        parsed = None
    return result["status"], parsed, result["text"]


def assert_no_sensitive_web_storage(page: Page) -> None:
    found = page.evaluate(
        """() => [...Object.entries(localStorage), ...Object.entries(sessionStorage)]
          .filter(([key, value]) => /token|password|credential/i.test(key) || /bearer\\s|refresh.?token/i.test(value))
          .map(([key]) => key)"""
    )
    assert not found, f"Credentials or tokens were found in browser storage keys: {found}"


def track_forbidden_service_requests(page: Page) -> list[str]:
    blocked: list[str] = []

    def record(request) -> None:
        if re.search(r":(?:8090|8095)(?:/|$)", request.url) or "ai-service" in request.url or "simulator-worker" in request.url:
            blocked.append(request.url)

    page.on("request", record)
    return blocked


def assert_no_forbidden_service_requests(urls: list[str]) -> None:
    assert not urls, f"The browser called an internal AI or simulator service: {urls}"
