// Conservative text verification. Artwork alone never authorizes a suggestion.
export const normalize=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function footerCodes(text){
  const t=String(text||'').toLowerCase().replace(/[‐‑–—]/g,'-');
  const out=[];
  // Printed set, number and total. Require the entire pattern to avoid rules text.
  for(const m of t.matchAll(/\b([a-z]{3})\s*[-·|:]?\s*(\d{1,3})([a-z*]?)\s*[/|]\s*(\d{2,3})\b/g)){
    out.push({set:m[1],number:Number(m[2]),suffix:m[3],total:Number(m[4])});
  }
  return out;
}
function cardCode(id){
  const m=String(id).toLowerCase().match(/^([a-z]{3})-(\d{1,3})([a-z*]?)(?:-(star))?-(\d{2,3})(?:$|-)/);
  return m?{set:m[1],number:Number(m[2]),suffix:m[4]?'*':m[3],total:Number(m[5])}:null;
}
function containsName(text,name){
  const n=normalize(name);if(n.length<3)return false;
  return (' '+normalize(text)+' ').includes(' '+n+' ');
}
export function verifyMatch({title='',footer=''},ranked){
  if(!Array.isArray(ranked)||!ranked.length)return null;
  const codes=footerCodes(footer),named=ranked.filter(x=>containsName(title,x.card.name));
  const longest=Math.max(0,...named.map(x=>normalize(x.card.name).length));
  // Do not let a shorter card name embedded in a longer name win.
  const names=named.filter(x=>normalize(x.card.name).length===longest);
  if(codes.length){
    const hits=ranked.filter(x=>{const c=cardCode(x.card.id);return c&&codes.some(k=>k.set===c.set&&k.number===c.number&&k.suffix===c.suffix&&k.total===c.total);});
    if(hits.length===1){
      if(names.length&&!names.some(x=>x.card.id===hits[0].card.id))return null;
      return {...hits[0],evidence:names.length?'Name and collector number':'Collector number'};
    }
    // A readable but conflicting footer must not be ignored.
    return null;
  }
  // Require an exact printed name and compatible artwork; ambiguous printings are rejected.
  if(names.length===1&&names[0].similarity>=.72)return {...names[0],evidence:'Printed name and artwork'};
  return null;
}
