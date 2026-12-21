"""Look up candidate metadata; leave unknowns blank."""
import base64, os, re, html
from urllib.parse import quote, urlencode, urlparse
from urllib.request import Request, urlopen

def photo(title,request):
    try:
        data=request('https://ru.wikipedia.org/api/rest_v1/page/summary/'+quote(title.strip().replace(' ','_'),safe=''))
        thumb=data['thumbnail']['source']
        if urlparse(thumb).netloc not in ('thumb.wikimedia.org','upload.wikimedia.org'):return {}
        with urlopen(Request(thumb,headers={'User-Agent':'KudaShoditPair/1.0'}),timeout=10) as f:raw=f.read(440001)
        if not raw.startswith(b'\xff\xd8') or len(raw)>440000:return {}
        return {'photo':'data:image/jpeg;base64,'+base64.b64encode(raw).decode(),
                'credit':'https://commons.wikimedia.org/wiki/File:'+thumb.split('/')[-2]}
    except (OSError,ValueError,KeyError):return {}

def lookup(name,city,request):
    return photo(name,request)
