"""Generate local reference features from PUBLIC catalog images only; never camera data."""
import io, json, pathlib, re, sys, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps
ROOT=pathlib.Path(__file__).resolve().parents[1]
raw=json.loads((ROOT/'data/cards.json').read_text(encoding='utf-8'))
cards=raw if isinstance(raw,list) else raw['cards']
def process(c):
    code=str(c.get('cardCode') or c.get('code') or c.get('id') or '')
    url=c.get('imageUrl') or c.get('image_url') or ''
    if not code or not url: return None
    try:
        if urllib.parse.urlsplit(url).scheme!='https': return None
        req=urllib.request.Request(url,headers={'User-Agent':'Vault-reference-index/1.0'})
        with urllib.request.urlopen(req,timeout=20) as response:
            if urllib.parse.urlsplit(response.geturl()).scheme!='https': return None
            data=response.read(12_000_001)
        if len(data)>12_000_000: return None
        with Image.open(io.BytesIO(data)) as im:
            im=ImageOps.exif_transpose(im).convert('RGB')
            typ=str(c.get('cardType') or c.get('type') or '').lower()
            number=str(c.get('cardNumber') or c.get('collectorNumber') or '')
            if im.width>im.height: im=im.transpose(Image.Transpose.ROTATE_270)
            bottom=.95 if 'battlefield' in typ or re.search(r'\d+[a-z*]+(?:/|$)',number,re.I) or 'star' in code.lower() else (.85 if 'legend' in typ else .55)
            w,h=im.size
            crop=im.crop((round(w*.05),round(h*.05),round(w*.95),round(h*bottom)))
            crop=Image.merge('RGB',tuple(ImageOps.equalize(ch) for ch in crop.split()))
            grid=crop.resize((8,8),Image.Resampling.BOX)
            f=[round(v/255,4) for pixel in grid.getdata() for v in pixel]
            return dict(id=code,name=c.get('fullName') or c.get('name') or code,artBottom=bottom,f=f)
    except Exception as e:
        print('Skipped',code,type(e).__name__,file=sys.stderr);return None
with ThreadPoolExecutor(max_workers=6) as pool:
    rows=[r for r in pool.map(process,cards) if r]
unique={r['id']:r for r in rows}
if not unique or len(unique)<len(cards)*.8: raise SystemExit(f'Insufficient coverage: {len(unique)}/{len(cards)}; scanner not published.')
out=ROOT/'private-scanner/card-hashes.json'
out.write_text(json.dumps({'gridSize':8,'cards':list(unique.values())},separators=(',',':')),encoding='utf-8')
print(f'Indexed {len(unique)}/{len(cards)} catalog cards')
