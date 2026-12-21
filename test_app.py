import os, tempfile, unittest, json, hmac, time
from urllib.parse import urlencode
from unittest.mock import patch
from pathlib import Path

tmp = tempfile.TemporaryDirectory()
with patch.dict(os.environ, DB_PATH=str(Path(tmp.name) / "test.db"), BOT_TOKEN=""):
    import app


class Tests(unittest.TestCase):
    def test_place(self):
        p = app.save(dict(name="Сад", lat=0, lng=0), "1")
        p["visited"] = True
        updated = app.save(p, "2")
        self.assertTrue(updated["visited"])
        self.assertEqual(updated["by"], "1")
        self.assertEqual(len(app.sql("select id from places")), 1)

    def test_validation(self):
        for p in [
            dict(name="Парк"),
            dict(name="Парк", lat=95, lng=2),
            dict(draft=True, menu="javascript:void(0)"),
        ]:
            with self.assertRaises(ValueError):
                app.save(p, "1")

    def test_bot(self):
        msg = dict(
            chat=dict(type="private"), text="https://vt.tiktok.com/example/", **{"from": {"id": 1}}
        )
        with (
            patch.object(app, "IDS", {"1", "2"}),
            patch.object(app, "tg"),
            patch.object(app, "caption", side_effect=TimeoutError),
            patch.object(app, "KEY", None),
        ):
            app.receive(msg)
            d = json.loads(
                app.sql("select data from places where json_extract(data,'$.draft')=1")[0][0]
            )
            self.assertEqual(d["source"], msg["text"])
            app.sql("delete from places where id=?", d["id"])

    def test_access(self):
        with patch.object(app, "TOKEN", "test"), patch.object(app, "IDS", {"1", "2"}):
            key = hmac.digest(b"WebAppData", b"test", "sha256")
            for uid, age, expected in [(1, 0, "1"), (3, 0, None), (2, 90000, None)]:
                fields = dict(auth_date=str(int(time.time()) - age), user=json.dumps({"id": uid}))
                data = "\n".join(k + "=" + v for k, v in fields.items())
                fields["hash"] = hmac.digest(key, data.encode(), "sha256").hex()
                self.assertEqual(app.user(urlencode(fields)), expected)
                self.assertIsNone(app.user(urlencode(fields) + "x"))

    def test_map_link(self):
        point = app.importing.yandex("https://yandex.ru/maps/157/minsk/?ll=20,50&pt=27.55,53.91")
        self.assertEqual((point["lat"], point["lng"]), (53.91, 27.55))
        self.assertFalse(app.importing.yandex("https://example.org/maps/?ll=21,51"))

    def test_links(self):
        k = app.importing.key
        self.assertEqual(
            k("https://www.tiktok.com/@a/video/100?x=3"), k("https://m.tiktok.com/@a/video/100")
        )
        self.assertNotEqual(
            k("https://yandex.ru/maps/?pt=1,2"), k("https://yandex.ru/maps/?pt=2,3")
        )

    def test_metadata(self):
        facts = app.discover.facts
        self.assertEqual(
            facts("10:30–20:00. Средний чек: 24,50 BYN"), dict(hours="10:30–20:00", price="24.50")
        )
        self.assertNotIn("price", facts("Средний чек 30 USD"))

    def test_budget(self):
        rows = [
            dict(
                id=str(i),
                name="Парк",
                category="Прогулки",
                address="Минск",
                lat=53.9,
                lng=27.5,
                price=v,
            )
            for i, v in enumerate(["", "0", "30", "31"])
        ]
        result = app.planner.recommend(rows, "есть 60 рублей", None, None, None)
        self.assertEqual([x["cost"] for x in result["picks"]], [0, 6000])

    def test_route(self):
        places = [
            dict(
                id=str(i),
                name="Парк",
                category="Прогулки",
                address="Минск",
                lat=53.9,
                lng=27.5 + i * 0.001,
                price="10",
            )
            for i in range(4)
        ]
        route = app.planner.itinerary(places, dict(budget="40", start=1080, duration=120))
        self.assertEqual(len(route["stops"]), 2)
        self.assertLessEqual(route["end"], 1200)
        self.assertEqual(route["cost"], 4000)


class PairAPI(unittest.TestCase):
    def setUp(self):
        import threading

        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        config = patch.multiple(
            app, DB=str(Path(self.temp.name) / "pair.db"), PORT=server.server_port, TOKEN="", KEY=""
        )
        config.start()
        self.addCleanup(config.stop)
        app.sql("create table places(id text primary key, data text)")
        app.sql("create table memories(id text primary key, place text, data text)")
        quiet = patch.object(app.Handler, "log_message", lambda *_: None)
        quiet.start()
        self.addCleanup(quiet.stop)
        threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

    def call(self, path, data=None, user="demo"):
        return app.request(
            "http://127.0.0.1:" + str(app.PORT) + "/" + path, data or {}, {"X-Demo": user}
        )

    def test_pair(self):
        place = self.call(
            "save",
            dict(
                name="Сад",
                category="🌿 Прогулки",
                lat=53,
                lng=27,
                collection="Лето",
                plan="2027-01-02T18:00",
                price="8",
            ),
        )
        ref = dict(id=place["id"])
        self.assertFalse(self.call("like", ref)["match"])
        self.assertEqual(self.call("list", {}, "second")["places"][0]["likes"], [])
        self.assertTrue(self.call("like", dict(ref, want=True), "second")["match"])
        self.assertTrue(self.call("like", dict(ref, want=True), "second")["match"])
        self.assertTrue(self.call("recommend", dict(budget="16"))["picks"][0]["both"])
        self.assertEqual(self.call("itinerary", dict(duration=60))["cost"], 1600)
        self.call("save", dict(place, visited=True))
        self.call("rate", dict(ref, score=5))
        self.call("rate", dict(ref, score=4), "second")
        row = self.call("list")["places"][0]
        self.assertEqual(row["ratings"], dict(demo=5, second=4))
        self.assertEqual(row["plan"], place["plan"])
        self.assertEqual(row["collection"], "Лето")
        self.call("memory", dict(ref, date="2027-01-02", note="Вечер"))
        entry = self.call("memories", ref, "second")[0]
        self.call("forget", {"id": entry["id"]}, "second")
        self.assertEqual(len(self.call("memories", ref)), 1)
        self.call("delete", ref)
        self.assertFalse(self.call("memories", ref))

    def test_batch(self):
        with (
            patch.object(app, "enrich", return_value=None),
            patch.object(app.time, "sleep", return_value=None),
        ):
            text = "https://example.org/a\nhttps://example.org/b"
            self.assertEqual(self.call("import", dict(text=text))["saved"], 2)
            self.assertEqual(self.call("import", dict(text=text))["skipped"], 2)
            self.assertTrue(all(p["draft"] for p in self.call("list")["places"]))

    def test_model_only_selects_saved_places(self):
        place = self.call("save", dict(name="Сад", lat=53, lng=27))
        content = json.dumps(
            {"picks": [dict(id="unknown", reason="нет"), dict(id=place["id"], reason="парк")]}
        )
        result = app.planner.recommend(
            [place],
            "парк",
            "",
            lambda *args: {"choices": [{"message": {"content": content}}]},
            "test",
        )
        self.assertTrue(result["ai"])
        self.assertEqual([x["id"] for x in result["picks"]], [place["id"]])

    def test_explicit_address(self):
        self.assertEqual(
            app.importing.address("Минск, улица Фрунзе, дом 2."), "улица Фрунзе, дом 2"
        )
        self.assertEqual(app.importing.address("рядом с парком"), "")


class TelegramFlow(unittest.TestCase):
    def test_only_partner_notified(self):
        with patch.object(app, "IDS", {"12", "23"}), patch.object(app, "tg") as tg:
            app.notify_added("12", "Сад")
            tg.assert_called_once()
            self.assertEqual(tg.call_args.kwargs["chat_id"], "23")
            self.assertIn("Сад", tg.call_args.kwargs["text"])

    def test_unknown_user_and_group_are_ignored(self):
        with patch.object(app, "IDS", {"12", "23"}), patch.object(app, "tg") as tg:
            for uid, kind in [(99, "private"), (12, "group")]:
                app.receive({"from": {"id": uid}, "chat": {"type": kind}, "text": "/start"})
            tg.assert_not_called()

    def test_question_returns_suggestions_without_draft(self):
        with (
            patch.object(app, "IDS", {"12", "23"}),
            patch.object(app, "tg") as tg,
            patch.object(app, "add_draft") as drafts,
            patch.object(
                app,
                "recommend",
                return_value={"ai": False, "picks": [{"name": "Сад", "reason": "Тихо"}]},
            ),
        ):
            app.receive({"from": {"id": 12}, "chat": {"type": "private"}, "text": "Куда сходить?"})
            self.assertIn("Сад", tg.call_args.kwargs["text"])
            drafts.assert_not_called()

    def test_video_fallback(self):
        with (
            patch.object(app, "IDS", {"12", "23"}),
            patch.object(app, "tg"),
            patch.object(app.media, "telegram", side_effect=TimeoutError),
            patch.object(app, "add_draft", return_value={"id": "test"}) as drafts,
            patch.object(app, "enrich"),
        ):
            app.receive(
                {
                    "from": {"id": 23},
                    "chat": {"type": "private"},
                    "video": {"file_id": "x"},
                    "caption": "Сад",
                }
            )
            drafts.assert_called_once_with("", "Сад", "23")

    def test_brave_menu(self):
        def fake(url, headers):
            self.assertEqual(headers["X-Subscription-Token"], "demo")
            return {
                "web": {
                    "results": [
                        {
                            "title": "Меню кафе",
                            "url": "https://example.org/menu",
                            "description": "10:00–18:00. Средний чек 35 BYN",
                        },
                        {"title": "Меню", "url": "http://example.org/menu", "description": "нет"},
                    ]
                }
            }

        with patch.dict(os.environ, BRAVE_API_KEY="demo"):
            results = app.discover.search_web("Кафе", "Минск", fake)
            self.assertEqual(len(results), 1)
            self.assertEqual(results[0]["menu"], "https://example.org/menu")
            self.assertEqual(results[0]["price"], "35")
