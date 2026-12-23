"""Real Chromium smoke against disposable Next + file-persisted fake Redis REST.

Run in an isolated checkout with npm dependencies and Python Playwright installed:
    KROINOS_SMOKE_BROWSER=/path/to/chromium python tests/analytics-browser-smoke.py
No real analytics provider, production credentials or published data writes.
"""

from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import threading
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
A = "grandi-langhe-sergio-germano"
B = "intervista-alterata-fabio-rizzari"


def wait_until(predicate, timeout=30, label="condition"):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.1)
    raise AssertionError(f"Timed out: {label}")


class FakeRedis:
    def __init__(self, path):
        self.path = Path(path)
        self.lock = threading.Lock()
        self.token = secrets.token_hex(24)
        self.fail = False

        fixture = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass

            def answer(self, value, status=200):
                data = json.dumps(value).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_POST(self):
                if fixture.fail or self.headers.get("Authorization") != "Bearer " + fixture.token:
                    return self.answer({"error": "fixture unavailable"}, 401)
                try:
                    command = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                    with fixture.lock:
                        stored = fixture.read()
                        if self.path == "/pipeline":
                            assert 1 <= len(command) <= 90
                            result = []
                            for op, key in command:
                                assert op == "HGETALL" and key.startswith("test:kroinos:")
                                hash_ = stored.get(key, {}).get("hash", {})
                                result.append({"result": [str(value) for item in hash_.items() for value in item]})
                            return self.answer(result)
                        op, lua, nkeys, key, ttl, max_events, *fields = command
                        assert self.path == "/" and op == "EVAL" and nkeys == 1
                        assert "HINCRBY" in lua and "EXPIRE" in lua
                        assert key.startswith("test:kroinos:")
                        assert ttl == 8640000 and max_events == 50000
                        assert fields and all(field in ("pv", "av", "er") or field.startswith(("v:", "e:")) for field in fields)
                        entry = stored.setdefault(key, {"hash": {}, "ttl": ttl})
                        hash_ = entry["hash"]
                        if hash_.get("events", 0) >= max_events:
                            return self.answer({"result": 0})
                        for field in ["events"] + fields:
                            hash_[field] = hash_.get(field, 0) + 1
                        fixture.path.write_text(json.dumps(stored), encoding="utf-8")
                        return self.answer({"result": 1})
                except Exception:
                    return self.answer({"error": "unexpected fixture command"}, 400)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)

    @property
    def url(self):
        return "http://127.0.0.1:" + str(self.server.server_address[1])

    def read(self):
        return json.loads(self.path.read_text()) if self.path.exists() else {}

    def count(self, field):
        with self.lock:
            return sum(entry["hash"].get(field, 0) for entry in self.read().values())


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@contextmanager
def next_server(redis, directory, enabled=True):
    port = free_port()
    url = f"http://127.0.0.1:{port}"
    admin_key = secrets.token_hex(24)
    environment = dict(os.environ)
    for name in ("VERCEL", "VERCEL_ENV", "KROINOS_GITHUB_TOKEN", "KROINOS_GITHUB_REPOSITORY",
                 "KROINOS_GITHUB_BRANCH", "NEWSLETTER_WEBHOOK_URL", "NEWSLETTER_WEBHOOK_TOKEN",
                 "KV_REST_API_URL", "KV_REST_API_TOKEN"):
        environment.pop(name, None)
    environment.update(
        NODE_ENV="development", NEXT_TELEMETRY_DISABLED="1", NEXT_PUBLIC_SITE_URL=url,
        ADMIN_ACCESS_KEY=admin_key, ADMIN_SESSION_SECRET=secrets.token_hex(32),
        KROINOS_ANALYTICS_ENABLED="1" if enabled else "0",
        KROINOS_ANALYTICS_NAMESPACE="test:kroinos", KROINOS_ANALYTICS_TEST_REDIS="1",
        UPSTASH_REDIS_REST_URL=redis.url, UPSTASH_REDIS_REST_TOKEN=redis.token,
    )
    fixture = os.environ.get("KROINOS_FONT_FIXTURE")
    if fixture:
        environment["NEXT_FONT_GOOGLE_MOCKED_RESPONSES"] = fixture
    log = Path(directory) / ("next-enabled.log" if enabled else "next-disabled.log")
    with log.open("w") as stream:
        process = subprocess.Popen(
            ["node", "node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", str(port)],
            cwd=ROOT, env=environment, stdout=stream, stderr=subprocess.STDOUT,
        )
        try:
            def ready():
                if process.poll() is not None:
                    raise RuntimeError(log.read_text()[-3000:])
                try:
                    urllib.request.urlopen(url + "/api/admin/analytics?days=7", timeout=20)
                except urllib.error.HTTPError as error:
                    return error.code == 401
                except (OSError, TimeoutError):
                    return False
                return True
            wait_until(ready, timeout=90, label="Next dev readiness")
            yield url, admin_key
        except Exception:
            print("Next diagnostic (local):", log.read_text()[-6000:])
            raise
        finally:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=3)


def authenticate(context, url, key):
    response = context.request.post(url + "/api/admin/login", data={"key": key}, headers={"Origin": url})
    assert response.status == 200


def smoke(browser, redis, directory):
    with next_server(redis, directory) as (url, key):
        anonymous = browser.new_context()
        assert anonymous.request.get(url + "/api/admin/analytics?days=7").status == 401
        page = anonymous.new_page()
        sent = []
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: sent.append(request.post_data_json) if request.url.endswith("/api/analytics/event") else None)
        page.goto(url + "/?private-query=not-collected", wait_until="domcontentloaded")
        wait_until(lambda: redis.count("pv") == 1, label="first visible home view")
        page.wait_for_timeout(150)  # Pump Playwright's sync event queue.
        assert sent and sent[0] == {"type": "view", "path": "/"}

        # Real Next client-side navigation. Query/hash changes or prefetches are not extra views.
        page.locator('a[href="/articles"]:visible').first.click()
        page.wait_for_url("**/articles")
        wait_until(lambda: redis.count("pv") == 2, label="client-side archive view")
        page.evaluate("window.history.replaceState(window.history.state, '', '?other=not-collected#test')")
        page.wait_for_timeout(300)
        assert redis.count("pv") == 2

        page.locator(f'a[href="/article/{A}"]:visible').first.click()
        page.wait_for_url("**/article/" + A)
        wait_until(lambda: redis.count("v:" + A) == 1, label="first article A view")
        assert redis.count("pv") == 3 and redis.count("av") == 1

        page.locator("[data-kroinos-article-body]").wait_for()
        page.evaluate("""() => {
          const element = document.querySelector('[data-kroinos-article-body]');
          const rect = element.getBoundingClientRect();
          window.scrollTo(0, window.scrollY + rect.top + rect.height / 2 - window.innerHeight / 2);
        }""")
        wait_until(lambda: redis.count("e:" + A) == 1, label="article body midpoint")
        page.evaluate("window.scrollBy(0, 100)")
        page.wait_for_timeout(300)
        assert redis.count("e:" + A) == 1

        # Legacy alias resolves to its single canonical article view.
        page.goto(url + "/articles/" + B, wait_until="domcontentloaded")
        page.wait_for_url("**/article/" + B)
        wait_until(lambda: redis.count("v:" + B) == 1, label="legacy alias canonical view")
        assert redis.count("pv") == 4 and redis.count("av") == 2

        page.goto(url + "/regions/piemonte", wait_until="domcontentloaded")
        wait_until(lambda: redis.count("pv") == 5, label="valid region view")
        page.goto(url + "/article/ciao", wait_until="domcontentloaded")
        page.wait_for_timeout(350)
        page.goto(url + "/regions/not-a-region", wait_until="domcontentloaded")
        page.wait_for_timeout(350)
        page.goto(url + "/article", wait_until="domcontentloaded")
        page.wait_for_timeout(350)
        assert redis.count("pv") == 5, "invalid and admin routes must not count"
        assert not errors, errors

        # Opt-outs on both sides: browser GPC prevents an event; HTTP DNT rejects it server-side.
        gpc = browser.new_context()
        gpc.add_init_script("Object.defineProperty(navigator,'globalPrivacyControl',{get:()=>true});")
        gp = gpc.new_page()
        gpc_sent = []
        gp.on("request", lambda request: gpc_sent.append(request.url) if request.url.endswith("/api/analytics/event") else None)
        gp.goto(url + "/about", wait_until="domcontentloaded")
        gp.wait_for_timeout(500)
        assert not gpc_sent
        gpc.close()
        dnt = browser.new_context(extra_http_headers={"DNT": "1"})
        dp = dnt.new_page()
        dp.goto(url + "/privacy", wait_until="domcontentloaded")
        dp.wait_for_timeout(500)
        dnt.close()
        assert redis.count("pv") == 5

        # Strict public endpoint rejection without sending any event to storage.
        endpoint = url + "/api/analytics/event"
        payload = {"type": "view", "path": "/"}
        headers = {"Origin": url}
        req = anonymous.request
        assert req.post(endpoint, data=payload, headers={"Origin": "https://foreign.test"}).status == 403
        assert req.post(endpoint, data=payload).status == 403
        assert req.post(endpoint, data=payload, headers={**headers, "Sec-Fetch-Site": "cross-site"}).status == 403
        assert req.post(endpoint, data=payload, headers={**headers, "Sec-GPC": "1"}).status == 204
        assert req.post(endpoint, data=payload, headers={**headers, "DNT": "1"}).status == 204
        assert req.post(endpoint, data={"type": "view", "path": "/article/ciao"}, headers=headers).status == 400
        assert req.post(endpoint, data={"type": "view", "path": "/articles/" + A}, headers=headers).status == 400
        assert req.post(endpoint, data={"type": "view", "path": "/", "id": "not-allowed"}, headers=headers).status == 400
        assert req.post(endpoint, data={"type": "view", "path": "x" * 600}, headers=headers).status == 413
        assert redis.count("pv") == 5

        admin = browser.new_context()
        authenticate(admin, url, key)
        report_response = admin.request.get(url + "/api/admin/analytics?days=7")
        assert report_response.status == 200 and "no-store" in report_response.headers["cache-control"]
        report = report_response.json()
        assert report["configured"] is True
        assert report["totals"] == {"pageViews": 5, "articleViews": 2, "engagedReads": 1}
        assert len(report["daily"]) == 7 and len(report["articles"]) == 9
        by_slug = {entry["slug"]: entry for entry in report["articles"]}
        assert "ciao" not in by_slug
        assert by_slug[A]["views"] == 1 and by_slug[A]["engagedReads"] == 1
        assert by_slug[B]["views"] == 1 and by_slug[B]["engagedReads"] == 0
        assert sum(entry["views"] for entry in by_slug.values()) == 2
        for days in (30, 90):
            response = admin.request.get(f"{url}/api/admin/analytics?days={days}")
            assert response.status == 200 and len(response.json()["daily"]) == days
        assert admin.request.get(url + "/api/admin/analytics?days=8").status == 400
        assert admin.request.get(url + "/api/admin/analytics?days=7&days=30").status == 400

        # Editor preview and authenticated public reading are excluded.
        ap = admin.new_page()
        ap.goto(url + "/article", wait_until="domcontentloaded")
        ap.wait_for_load_state("networkidle")
        ap.wait_for_timeout(500)  # Server-rendered editor buttons need hydration.
        # Actual admin UI reads real counters from the local service, not a mock API.
        ap.get_by_role("button", name="Analytics", exact=True).click()
        ap.get_by_role("button", name="7 giorni", exact=True).click()
        ap.get_by_text("Visualizzazioni pagine", exact=True).wait_for(timeout=15000)
        for label, expected in (("Visualizzazioni pagine", "5"), ("Visualizzazioni articoli", "2"), ("Scorrimenti al 50%", "1")):
            metric = ap.get_by_text(label, exact=True).first.locator("..").locator("strong")
            assert metric.inner_text(timeout=10000) == expected
        ap.get_by_role("button", name="Apri metriche di Grandi Langhe e il Piemonte secondo Sergio Germano").click()
        ap.get_by_role("heading", name="Grandi Langhe e il Piemonte secondo Sergio Germano").wait_for()
        assert ap.get_by_text("Visualizzazioni articolo", exact=True).locator("..").locator("strong").inner_text() == "1"
        assert ap.get_by_text("Scorrimenti al 50%", exact=True).first.locator("..").locator("strong").inner_text() == "1"
        ap.get_by_role("button", name="Articoli", exact=True).click()
        ap.get_by_role("button", name="Modifica").first.click()
        preview = ap.get_by_role("button", name="Anteprima", exact=True)
        preview.wait_for(timeout=10000)
        preview.click()
        ap.wait_for_timeout(500)
        assert redis.count("pv") == 5
        ap.goto(url + "/article/" + A, wait_until="domcontentloaded")
        ap.wait_for_timeout(500)
        assert redis.count("pv") == 5
        assert admin.request.post(endpoint, data=payload, headers=headers).status == 204

        redis.fail = True
        assert admin.request.get(url + "/api/admin/analytics?days=7").status == 503
        assert anonymous.request.post(endpoint, data=payload, headers=headers).status == 503
        redis.fail = False
        assert redis.count("pv") == 5
        admin.close()
        anonymous.close()

    # Same durable fake store, different application process. An opt-out deploy
    # returns explicit unconfigured data and never erases or updates old counters.
    with next_server(redis, directory, enabled=False) as (url, key):
        context = browser.new_context()
        authenticate(context, url, key)
        disabled = context.request.get(url + "/api/admin/analytics?days=7")
        assert disabled.status == 200 and disabled.json()["configured"] is False
        assert disabled.json()["daily"] == []
        assert redis.count("pv") == 5
        context.close()


if __name__ == "__main__":
    executable = os.environ.get("KROINOS_SMOKE_BROWSER") or "/tmp/chromium"
    with tempfile.TemporaryDirectory(prefix="kroinos-analytics-test-") as directory:
        with FakeRedis(Path(directory) / "durable-counters.json") as redis, sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=executable, headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage"])
            try:
                smoke(browser, redis, directory)
            finally:
                browser.close()
    print("PASS: real browser and private report; aggregate persistence, privacy guards, failure and disabled states.")
