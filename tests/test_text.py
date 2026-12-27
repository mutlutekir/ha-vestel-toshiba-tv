"""Text entry tests using a local HTTP TV; no Home Assistant needed."""

import unittest
from unittest.mock import patch

from aiohttp import web

from test_volume import api


class SendTextTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.requests = []
        self.status = 200

        async def handler(request):
            self.requests.append((await request.text(), dict(request.headers)))
            return web.Response(status=self.status)

        app = web.Application()
        app.router.add_post("/apps/SmartCenter", handler)
        self.runner = web.AppRunner(app)
        await self.runner.setup()
        site = web.TCPSite(self.runner, "127.0.0.1", 0)
        await site.start()
        self.port = self.runner.addresses[0][1]
        patcher = patch.object(api, "TEXT_CHAR_DELAY", 0)
        patcher.start()
        self.addCleanup(patcher.stop)

    async def asyncTearDown(self):
        await self.runner.cleanup()

    async def test_one_request_per_character_in_order(self):
        await api.async_send_text("127.0.0.1", self.port, "a<\u015f\b")
        self.assertEqual(
            [body for body, _ in self.requests],
            [
                f"<?xml version='1.0' ?><keyboard><key value='{code}'/></keyboard>"
                for code in (97, 60, 351, 8)
            ],
        )
        self.assertEqual(self.requests[0][1]["application_name"], "tv smart centre")

    async def test_refused_text_stops_without_leaking_it(self):
        self.status = 500
        with self.assertRaises(api.TvConnectionError) as ctx:
            await api.async_send_text("127.0.0.1", self.port, "secret")
        self.assertEqual(len(self.requests), 1)
        self.assertNotIn("secret", str(ctx.exception))

    async def test_click_moves_then_presses_and_releases(self):
        await api.async_click("127.0.0.1", self.port, ((-40, -30, 2), (0, 25, 1)))
        self.assertEqual(
            [body.split("<event_data ")[1].split("/>")[0] for body, _ in self.requests],
            [
                "dx='-40.0' dy='-30.0' button='0'",
                "dx='-40.0' dy='-30.0' button='0'",
                "dx='0.0' dy='25.0' button='0'",
                "dx='0.0' dy='0.0' button='1'",
                "dx='0.0' dy='0.0' button='0'",
            ],
        )

    async def test_unreachable_tv(self):
        await self.runner.cleanup()
        with self.assertRaises(api.TvConnectionError):
            await api.async_send_text("127.0.0.1", self.port, "a")


class BrowserEventTests(unittest.TestCase):
    def test_browser_status_is_reported(self):
        events = []
        listener = api.TvEventListener("tv", 7681, lambda *event: events.append(event), 1)
        listener._handle("<event><open_browser_status value='0'/></event>")
        listener._handle("<event><open_browser_status value='1'/></event>")
        listener._handle("<event>tv_portal_status:1</event>")
        listener._handle("<event>keyboard_open_status:1</event>")
        self.assertEqual(
            events, [("browser", "0"), ("browser", "1"), ("keyboard", "1")]
        )


class LinkTests(unittest.TestCase):
    def test_links(self):
        for text in (
            "https://tr.wikipedia.org/wiki/Safranbolu",
            "http://homeassistant.local:8123",
            "youtube.com",
            "tr.wikipedia.org/wiki/Karab\u00fck",
            "192.168.1.10:8123/lovelace",
        ):
            with self.subTest(text=text):
                self.assertTrue(api.is_link(text))

    def test_searches(self):
        for text in ("hava durumu", "3.5", "saat ka\u00e7?", "youtube.com nedir", "ankara"):
            with self.subTest(text=text):
                self.assertFalse(api.is_link(text))


if __name__ == "__main__":
    unittest.main()
