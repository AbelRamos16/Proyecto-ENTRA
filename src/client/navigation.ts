const dock = document.querySelector<HTMLElement>('.mobile-dock');
if (dock) {
  const active = dock.querySelector<HTMLElement>('.mobile-dock__link--active');
  const activeIndex = active ? Number(active.dataset.dockIndex) : null;
  const previous = sessionStorage.getItem('entra-dock-from');
  const locate = (index: number) => dock.querySelector<HTMLElement>(`[data-dock-index="${index}"]`) ?? dock.querySelector<HTMLElement>('.mobile-dock__create')!;
  const placeIndicator = (index: number, property: '--dock-from-left' | '--dock-active-left') => {
    const target = locate(index);
    dock.style.setProperty(property, `${target.offsetLeft}px`);
    dock.style.setProperty('--dock-width', `${target.offsetWidth}px`);
  };
  const indicatorIndex = activeIndex ?? 2;
  placeIndicator(Number(previous ?? indicatorIndex), '--dock-from-left');
  placeIndicator(indicatorIndex, '--dock-active-left');
  requestAnimationFrame(() => dock.classList.add(activeIndex === null ? 'mobile-dock--no-active' : 'mobile-dock--ready'));
  const hoverIndicator = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const item = (event.target as HTMLElement).closest<HTMLElement>('.mobile-dock__link,.mobile-dock__create');
    if (!item) return;
    dock.style.setProperty('--dock-hover-left', `${item.offsetLeft}px`);
    dock.style.setProperty('--dock-hover-width', `${item.offsetWidth}px`);
    dock.classList.add('mobile-dock--hovering');
  };
  dock.addEventListener('pointerover', hoverIndicator);
  dock.addEventListener('pointerleave', () => dock.classList.remove('mobile-dock--hovering'));
  window.addEventListener('resize', () => {
    placeIndicator(activeIndex ?? 2, '--dock-from-left');
    placeIndicator(activeIndex ?? 2, '--dock-active-left');
  }, { passive: true });
  if (previous !== null) sessionStorage.removeItem('entra-dock-from');
  dock.querySelectorAll<HTMLAnchorElement>('.mobile-dock__link').forEach(link => {
    link.addEventListener('click', () => {
      sessionStorage.setItem('entra-dock-from', String(indicatorIndex));
    });
  });
}

const desktopDock = document.querySelector<HTMLElement>('.masthead');
if (desktopDock) {
  const tooltip = document.createElement('div');
  tooltip.className = 'desktop-dock-tooltip';
  tooltip.setAttribute('aria-hidden', 'true');
  document.body.append(tooltip);
  let current: HTMLElement | null = null;
  const matches = '.masthead__link[aria-label],.masthead__inbox[aria-label],.masthead__create[aria-label],.masthead__more>summary[aria-label]';
  const hide = () => { current = null; tooltip.classList.remove('desktop-dock-tooltip--visible'); };
  const show = (item: HTMLElement) => {
    if (!window.matchMedia('(min-width: 761px) and (hover: hover) and (pointer: fine)').matches) return;
    const label = item.getAttribute('aria-label');
    if (!label) return;
    current = item;
    const svg = item.querySelector('svg')?.cloneNode(true);
    const text = document.createElement('span');
    text.textContent = label;
    tooltip.replaceChildren(...(svg ? [svg, text] : [text]));
    tooltip.style.left = '0px';
    tooltip.style.top = `${item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2}px`;
    tooltip.classList.add('desktop-dock-tooltip--visible');
    requestAnimationFrame(() => {
      const rect = item.getBoundingClientRect();
      const left = Math.min(rect.right + 11, window.innerWidth - tooltip.offsetWidth - 12);
      const top = Math.max(12 + tooltip.offsetHeight / 2, Math.min(rect.top + rect.height / 2, window.innerHeight - 12 - tooltip.offsetHeight / 2));
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    });
  };
  desktopDock.addEventListener('pointerover', event => {
    const item = (event.target as HTMLElement).closest<HTMLElement>(matches);
    if (item && item !== current) show(item);
  });
  desktopDock.addEventListener('pointerout', event => {
    if (current && event.relatedTarget instanceof Node && current.contains(event.relatedTarget)) return;
    hide();
  });
  desktopDock.addEventListener('focusin', event => {
    const item = (event.target as HTMLElement).closest<HTMLElement>(matches);
    if (item) show(item);
  });
  desktopDock.addEventListener('focusout', event => {
    if (current && event.relatedTarget instanceof Node && current.contains(event.relatedTarget)) return;
    hide();
  });
  desktopDock.addEventListener('pointerleave', hide);
  window.addEventListener('resize', () => { if (current) show(current); }, { passive: true });
  window.addEventListener('scroll', hide, { passive: true });
}

const more = document.querySelector<HTMLDetailsElement>('.masthead__more');
document.addEventListener('click', event => {
  if (more?.open && !more.contains(event.target as Node)) more.open = false;
});

const notificationButton=document.querySelector<HTMLButtonElement>('[data-notification-toggle]');
const notificationPanel=document.querySelector<HTMLElement>('#notification-peek');
if(notificationButton&&notificationPanel){
  let loaded=false;
  const close=()=>{notificationPanel.hidden=true;notificationButton.setAttribute('aria-expanded','false');};
  const placePanel=()=>{
    const anchor=notificationButton.getBoundingClientRect();
    const width=Math.min(360,window.innerWidth-24);
    const desktop=window.matchMedia('(min-width: 761px)').matches;
    const left=desktop?Math.min(anchor.right+12,window.innerWidth-width-12):Math.max(12,Math.min(anchor.left,window.innerWidth-width-12));
    const top=desktop?Math.max(12,Math.min(anchor.top,window.innerHeight-300)):anchor.bottom+10;
    notificationPanel.style.left=`${left}px`;
    notificationPanel.style.top=`${top}px`;
  };
  const targetFor=(kind:string,projectId:number|null)=>{
    if(kind==='proposal'||kind==='decision')return projectId&&Number.isSafeInteger(projectId)?'/proposals?project='+projectId:'/proposals';
    if(kind==='collaboration')return '/library?tab=collaborations';
    if(projectId&&Number.isSafeInteger(projectId))return '/discover/'+projectId;
    return '/notifications';
  };
  const load=async()=>{
    const items=notificationPanel.querySelector<HTMLElement>('[data-notification-items]')!;
    items.replaceChildren(Object.assign(document.createElement('p'),{className:'muted',textContent:'Cargando novedades…'}));
    try{
      const response=await fetch('/notifications/recent',{headers:{Accept:'application/json'}});
      if(!response.ok)throw new Error();
      const data=await response.json() as {items:Array<{id:number;project_id:number|null;kind:string;message:string;read_at:string|null;created_at:string}>;count:number};
      items.replaceChildren();
      if(!data.items.length)items.append(Object.assign(document.createElement('p'),{className:'muted',textContent:'Todavía no tienes novedades.'}));
      for(const notification of data.items){
        const link=document.createElement('a');link.className='notification-peek__item'+(notification.read_at?'':' notification-peek__item--unread');
        link.href=targetFor(notification.kind,notification.project_id);
        const text=document.createElement('span');text.textContent=notification.message;
        const time=document.createElement('small');time.textContent=new Intl.DateTimeFormat('es',{dateStyle:'medium'}).format(new Date(notification.created_at));
        link.append(text,time);items.append(link);
      }
      const unread=notificationPanel.querySelector<HTMLElement>('[data-notification-unread]');
      if(unread)unread.textContent=data.count?`${data.count} sin leer`:'';
      const badge=notificationButton.querySelector<HTMLElement>('[data-notification-count]');
      if(badge){badge.textContent=data.count>99?'99+':String(data.count);badge.hidden=!data.count;}
      loaded=true;
    }catch{items.replaceChildren(Object.assign(document.createElement('p'),{className:'muted',textContent:'No se pudieron cargar las notificaciones.'}));}
  };
  notificationButton.addEventListener('click',()=>{
    const opening=notificationPanel.hidden;
    if(opening)placePanel();
    notificationPanel.hidden=!opening;notificationButton.setAttribute('aria-expanded',String(opening));
    if(opening&&!loaded)void load();
  });
  window.addEventListener('resize',()=>{if(!notificationPanel.hidden)placePanel();},{passive:true});
  window.addEventListener('scroll',()=>{if(!notificationPanel.hidden)placePanel();},{passive:true});
  document.addEventListener('click',event=>{if(!notificationPanel.contains(event.target as Node)&&!notificationButton.contains(event.target as Node))close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!notificationPanel.hidden){close();notificationButton.focus();}});
}
