import {getMatcher} from './cardMatcher.mjs';
import {readCardText,releaseOCR} from './local-ocr.mjs';
import {verifyMatch} from './verify-match.mjs';
const $=id=>document.getElementById(id), matcher=getMatcher(), video=$('video'), stage=$('stage'), guide=$('guide');
const status=s=>$('status').textContent=s;
let stream=null, generation=0, busy=false, ready=false, queue=new Map(), pending=null, sending=false;
function controls(){ $('start').disabled=!ready||!!stream||busy; $('stop').disabled=!stream&&!busy; $('scan').disabled=!stream||video.readyState<2||busy||!!pending||sending; $('send').disabled=!queue.size||sending; $('copy').disabled=!queue.size; $('clear').disabled=!queue.size||sending; }
function fit(){if(!video.videoWidth)return;const r=video.getBoundingClientRect();const h=Math.min(r.height*.78,r.width*.78*88/63);guide.style.height=h+'px';guide.style.width=h*63/88+'px';controls();}
function stop(){clearMatch();generation++;releaseOCR();if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;stage.hidden=true;busy=false;controls();}
async function start(){const g=++generation;busy=true;controls();try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires HTTPS or localhost.');const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});if(g!==generation){s.getTracks().forEach(t=>t.stop());return;}stream=s;stage.hidden=false;video.srcObject=s;await video.play();if(g!==generation)return;fit();status('Align one card and tap the camera preview.');}catch(e){if(g===generation){stop();status('Camera unavailable: '+e.message);}}finally{if(g===generation){busy=false;controls();}}}
function clearMatch(){pending=null;$('matches').replaceChildren();$('matches').hidden=true;controls();}
function artworkFor(code){
  try{
    const card=window.parent!==window?window.parent.RiftboundApp?.getCard?.(code):null;
    if(!card?.imageUrl)return '';
    const url=new URL(card.imageUrl,window.parent.location.href);
    return url.protocol==='https:'||url.origin===location.origin?url.href:'';
  }catch{return '';}
}
function showMatch(r){
  pending=r;
  const div=document.createElement('div');div.className='match';
  const visual=document.createElement('div');visual.className='match-visual';
  const image=artworkFor(r.card.id);
  const fallback=document.createElement('span');fallback.className='image-fallback';fallback.textContent='Card image unavailable';
  if(image){
    const img=document.createElement('img');img.className='match-image';img.alt=r.card.name;img.referrerPolicy='no-referrer';img.addEventListener('error',()=>{img.replaceWith(fallback);},{once:true});img.src=image;visual.append(img);
  }else visual.append(fallback);
  const info=document.createElement('div');info.className='match-copy';
  const label=document.createElement('small');label.textContent='Best match';
  const title=document.createElement('strong');title.textContent=r.card.name;
  const meta=document.createElement('small');meta.textContent=r.card.id+' · '+r.evidence;
  const confirm=document.createElement('button');confirm.className='match-confirm';confirm.textContent='Confirm';
  confirm.onclick=()=>{if(sending||pending!==r)return;const c=r.card;const existing=queue.get(c.id);queue.set(c.id,{code:c.id,name:c.name,qty:Math.min(9999,(existing?.qty||0)+1)});clearMatch();renderQueue();status('Confirmed. Align the next card and tap the camera.');};
  const retry=document.createElement('button');retry.className='match-retry';retry.textContent='Not this card';retry.onclick=()=>{if(pending!==r)return;clearMatch();status('Align the card again and tap the camera to rescan.');};
  info.append(label,title,meta,confirm,retry);div.append(visual,info);$('matches').replaceChildren(div);$('matches').hidden=false;controls();
}
async function scan(){
  if(!stream||busy||pending||sending||video.readyState<2)return;
  const epoch=generation;busy=true;controls();let canvas;
  try{
    const v=video.getBoundingClientRect(),g=guide.getBoundingClientRect();
    const sx=(g.left-v.left+3)*video.videoWidth/v.width,sy=(g.top-v.top+3)*video.videoHeight/v.height;
    const sw=(g.width-6)*video.videoWidth/v.width,sh=(g.height-6)*video.videoHeight/v.height;
    canvas=document.createElement('canvas');canvas.width=630;canvas.height=880;
    canvas.getContext('2d').drawImage(video,sx,sy,sw,sh,0,0,630,880);
    const ranked=matcher.identify(canvas,matcher.cards.length);
    const read=await readCardText(canvas,s=>{if(epoch===generation)status(s);});
    if(epoch!==generation)return;
    const top=verifyMatch(read,ranked);
    if(top){showMatch(top);status('Check the exact printing before confirming.');}
    else{clearMatch();status('Unable to identify confidently. Align the whole card, hold steady and tap again.');}
  }catch(e){if(epoch===generation)status('Scan unavailable: '+e.message);}
  finally{if(canvas)canvas.width=canvas.height=0;for(const k of ['_eqCanvas','_flipCanvas','_tmpCanvas'])if(matcher[k]){const c=matcher[k];c.getContext('2d').clearRect(0,0,c.width,c.height);}if(epoch===generation){busy=false;controls();}}
}
function renderQueue(){const rows=[];for(const item of queue.values()){const d=document.createElement('div');d.className='queued';const s=document.createElement('span');s.textContent=item.qty+' × '+item.name+' ('+item.code+')';const b=document.createElement('button');b.textContent='Remove one';b.disabled=sending;b.onclick=()=>{if(sending)return;if(--item.qty<=0)queue.delete(item.code);renderQueue();};d.append(s,b);rows.push(d);} $('queue').replaceChildren(...rows);$('export').value=[...queue.values()].map(x=>x.code+' x'+x.qty).join('\n');controls();}
$('start').onclick=start;$('stop').onclick=()=>{stop();status('Camera stopped.');};$('scan').onclick=scan;$('clear').onclick=()=>{queue.clear();renderQueue();};$('copy').onclick=async()=>{$('export').hidden=false;$('export').select();try{await navigator.clipboard.writeText($('export').value);status('Copied card codes.');}catch{status('Select and copy the displayed codes manually.');}};
$('send').hidden=window.parent===window;
$('send').onclick=()=>{if(sending||!queue.size)return;stop();sending=true;renderQueue();window.parent.postMessage({type:'vault-private-scan-review',entries:[...queue.values()].map(({code,qty})=>({code,qty}))},location.origin);};
window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='vault-private-scan-result')return;sending=false;if(Array.isArray(e.data.added))for(const code of e.data.added)queue.delete(code);renderQueue();status(e.data.message||'Review finished.');});
video.addEventListener('loadedmetadata',fit);video.addEventListener('canplay',controls);window.addEventListener('resize',fit);window.addEventListener('pagehide',stop);document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});controls();
const timeout=new Promise((_,reject)=>setTimeout(()=>reject(Error('Reference index timed out.')),15000));
Promise.race([matcher.initialize(),timeout]).then(()=>{ready=matcher.cards.length>0;status(ready?'Ready: '+matcher.cards.length+' indexed printings.':'Empty reference index.');controls();}).catch(e=>{status('Scanner unavailable: '+e.message+' Build the reference index first.');controls();});
