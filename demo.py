"""Populate a local demo from public Wikipedia articles. No images in Git."""

import base64, json, time
from urllib.parse import quote
from urllib.request import urlopen, Request
import app

PLACES = [
    (
        "Большой театр Беларуси",
        "Большой театр Беларуси",
        "🎬 Досуг",
        "Встретиться у фонтана перед балетом.",
    ),
    ("Парк Горького (Минск)", "Парк Горького", "🌿 Прогулки", "Прогуляться вдоль Свислочи."),
    ("Минская ратуша", "Минская ратуша", "🌿 Прогулки", "Начать прогулку по Верхнему городу."),
    (
        "Национальная библиотека Беларуси",
        "Национальная библиотека",
        "🎬 Досуг",
        "Посмотреть на город с высоты.",
    ),
    (
        "Троицкое предместье",
        "Троицкое предместье",
        "🌿 Прогулки",
        "Пройтись по дворикам и встретить закат у воды.",
    ),
    (
        "Национальный художественный музей Республики Беларусь",
        "Художественный музей",
        "🎨 Творчество",
        "Выбрать по одной любимой картине и показать друг другу.",
    ),
    (
        "Парк Челюскинцев (Минск)",
        "Парк Челюскинцев",
        "🌿 Прогулки",
        "Взять с собой термос и выбрать самую длинную аллею.",
    ),
    ("Минский планетарий", "Минский планетарий", "🎬 Досуг", "Посмотреть звёздное небо вдвоём."),
    (
        "Музей Великой Отечественной войны (Минск)",
        "Музей истории Великой Отечественной войны",
        "🎬 Досуг",
        "Посетить экспозицию, затем пройти к парку Победы.",
    ),
    (
        "Белорусский государственный цирк",
        "Белгосцирк",
        "🎬 Досуг",
        "Выбрать вечернее представление.",
    ),
]


def insert(i, article, image):
    title, name, category, note = PLACES[i]
    if not image.startswith(b"\xff\xd8") or len(image) > 440000:
        raise ValueError("Нужен JPEG")
    coords = article["coordinates"]
    old = app.sql("select data from places where json_extract(data,'$.name')=?", name)
    p = json.loads(old[0][0]) if old else {}
    if p and ("Демо-место" not in p["note"] or p.get("photo")):
        return
    filename = article["thumbnail"]["source"].split("/")[-2]
    app.save(
        dict(
            name=name,
            category=category,
            address="Минск",
            lat=coords["lat"],
            lng=coords["lon"],
            source=article["content_urls"]["desktop"]["page"],
            note=note + "\n\nДемо-место",
        )
        | p
        | dict(
            photo="data:image/jpeg;base64," + base64.b64encode(image).decode(),
            credit="https://commons.wikimedia.org/wiki/File:" + filename,
        ),
        "demo",
    )


if __name__ == "__main__":
    if app.TOKEN:
        raise SystemExit("Только для локальной версии")
    for i, (title, name, *_) in enumerate(PLACES):
        try:
            article = app.request(
                "https://ru.wikipedia.org/api/rest_v1/page/summary/"
                + quote(title.replace(" ", "_"))
            )
            url = article["thumbnail"]["source"]
            if not url.startswith(
                ("https://thumb.wikimedia.org/", "https://upload.wikimedia.org/")
            ):
                continue
            with urlopen(
                Request(url, headers={"User-Agent": "KudaShoditPair/1.0"}), timeout=10
            ) as f:
                insert(i, article, f.read(440001))
        except Exception as e:
            print(name, str(e))
        time.sleep(3)
