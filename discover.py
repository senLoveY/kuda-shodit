"""Look up candidate metadata; leave unknowns blank."""

import base64, os, re, html
from urllib.parse import quote, urlencode, urlparse
from urllib.request import Request, urlopen


def photo(title, request):
    try:
        data = request(
            "https://ru.wikipedia.org/api/rest_v1/page/summary/"
            + quote(title.strip().replace(" ", "_"), safe="")
        )
        thumb = data["thumbnail"]["source"]
        if urlparse(thumb).netloc not in ("thumb.wikimedia.org", "upload.wikimedia.org"):
            return {}
        with urlopen(Request(thumb, headers={"User-Agent": "KudaShoditPair/1.0"}), timeout=10) as f:
            raw = f.read(440001)
        if not raw.startswith(b"\xff\xd8") or len(raw) > 440000:
            return {}
        return {
            "photo": "data:image/jpeg;base64," + base64.b64encode(raw).decode(),
            "credit": "https://commons.wikimedia.org/wiki/File:" + thumb.split("/")[-2],
        }
    except (OSError, ValueError, KeyError):
        return {}


def lookup(name, city, request):
    result = photo(name, request)
    try:
        result["suggestions"] = search_web(name, city, request)
    except (OSError, KeyError, ValueError):
        result["warning"] = "Не удалось получить результаты поиска"
    return result


def facts(text):
    result = {}
    hours = re.search(
        r"(?:круглосуточно|(?:[01]?\d|2[0-3]):[0-5]\d\s*[-–—]\s*(?:[01]?\d|2[0-3]):[0-5]\d)",
        text,
        re.I,
    )
    price = re.search(
        r"средний чек\s*[:—-]?\s*(\d{1,4}(?:[.,]\d+)?)\s*(?:BYN|бел\.? руб)", text, re.I
    )
    if hours:
        result["hours"] = hours[0]
    if price:
        result["price"] = price[1].replace(",", ".")
    return result


def search_web(name, city, request):
    key = os.getenv("BRAVE_API_KEY")
    if not key:
        return []
    q = urlencode(
        dict(
            q=f'"{name}" {city} меню часы работы средний чек BYN', count=8, text_decorations="false"
        )
    )
    rows = request(
        "https://api.search.brave.com/res/v1/web/search?" + q, headers={"X-Subscription-Token": key}
    )["web"]["results"]
    results = []
    for row in rows:
        url = row.get("url", "")
        if not url.startswith("https://") or len(url) > 1000:
            continue
        label = html.unescape(row["title"])
        text = html.unescape(row.get("description", ""))
        candidate = facts(text)
        if "меню" in label.lower() or "/menu" in url.lower():
            candidate["menu"] = url
        if candidate:
            results.append(dict(label=label, url=url, **candidate))
    return results[:5]
