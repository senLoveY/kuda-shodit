import re
from urllib.parse import urlparse, parse_qs, unquote, urljoin
from urllib.request import build_opener, HTTPRedirectHandler
from urllib.error import HTTPError


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def yandex(link):
    for _ in range(4):
        u = urlparse(link)
        if u.scheme != "https" or u.netloc not in (
            "yandex.ru",
            "yandex.by",
            "yandex.com",
            "yandex.kz",
            "ya.ru",
            "yandex.eu",
            "yandex.uz",
            "yandex.com.tr",
            "yandex.maps",
        ):
            return {}
        args = parse_qs(u.query)
        values = args.get("pt") or args.get("whatshere[point]") or args.get("ll")
        if values:
            try:
                lng, lat = map(float, values[0].split(",")[:2])
            except ValueError:
                return {}
            if not (abs(lat) <= 90 and abs(lng) <= 180):
                return {}
            slug = re.search("/org/([^/]+)/", u.path)
            name = (
                unquote(slug[1]).replace("_", " ").capitalize()
                if slug and not slug[1].isdigit()
                else ""
            )
            return dict(name=name, lat=lat, lng=lng)
        if "/-/" not in u.path and "/maps/" not in u.path:
            return {}
        try:
            with build_opener(NoRedirect).open(link, timeout=6):
                return {}
        except HTTPError as e:
            if e.code not in (301, 302, 303, 307, 308):
                return {}
            link = urljoin(link, e.headers["Location"])
    return {}


def key(link):
    u = urlparse(link)
    if (u.hostname or "").endswith(".tiktok.com") or u.hostname == "tiktok.com":
        match = re.search("/video/([0-9]+)", u.path)
        if match:
            return "tt:" + match[1]
        return u.netloc.lower() + u.path.rstrip("/")
    return link.split("#")[0].rstrip("/")


def links(text):
    return list(
        dict.fromkeys(
            url.rstrip(".,);]")
            for url in re.findall(r'https://[^\s<>"\x27]+', text)
            if len(url) <= 1500
        )
    )


def address(text):
    """Keep only an explicit street and house number; do not guess the city."""
    found = re.search(
        r"\b(?:улица|ул\.?|проспект|пр-т|переулок|пер\.?|площадь|пл\.?)\s+[А-ЯЁа-яёІіЎў\- ]{2,55}?,?\s+(?:дом\s+|д\.\s*)?\d{1,4}(?:/\d+)?[а-яА-Я]?\b",
        text,
        re.I,
    )
    return found[0] if found else ""
