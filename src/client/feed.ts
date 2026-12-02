{
  const feedStream = document.querySelector<HTMLElement>('[data-feed-stream]');
  if (feedStream) {
    const stream = feedStream;
    const reduceMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
    const attached = new WeakSet<HTMLElement>();
    const loadTimers = new WeakMap<HTMLElement,number>();
    const slowTimers = new WeakMap<HTMLElement,number>();
    // Two actual, visually hidden <audio> elements are enough for this feed:
    // one plays the selected card while the other warms the next track.
    const playerPool=[new Audio(),new Audio()];
    for(const player of playerPool){player.hidden=true;player.setAttribute('aria-hidden','true');player.preload='none';document.body.append(player);}
    const playerByCard=new WeakMap<HTMLElement,HTMLAudioElement>();
    const cardByPlayer=new Map<HTMLAudioElement,HTMLElement>();
    const sourceByCard=new WeakMap<HTMLElement,string>();
    type RecycledCard={id:string;index:number;markup:string};
    const recycledGroups=new Map<HTMLElement,RecycledCard[]>();
    let totalCards=0;
    let active: HTMLElement | null = null;
    let activePlayer=playerPool[0];
    let standbyPlayer=playerPool[1];
    let currentIndex = 0;
    let wantPlayback = false;
    let initialAudioPending = true;
    let initialCard:HTMLElement|null = null;
    let loading = false;
    let loadFailed = false;
    let frame = 0;
    const cards = () => Array.from(stream.querySelectorAll<HTMLElement>('[data-feed-card]'));
    const audioOf = (card: HTMLElement) => playerByCard.get(card)??activePlayer;
    function restoreGroup(spacer:HTMLElement){
      const group=recycledGroups.get(spacer);if(!group)return;
      const fragment=document.createDocumentFragment();
      for(const item of group){const template=document.createElement('template');template.innerHTML=item.markup;const card=template.content.firstElementChild as HTMLElement|null;if(!card)continue;card.dataset.feedIndex=String(item.index);fragment.append(card);}
      spacer.replaceWith(fragment);recycledGroups.delete(spacer);attach();
    }
    function restoreVirtualizedNear(){
      const bounds=stream.getBoundingClientRect();
      for(const spacer of recycledGroups.keys()){const rect=spacer.getBoundingClientRect();if(rect.bottom>=bounds.top-bounds.height&&rect.top<=bounds.bottom+bounds.height){restoreGroup(spacer);break;}}
    }
    function recycleDistantCards(){
      const mounted=cards();if(mounted.length<=10||currentIndex<6)return;
      const old=mounted.filter(card=>Number(card.dataset.feedIndex)<currentIndex-2).slice(0,4);if(old.length<4)return;
      const items=old.map(card=>({id:card.dataset.projectId??'',index:Number(card.dataset.feedIndex),markup:card.outerHTML}));
      const spacer=document.createElement('div');spacer.className='feed-virtual-spacer';spacer.setAttribute('aria-hidden','true');spacer.style.flex=`0 0 ${items.length*100}%`;spacer.style.height=`${items.length*100}%`;
      old[0].before(spacer);recycledGroups.set(spacer,items);old.forEach(card=>{activeObserver.unobserve(card);const player=playerByCard.get(card);if(player)releasePlayer(player);loadingState(card,false);card.remove();});
    }
    function releasePlayer(player:HTMLAudioElement){
      const owner=cardByPlayer.get(player);
      if(owner)playerByCard.delete(owner);
      cardByPlayer.delete(player);
      player.pause();player.removeAttribute('src');player.preload='none';player.load();
    }
    function assignPlayer(card:HTMLElement,player:HTMLAudioElement,preload:'auto'|'metadata'='auto'){
      const existing=playerByCard.get(card);
      if(existing===player){player.preload=preload;return player;}
      if(existing)return existing;
      releasePlayer(player);
      const source=sourceByCard.get(card);
      if(!source)return player;
      player.preload=preload;player.src=source;
      playerByCard.set(card,player);cardByPlayer.set(player,card);player.load();
      return player;
    }
    function bindPlayerEvents(player:HTMLAudioElement){
      const owner=()=>cardByPlayer.get(player);
      player.addEventListener('loadedmetadata',()=>{const card=owner();if(card)start(card);});
      player.addEventListener('canplay',()=>{const card=owner();if(card)start(card);});
      player.addEventListener('play',()=>{const card=owner();if(!card)return;if(card!==active||!wantPlayback||document.hidden)player.pause();sync(card);});
      player.addEventListener('playing',()=>{const card=owner();if(card===active&&wantPlayback){initialAudioPending=false;loadingState(card,false);message(card,'');}});
      player.addEventListener('pause',()=>{const card=owner();if(card){if(card===active&&!wantPlayback)loadingState(card,false);sync(card);}});
      player.addEventListener('timeupdate',()=>{const card=owner();if(card)sync(card);});
      player.addEventListener('ended',()=>{const card=owner();if(card===active&&wantPlayback){player.currentTime=Number(card.dataset.start);start(card);}});
      player.addEventListener('error',()=>{const card=owner();if(!card)return;if(card===active){initialAudioPending=false;wantPlayback=false;loadingState(card,false);}message(card,'La demo no está disponible. Puede haber sido retirada.');const retry=card.querySelector<HTMLButtonElement>('[data-feed-retry-inline]');if(retry)retry.hidden=false;sync(card);});
    }
    const message = (card: HTMLElement, text: string) => { card.querySelector<HTMLElement>('[data-feed-message]')!.textContent = text; };
    const loadingState = (card:HTMLElement,isLoading:boolean) => {
      const wasLoading=card.classList.contains('feed-card--loading');
      card.classList.toggle('feed-card--loading',isLoading);
      card.setAttribute('aria-busy',String(isLoading));
      const overlay=card.querySelector<HTMLElement>('[data-feed-loading]');
      overlay?.setAttribute('aria-hidden',String(!isLoading));
      const timer=loadTimers.get(card);
      const slowTimer=slowTimers.get(card);
      const retry=card.querySelector<HTMLButtonElement>('[data-feed-retry-inline]');
      if(!isLoading){
        card.classList.remove('feed-card--load-slow');
        if(timer!==undefined){window.clearTimeout(timer);loadTimers.delete(card);}
        if(slowTimer!==undefined){window.clearTimeout(slowTimer);slowTimers.delete(card);}
        const title=card.querySelector<HTMLElement>('[data-loading-title]');
        const detail=card.querySelector<HTMLElement>('[data-loading-detail]');
        if(title)title.textContent='Preparando tu sesión';
        if(detail)detail.textContent='Cargando el audio';
        if(retry)retry.hidden=true;
      }else if(!wasLoading){
        card.classList.remove('feed-card--load-slow');
        const timeout=window.setTimeout(()=>{
          if(!card.classList.contains('feed-card--loading'))return;
          initialAudioPending=false;
          loadingState(card,false);
          message(card,'El audio sigue cargando en segundo plano.');
          watchSlow(card);
          loadTimers.delete(card);
        },1800);
        loadTimers.set(card,timeout);
      }
    };
    function watchSlow(card:HTMLElement){
      if(slowTimers.has(card))return;
      const timeout=window.setTimeout(()=>{
        if((playerByCard.get(card)?.readyState??0)<2){
          card.classList.add('feed-card--load-slow');
          message(card,'La pista está tardando más de lo normal.');
          const retry=card.querySelector<HTMLButtonElement>('[data-feed-retry-inline]');
          if(retry)retry.hidden=false;
        }
        slowTimers.delete(card);
      },8000);
      slowTimers.set(card,timeout);
    }
    const clock = (seconds: number) => Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
    function prime(card:HTMLElement){
      const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
      const preload=card===active?'auto':connection?.saveData||connection?.effectiveType==='2g'?'metadata':'auto';
      const existing=playerByCard.get(card);
      // Calling load() after loadedmetadata restarts the media request and
      // can prevent a slow MP3 from ever reaching canplay.
      if(existing){existing.preload=preload;return;}
      assignPlayer(card,card===active?activePlayer:standbyPlayer,preload);
    }
    function reset(card:HTMLElement){
      const audio=playerByCard.get(card);
      if(audio){
      audio.pause();
      audio.currentTime=Number(card.dataset.start)||0;
      audio.preload='none';
      }
      loadingState(card,false);
      sync(card);
    }
    function updateControls() {
      const previous = document.querySelector<HTMLButtonElement>('[data-feed-previous]');
      const next = document.querySelector<HTMLButtonElement>('[data-feed-next]');
      if (previous) previous.disabled = !totalCards || currentIndex<=0;
      if (next) next.disabled = !totalCards || currentIndex>=totalCards-1 && !stream.querySelector('[data-feed-more]');
      const counter = document.querySelector<HTMLElement>('[data-feed-counter]');
      if (counter) counter.textContent = currentIndex<0 ? 'CREAR' : totalCards ? String(currentIndex+1).padStart(2,'0')+' / '+String(totalCards).padStart(2,'0') : '';
    }
    function sync(card: HTMLElement) {
      const audio = playerByCard.get(card);
      const playing = !!audio&&!audio.paused && card===active && wantPlayback && !document.hidden;
      card.classList.toggle('feed-card--playing',playing);
      card.querySelector<HTMLButtonElement>('[data-feed-play]')!.setAttribute('aria-pressed',String(playing));
      card.querySelector<HTMLElement>('[data-play-label]')!.textContent = playing ? 'Pausar hook' : 'Escuchar hook';
      const elapsed = Math.max(0,Math.min(Number(card.dataset.end)-Number(card.dataset.start),(audio?.currentTime??Number(card.dataset.start))-Number(card.dataset.start)));
      card.querySelector<HTMLProgressElement>('[data-feed-progress]')!.value = elapsed;
      card.querySelector<HTMLOutputElement>('[data-feed-time]')!.textContent = clock(elapsed);
    }
    function tick() {
      if (!active || !wantPlayback || document.hidden) return;
      const audio=audioOf(active);
      if (!audio.paused) {
        const start=Number(active.dataset.start), end=Number(active.dataset.end);
        if (audio.currentTime>=end-0.025 || audio.currentTime<start-0.05) audio.currentTime=start;
        sync(active);
      }
      frame=requestAnimationFrame(tick);
    }
    function watch() { cancelAnimationFrame(frame); frame=requestAnimationFrame(tick); }
    function start(card: HTMLElement) {
      if (card!==active || !wantPlayback || document.hidden) return;
      const audio=playerByCard.get(card)??assignPlayer(card,activePlayer,'auto');
      if (audio.readyState<2) {
        const showInitialSkeleton=initialAudioPending&&card===initialCard;
        loadingState(card,showInitialSkeleton);
        message(card,'');
        if(!showInitialSkeleton)watchSlow(card);
        prime(card);
        return;
      }
      const first=Number(card.dataset.start), end=Number(card.dataset.end);
      if (audio.duration<end || !Number.isFinite(audio.duration)) { if(card===active){initialAudioPending=false;loadingState(card,false);message(card,'Esta demo no tiene un hook disponible.');wantPlayback=false;} return; }
      if (audio.currentTime<first || audio.currentTime>=end) audio.currentTime=first;
      audio.play().then(()=>{
        if (card!==active || !wantPlayback || document.hidden) audio.pause();
        else { initialAudioPending=false;loadingState(card,false);message(card,'');sync(card);watch(); }
      }).catch(()=>{
        if (card!==active) return;
        loadingState(card,false);
        wantPlayback=false;
        message(card,'Toca para activar el sonido.');
        sync(card);
      });
    }
    function select(card: HTMLElement | null) {
      if (card===active) return;
      cancelAnimationFrame(frame);
      for (const candidate of cards()) {
        if (candidate!==card) reset(candidate);
      }
      active=card;
      for (const candidate of cards()) {
        candidate.classList.toggle('feed-card--active',candidate===card);
        candidate.classList.toggle('feed-card--after',Number(candidate.dataset.feedIndex)>Number(card?.dataset.feedIndex));
        candidate.inert=!!card && candidate!==card;
      }
      if (card) {
        currentIndex=Number(card.dataset.feedIndex);
        // Cada tarjeta nueva del feed inicia su hook automáticamente.
        // Una pausa manual se mantiene mientras esa tarjeta siga activa.
        wantPlayback=true;
        const cached=playerByCard.get(card);
        if(cached&&cached!==activePlayer){const previousPlayer=activePlayer;activePlayer=cached;standbyPlayer=previousPlayer;}
        if(!playerByCard.has(card))assignPlayer(card,activePlayer,'auto');
        const audio=audioOf(card);
        audio.currentTime=Number(card.dataset.start)||0;
        if(initialAudioPending&&initialCard===null)initialCard=card;
        if(initialAudioPending&&initialCard!==card){initialAudioPending=false;if(initialCard)loadingState(initialCard,false);}
        loadingState(card,initialAudioPending&&card===initialCard);
        prime(card);
        const next=cards().find(candidate=>Number(candidate.dataset.feedIndex)===currentIndex+1);
        if(next)prime(next);
        start(card);
      }
      updateControls();
      recycleDistantCards();
    }
    function toggle(card: HTMLElement) {
      if (card!==active) select(card);
      const audio=audioOf(card);
      if (!audio.paused) { wantPlayback=false; audio.pause(); sync(card); }
      else { wantPlayback=true; start(card); }
    }
    function nearest() {
      const bounds=stream.getBoundingClientRect(),middle=bounds.top+bounds.height/2;
      const closest=cards().sort((a,b)=>Math.abs(a.getBoundingClientRect().top+a.getBoundingClientRect().height/2-middle)-Math.abs(b.getBoundingClientRect().top+b.getBoundingClientRect().height/2-middle))[0];
      select(closest??null);
    }
    let scrollFrame=0;
    stream.addEventListener('scroll',()=>{restoreVirtualizedNear();cancelAnimationFrame(scrollFrame);scrollFrame=requestAnimationFrame(nearest);},{passive:true});
    // Scroll events can be coalesced or delivered to an ancestor on touch
    // devices. Intersection tracking makes active-card selection reliable.
    const activeObserver=new IntersectionObserver(entries=>{
      const best=entries.filter(entry=>entry.isIntersecting&&entry.intersectionRatio>=.58).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];
      if(best)select(best.target as HTMLElement);
    },{root:stream,threshold:[.58,.72,.9]});
    window.addEventListener('resize',()=>{
      nearest();
    });
    function attach() {
      for (const card of cards()) {
        if (attached.has(card)) continue;
        attached.add(card);
        const markupAudio=card.querySelector<HTMLAudioElement>('[data-feed-audio]')!;
        const source=markupAudio.querySelector<HTMLSourceElement>('source')!;
        sourceByCard.set(card,source.dataset.src!);
        if(card.dataset.feedIndex===undefined)card.dataset.feedIndex=String(totalCards++);
        else totalCards=Math.max(totalCards,Number(card.dataset.feedIndex)+1);
        activeObserver.observe(card);
        markupAudio.controls=false;markupAudio.preload='none';
        card.classList.add('feed-card--enhanced');
        card.querySelector('[data-feed-play]')!.addEventListener('click',()=>toggle(card));
        card.querySelector<HTMLButtonElement>('[data-feed-retry-inline]')?.addEventListener('click',event=>{
          event.stopPropagation();
          if(card!==active)select(card);
          wantPlayback=true;
          initialAudioPending=false;
          loadingState(card,false);
          message(card,'');
          const audio=playerByCard.get(card)??assignPlayer(card,activePlayer,'auto');
          audio.pause();
          audio.currentTime=Number(card.dataset.start)||0;
          audio.load();
          start(card);
        });
      }
      updateControls();
    }
    function move(direction: number) {
      const targetIndex=Math.max(0,Math.min(totalCards-1,currentIndex+direction));
      let target=cards().find(card=>Number(card.dataset.feedIndex)===targetIndex);
      if(!target){for(const [spacer,items] of recycledGroups)if(items.some(item=>item.index===targetIndex)){restoreGroup(spacer);break;}target=cards().find(card=>Number(card.dataset.feedIndex)===targetIndex);}
      target?.scrollIntoView({behavior:reduceMotion.matches?'instant':'smooth',block:'center'});
    }
    document.querySelector('[data-feed-previous]')?.addEventListener('click',()=>move(-1));
    document.querySelector('[data-feed-next]')?.addEventListener('click',()=>move(1));
    stream.addEventListener('keydown',event=>{
      if ((event.target as HTMLElement).closest('button,a,input,textarea,select,[contenteditable]') || event.ctrlKey || event.metaKey || event.altKey) return;
      if (['ArrowRight','ArrowLeft','ArrowDown','PageDown','ArrowUp','PageUp'].includes(event.key)) {event.preventDefault();move(['ArrowRight','ArrowDown','PageDown'].includes(event.key)?1:-1);}
    });
    document.addEventListener('keydown',event=>{
      if(event.code!=='Space'||event.repeat||event.ctrlKey||event.metaKey||event.altKey)return;
      const target=event.target as HTMLElement|null;
      if(target?.closest('input,textarea,select,button,a,audio,[contenteditable="true"],[role="dialog"]'))return;
      if(!active)return;
      event.preventDefault();
      toggle(active);
    },{capture:true});
    let wheelLocked=false;
    stream.addEventListener('wheel',event=>{
      if(window.matchMedia('(hover: hover) and (pointer: fine)').matches && Math.abs(event.deltaY)>Math.abs(event.deltaX)){
        event.preventDefault();if(wheelLocked||Math.abs(event.deltaY)<12)return;
        wheelLocked=true;move(event.deltaY>0?1:-1);window.setTimeout(()=>wheelLocked=false,620);
      }
    },{passive:false});
    const drawer=document.querySelector<HTMLElement>('[data-feed-drawer]');
    const openDrawer=()=>{if(!drawer)return;drawer.inert=false;drawer.setAttribute('aria-hidden','false');document.body.classList.add('feed-page--create-open');drawer.querySelector<HTMLButtonElement>('[data-feed-drawer-close]')?.focus();};
    const closeDrawer=()=>{if(!drawer)return;document.body.classList.remove('feed-page--create-open');drawer.setAttribute('aria-hidden','true');drawer.inert=true;};
    drawer?.querySelector('[data-feed-drawer-close]')?.addEventListener('click',closeDrawer);
    let touchStart:{x:number;y:number}|null=null;
    stream.addEventListener('touchstart',event=>{const t=event.changedTouches[0];touchStart={x:t.clientX,y:t.clientY};},{passive:true});
    stream.addEventListener('touchend',event=>{if(!touchStart)return;const t=event.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;touchStart=null;if(Math.abs(dx)>72&&Math.abs(dx)>Math.abs(dy)*1.25){if(dx<0)openDrawer();else closeDrawer();}},{passive:true});
    document.addEventListener('keydown',event=>{if(event.key==='Escape')closeDrawer();});
    function suspend() {
      wantPlayback=false; cancelAnimationFrame(frame);
      for (const player of playerPool)player.pause();
      for (const card of cards())sync(card);
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();});
    window.addEventListener('pagehide',suspend);
    document.addEventListener('proposal-open',suspend);
    const endObserver=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!loadFailed)void loadMore();},{root:stream,rootMargin:'0px 0px 1400px 0px'});
    function watchEnd() {
      endObserver.disconnect();
      const end=stream.querySelector('[data-feed-end]');
      if (end?.querySelector('[data-feed-more]')) endObserver.observe(end);
    }
    async function loadMore() {
      const end=stream.querySelector<HTMLElement>('[data-feed-end]');
      const link=end?.querySelector<HTMLAnchorElement>('[data-feed-more]');
      if (!end || !link || loading) return;
      loading=true;
      const status=end.querySelector<HTMLElement>('[data-feed-load-message]')!;
      status.textContent='Cargando más ideas…';
      try {
        const cursor=new URL(link.href).searchParams.get('cursor')!;
        const requestUrl=new URL(link.href);requestUrl.pathname='/feed/page';
        const response=await fetch(requestUrl.pathname+requestUrl.search,{headers:{Accept:'application/json'}});
        if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error();
        const page=await response.json() as {html:string;nextCursor:string|null};
        const template=document.createElement('template');template.innerHTML=page.html;
        const existing=new Set([...cards().map(c=>c.dataset.projectId),...Array.from(recycledGroups.values()).flatMap(group=>group.map(item=>item.id))]);
        for(const node of Array.from(template.content.children)){
          if(!existing.has((node as HTMLElement).dataset.projectId))end.before(node);
        }
        if (page.nextCursor && page.nextCursor!==cursor) {
          const nextUrl=new URL(link.href);nextUrl.searchParams.set('cursor',page.nextCursor);link.href=nextUrl.pathname+nextUrl.search; status.textContent='';
        } else {
          end.replaceChildren(Object.assign(document.createElement('p'),{textContent:'Ya escuchaste las últimas ideas.'}));
        }
        loadFailed=false;attach();nearest();watchEnd();
      } catch {
        loadFailed=true;status.textContent='No se pudo cargar. Pulsa Cargar más para reintentar.';
      } finally {loading=false;}
    }
    stream.addEventListener('click',event=>{
      const link=(event.target as Element).closest('[data-feed-more]');
      if(link){event.preventDefault();loadFailed=false;void loadMore();}
    });
    for(const player of playerPool)bindPlayerEvents(player);
    attach();
    nearest();watchEnd();
  }
}
