const p=new URLSearchParams(location.search);
const type=p.get('type')==='drama'?'drama':'title';
const rawId=(p.get('id')||'').slice(0,60);const id=/^[A-Za-z0-9_-]+$/.test(rawId)?rawId:'';
const deep='maxmovies://'+type+'/'+encodeURIComponent(id);
document.getElementById('open').href=deep;
if(type==='title'&&id){fetch('/api/detail?id='+encodeURIComponent(id)).then(r=>r.json()).then(j=>{
 const t=j?.data?.item; if(t){document.getElementById('title').textContent=t.title;
 document.title=t.title+' — MaxMovies';
 if(t.cover&&String(t.cover).startsWith('https://')){const im=document.getElementById('cover');im.src=t.cover;im.style.display='block';}
 const meta=[t.year,t.rating?'★ '+t.rating:'',t.genre,t.isSeries?'Series':'Movie'].filter(Boolean).join(' • ');
 document.getElementById('meta').textContent=meta;
 if(t.description)document.getElementById('desc').textContent=t.description.slice(0,320);
 const seasons=(j.data.seasons||[]).length;
 document.getElementById('msg').textContent=((t.appointmentDate||p.get('soon'))?'Coming '+(t.appointmentDate||p.get('soon')).slice(0,10)+' — get notified in the app. ':'Watch '+(t.isSeries?'this series':'this movie')+' in the MaxMovies app.')+(seasons?' '+seasons+' season'+(seasons>1?'s':'')+' listed.':'');}
}).catch(()=>{});}
// Try to open the app once; if not installed the page stays as fallback.
if(id&&/Android/i.test(navigator.userAgent)){setTimeout(()=>{location.href=deep;},600);}
