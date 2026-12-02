// Reproduce solo el hook seleccionado; una demo por vez en perfiles/biblioteca.
{
 const players=Array.from(document.querySelectorAll<HTMLAudioElement>('[data-preview-hook]'));
 for(const audio of players){
  const start=Number(audio.dataset.start),end=Number(audio.dataset.end);
  audio.addEventListener('loadedmetadata',()=>{audio.currentTime=start;});
  audio.addEventListener('play',()=>{for(const other of players)if(other!==audio)other.pause();if(audio.currentTime<start||audio.currentTime>=end)audio.currentTime=start;});
  audio.addEventListener('timeupdate',()=>{if(audio.currentTime>=end){audio.pause();audio.currentTime=start;}});
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)players.forEach(a=>a.pause());});
}

// Portadas compartidas entre el feed y la biblioteca; los clics no salen a Deezer.
{
 const artworkRoot=document.querySelector<HTMLElement>('[data-feed-stream]');
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);void loadArtwork(entry.target as HTMLElement);}},{root:artworkRoot,rootMargin:'120px',threshold:.05});
 function observeArtwork(card:HTMLElement){if(card.dataset.artworkLoaded==='pending')delete card.dataset.artworkLoaded;if(!card.dataset.artworkLoaded)observer.observe(card);}
 async function loadArtwork(card:HTMLElement){if(card.dataset.artworkLoaded)return;card.dataset.artworkLoaded='pending';try{const params=new URLSearchParams({genre:card.dataset.artworkGenre??'',project:card.dataset.projectId??''}),response=await fetch('/feed/artwork?'+params,{headers:{Accept:'application/json'},cache:'no-store'});if(response.status===204){card.dataset.artworkLoaded='fallback';return;}if(!response.ok)throw new Error();const artwork=await response.json() as {imageUrl:string;title:string;creator:string;provider:'Deezer'|'Openverse';license?:string;licenseUrl?:string;sourceUrl:string},imageUrl=new URL(artwork.imageUrl);if(imageUrl.protocol!=='https:'||!artwork.sourceUrl.startsWith('https://')||artwork.provider==='Openverse'&&!artwork.licenseUrl?.startsWith('https://'))throw new Error();const photo=card.querySelector<HTMLElement>('[data-artwork-background]'),thumb=card.querySelector<HTMLImageElement>('[data-artwork-thumb]'),source=card.querySelector<HTMLAnchorElement>('[data-artwork-source]'),license=card.querySelector<HTMLAnchorElement>('[data-artwork-license]'),credit=card.querySelector<HTMLElement>('[data-artwork-credit]');if(!photo||!thumb||!source||!license||!credit)throw new Error();const preload=new Image();preload.referrerPolicy='no-referrer';preload.src=imageUrl.href;await preload.decode();photo.style.backgroundImage=`linear-gradient(145deg,#9b7aff24,#14121e40),url("${imageUrl.href}")`;thumb.src=imageUrl.href;thumb.hidden=false;if(artwork.provider==='Deezer'){source.removeAttribute('href');source.removeAttribute('target');source.textContent=`${artwork.title} · ${artwork.creator}`;license.hidden=true;}else{source.href=artwork.sourceUrl;source.textContent=`Foto: ${artwork.creator}`;license.href=artwork.licenseUrl!;license.textContent=artwork.license??'Licencia';}credit.hidden=false;card.dataset.artworkLoaded='loaded';}catch{card.dataset.artworkLoaded='fallback';}}
 for(const card of document.querySelectorAll<HTMLElement>('.feed-card[data-artwork-genre]'))observeArtwork(card);
 const recycledArtwork=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node instanceof HTMLElement){if(node.matches('.feed-card[data-artwork-genre]'))observeArtwork(node);for(const card of node.querySelectorAll<HTMLElement>('.feed-card[data-artwork-genre]'))observeArtwork(card);}});
 if(artworkRoot)recycledArtwork.observe(artworkRoot,{childList:true,subtree:true});
 window.addEventListener('pagehide',()=>{observer.disconnect();recycledArtwork.disconnect();});
}

for(const input of document.querySelectorAll<HTMLInputElement>('[data-release-audio]')){
 const form=input.closest<HTMLFormElement>('form')!,status=form.querySelector<HTMLElement>('[data-release-status]')!,path=form.querySelector<HTMLInputElement>('[data-release-path]')!,name=form.querySelector<HTMLInputElement>('[data-release-name]')!;
 let uploading=false;
 input.addEventListener('change',async()=>{
  const file=input.files?.[0];path.value='';name.value='';if(!file)return;
  if(file.size>10*1024*1024){status.textContent='El audio final debe pesar 10 MB o menos.';input.value='';return;}
  uploading=true;status.textContent='Preparando subida segura…';
  try{const csrf=form.querySelector<HTMLInputElement>('input[name="csrf"]')!.value,id=form.action.match(/\/collaborations\/(\d+)/)?.[1];if(!id)throw new Error('Colaboración inválida.');const response=await fetch('/collaborations/'+id+'/release-upload-ticket',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:new URLSearchParams({csrf,fileName:file.name,mimeType:file.type||(/\.wav$/i.test(file.name)?'audio/wav':'audio/mpeg')})}),ticket=await response.json() as {error?:string;signedUrl?:string;path?:string;publicKey?:string};if(!response.ok||!ticket.signedUrl||!ticket.path||!ticket.publicKey)throw new Error(ticket.error||'No se pudo preparar el audio.');const upload=await fetch(ticket.signedUrl,{method:'PUT',headers:{apikey:ticket.publicKey,'x-upsert':'false','content-type':file.type||(/\.wav$/i.test(file.name)?'audio/wav':'audio/mpeg')},body:file});if(!upload.ok)throw new Error('Supabase Storage rechazó el audio final.');path.value=ticket.path;name.value=file.name;status.textContent='Audio final guardado en Supabase Storage.';}catch(error){status.textContent=error instanceof Error?error.message:'No se pudo subir el audio.';input.value='';}finally{uploading=false;}
 });
 form.addEventListener('submit',event=>{if(uploading){event.preventDefault();status.textContent='Espera a que termine la subida del audio.';}else if(input.files?.length&&!path.value){event.preventDefault();status.textContent='Vuelve a seleccionar el audio para subirlo.';}});
}
{
 const link=document.querySelector<HTMLButtonElement>('.masthead__inbox[data-notification-toggle]');
 if(link){
  const badge=link.querySelector<HTMLElement>('[data-notification-count]');
  const refresh=async()=>{if(document.hidden)return;try{const response=await fetch('/notifications/count',{headers:{Accept:'application/json'}});if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))return;const {count}=await response.json() as {count:number};if(Number.isSafeInteger(count)&&count>=0&&badge){badge.textContent=count>99?'99+':String(count);badge.hidden=count===0;link.setAttribute('aria-label',count?count+' notificaciones sin leer':'Notificaciones');}}catch{/* La navegación sigue disponible sin contador. */}};
  void refresh();const timer=window.setInterval(()=>void refresh(),60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});window.addEventListener('pagehide',()=>clearInterval(timer));
 }
}
