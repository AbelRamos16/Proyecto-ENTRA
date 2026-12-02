
import {layout,escapeHtml as e} from './layout.ts';
import {adminLayout} from './admin-shell.ts';
import {artistPortrait} from './artist-art.ts';
import type {FeedItem} from '../models/feed.ts';
import type {PublicProfile,ProfileProject,Collaboration,Notification,Report,CollaborationMessage} from '../models/community.ts';
import type {CatalogItem} from '../models/catalog.ts';
import type {AuthUser} from '../models/user.ts';

export const hiddenToken=(token:string)=>'<input type="hidden" name="csrf" value="'+e(token)+'">';

const portrait=(username:string,cls:string)=>{
 const n=artistPortrait(username);
 return '<span class="'+cls+(n===null?'':' artist-portrait artist-portrait--'+n)+'" aria-hidden="true">'+(n===null?e(username[0]?.toUpperCase()):'')+'</span>';
};

export function publicationTiles(items:FeedItem[],token:string,remove=false){
 return items.map(p=>
  '<article class="music-tile">'+
   '<a class="music-tile__image" href="/discover/'+p.id+'">'+portrait(p.username,'artist-photo')+'<span class="badge">'+e(p.genre)+'</span></a>'+
   '<div class="music-tile__body">'+
    '<p class="eyebrow">'+p.bpm+' BPM · '+e(p.musical_key)+'</p>'+
    '<h3><a href="/discover/'+p.id+'">'+e(p.title)+'</a></h3>'+
    '<a href="/artists/'+encodeURIComponent(p.username)+'" class="muted">'+e(p.artist_name)+'</a>'+
    '<p>'+e(p.need)+'</p>'+
    '<audio controls preload="none" src="/feed/'+p.id+'/audio" data-preview-hook data-start="'+p.hook_start+'" data-end="'+p.hook_end+'" aria-label="Hook de '+e(p.title)+'"></audio>'+
    '<div class="music-tile__actions">'+
     '<a class="button button--primary" href="/discover/'+p.id+'">Escuchar y colaborar ↗</a>'+
     '<form method="post" action="/library/'+p.id+'/'+(remove?'remove':'save')+'">'+hiddenToken(token)+'<button class="button">'+(remove?'Quitar de guardados':'Guardar')+'</button></form>'+
    '</div>'+
   '</div>'+
  '</article>'
 ).join('')||'<div class="empty"><h3>Aquí empieza tu siguiente idea.</h3><p>Todavía no hay publicaciones en esta sección.</p><a class="button" href="/feed">Descubrir artistas</a></div>';
}

export function profileView(
 profile:PublicProfile,
 projects:ProfileProject[],
 items:CatalogItem[],
 token:string,
 user:AuthUser,
 collaborations:Collaboration[]=[],
 media:{avatar:string|null;banner:string|null}={avatar:null,banner:null}
){
 const own=profile.id===user.id;

 const names=(ids:number[])=>
  ids.map(id=>items.find(c=>c.id===id)?.name)
   .filter(Boolean)
   .map(n=>'<span class="badge">'+e(n)+'</span>')
   .join('')||'<span class="muted">Sin definir</span>';

 // Resultados de colaboraciones que el artista y su compañero
 // decidieron compartir públicamente.
 const sharedResults=collaborations
  .filter(c=>
   c.status==='completed'&&
   c.share_result&&
   Boolean(c.result_note?.trim())
  )
  .map(c=>{
   return '<article class="community-panel">'+
    '<span class="badge">Colaboración completada</span>'+
    '<h3>'+e(c.projects?.title??'Proyecto colaborativo')+'</h3>'+
    '<p class="muted">Proyecto realizado junto a otro artista.</p>'+
    '<p><strong>Resultado:</strong> '+e(c.result_note)+'</p>'+
    (c.closed_at?
     '<small class="muted">Completada el '+e(new Date(c.closed_at).toLocaleDateString('es-EC',{timeZone:'America/Guayaquil'}))+'</small>'
     :'')+
   '</article>';
  }).join('');

 const sharedSection=
  '<section class="section-heading">'+
   '<div><p class="eyebrow">TRABAJO EN EQUIPO</p><h2>Resultados de colaboraciones</h2></div>'+
   '<span>'+collaborations.filter(c=>c.status==='completed'&&c.share_result&&c.result_note?.trim()).length+' compartidas</span>'+
  '</section>'+
  '<div class="notification-list">'+
   (sharedResults||'<p class="empty">Este artista todavía no tiene resultados de colaboraciones compartidos.</p>')+
  '</div>';

 const publicationLabel=(status:string)=>status==='draft'?'Borrador':'Publicado';
 const searchLabels:Record<string,string>={searching:'En búsqueda',open:'Encontrado · abierto a más propuestas',closed:'Encontrado'};
 const progressLabels:Record<string,string>={draft:'Borrador','Buscando colaboración':'En búsqueda','En producción':'En producción',Finalizado:'Finalizado'};
 const projectCards=projects.map(p=>
  '<article class="community-panel profile-project">'+
   '<div class="profile-project__meta"><span class="badge">'+publicationLabel(p.publication_status)+'</span><span class="badge">'+e(searchLabels[p.collaboration_status]??'En búsqueda')+'</span><span class="badge">'+e(progressLabels[p.status]??p.status)+'</span></div>'+
   '<p class="eyebrow">'+e(p.genre)+' · '+p.bpm+' BPM · '+e(p.musical_key)+'</p>'+
   '<h3>'+(p.publication_status==='published'?'<a href="/discover/'+p.id+'">'+e(p.title)+'</a>':e(p.title))+'</h3>'+
   '<p class="profile-project__need"><strong>Busca:</strong> '+e(p.need)+'</p>'+
   (p.description?'<p class="muted">'+e(p.description)+'</p>':'')+
   (p.publication_status==='published'&&p.hook_start!==null&&p.hook_end!==null?'<audio controls preload="none" src="/feed/'+p.id+'/audio" data-preview-hook data-start="'+p.hook_start+'" data-end="'+p.hook_end+'" aria-label="Hook de '+e(p.title)+'"></audio>':'')+
   (own?'<a class="button" href="/projects/'+p.id+'/edit">Editar proyecto y estado ↗</a>':'')+
  '</article>'
 ).join('');

 return layout(
  '<section class="artist-hero">'+
   (media.banner?'<img class="artist-hero__banner" src="'+e(media.banner)+'" alt="" aria-hidden="true">':'')+
   (media.avatar?'<img class="artist-hero__photo artist-hero__photo--uploaded" src="'+e(media.avatar)+'" alt="Foto de '+e(profile.display_name||profile.username)+'">':portrait(profile.username,'artist-hero__photo'))+
   '<div>'+
    '<p class="eyebrow">EL SONIDO DETRÁS DEL NOMBRE</p>'+
    '<h1>'+e(profile.display_name||profile.username)+'</h1>'+
    '<p class="muted">@'+e(profile.username)+'</p>'+
    '<p class="artist-bio">'+e(profile.bio||'Este artista todavía está escribiendo su historia.')+'</p>'+
    '<div class="artist-tags"><strong>Instrumentos</strong>'+names(profile.instrument_ids??[])+'</div>'+
    '<div class="artist-tags"><strong>Géneros</strong>'+names(profile.genre_ids??[])+'</div>'+
    (own?'<a class="button button--primary" href="/profile/edit">Editar mi perfil</a>':'')+
   '</div>'+
  '</section>'+

  (own?
   '<nav class="profile-shortcuts" aria-label="Mi actividad">'+
    '<a class="community-panel" href="/projects"><strong>Mis proyectos ↗</strong><span>Borradores y publicaciones</span></a>'+
    '<a class="community-panel" href="/library?tab=saved"><strong>Guardados ↗</strong><span>Ideas para volver a escuchar</span></a>'+
    '<a class="community-panel" href="/library?tab=collaborations"><strong>Colaboraciones ↗</strong><span>En curso y completadas</span></a>'+
    '<a class="community-panel" href="/proposals"><strong>Propuestas ↗</strong><span>Recibidas y enviadas</span></a>'+
    '<a class="community-panel" href="/notifications"><strong>Avisos ↗</strong><span>Solicitudes y cambios de estado</span></a>'+
    (user.role==='superadmin'||user.role==='admin'?
     '<a class="community-panel" href="/admin/reports"><strong>Administración ↗</strong><span>Artistas, proyectos y reportes</span></a>'
     :'')+
   '</nav>'
   :'')+

  '<section class="section-heading">'+
   '<div><p class="eyebrow">SUENA A '+e(profile.display_name||profile.username)+'</p><h2>Demos y publicaciones</h2></div>'+
   '<span>'+projects.filter(p=>p.publication_status==='published').length+' publicadas'+(own?' · '+projects.filter(p=>p.publication_status==='draft').length+' borradores':'')+'</span>'+
  '</section>'+
  '<div class="profile-projects">'+(projectCards||'<div class="empty"><h3>Aquí empieza tu siguiente idea.</h3><p>Todavía no hay publicaciones en esta sección.</p></div>')+'</div>'+

  sharedSection+

  '<a class="button community-explore" href="/artists">Explorar todos los artistas ↗</a>',
  token,
  'profile',
  user.role
 );
}

export function profileForm(profile:PublicProfile,items:CatalogItem[],token:string,user:AuthUser,error='',fields?:URLSearchParams,media:{avatar:string|null;banner:string|null}={avatar:null,banner:null}){
 const checkboxes=(kind:string,key:string,selected:number[])=>
  items.filter(c=>c.kind===kind&&c.active).map(c=>
   '<label class="preference-choice"><input type="checkbox" name="'+key+'" value="'+c.id+'" '+((fields?fields.getAll(key).includes(String(c.id)):selected.includes(c.id))?'checked':'')+'><span>'+e(c.name)+'</span></label>'
  ).join('');

 return layout(
  '<a class="back" href="/profile">← Mi perfil</a>'+
  '<section class="heading"><div><p class="eyebrow">TU IDENTIDAD MUSICAL</p><h1>Edita tu perfil</h1><p class="muted">Tu usuario, credenciales y permisos no se cambian desde aquí.</p></div></section>'+
  (error?'<p class="notice notice--error" role="alert">'+e(error)+'</p>':'')+
  '<form class="profile-editor" method="post" enctype="multipart/form-data" action="/profile/edit">'+
   hiddenToken(token)+
   '<section class="profile-media-editor"><h2>Imagen del perfil</h2><div class="profile-media-editor__grid">'+
    '<label class="field">Foto de perfil<input type="file" name="avatar" accept="image/png,image/jpeg,image/webp"><span class="muted">PNG, JPG o WebP · máximo 5 MB</span></label>'+
    (media.avatar?'<img class="profile-media-editor__avatar" src="'+e(media.avatar)+'" alt="Foto actual">'+ '<label class="preference-choice"><input type="checkbox" name="removeAvatar" value="true" '+(fields?.get('removeAvatar')==='true'?'checked':'')+'>Quitar foto actual</label>':'')+
    '<label class="field">Banner <span class="muted">(opcional)</span><input type="file" name="banner" accept="image/png,image/jpeg,image/webp"><span class="muted">PNG, JPG o WebP · máximo 5 MB</span></label>'+
    (media.banner?'<img class="profile-media-editor__banner" src="'+e(media.banner)+'" alt="Banner actual">'+ '<label class="preference-choice"><input type="checkbox" name="removeBanner" value="true" '+(fields?.get('removeBanner')==='true'?'checked':'')+'>Quitar banner actual</label>':'')+
   '</div></section>'+
   '<label class="field">Nombre artístico<input name="displayName" required minlength="2" maxlength="60" value="'+e(fields?.get('displayName')??profile.display_name??profile.username)+'"></label>'+
   '<label class="field">Biografía<textarea name="bio" rows="5" maxlength="500">'+e(fields?.get('bio')??profile.bio??'')+'</textarea></label>'+
   '<fieldset><legend>Mis instrumentos</legend><p class="muted">Selecciona hasta 12.</p><div class="preference-grid">'+checkboxes('instrument','instruments',profile.instrument_ids??[])+'</div></fieldset>'+
   '<fieldset><legend>Mis géneros</legend><div class="preference-grid">'+checkboxes('genre','genres',profile.genre_ids??[])+'</div></fieldset>'+
   '<button class="button button--primary">Guardar perfil</button>'+
  '</form>',
  token,
  'profile',
  user.role
 );
}

export function libraryView(items:FeedItem[],collaborations:Collaboration[],tab:string,token:string,user:AuthUser){
 const tabs=
  '<nav class="community-tabs" aria-label="Biblioteca">'+
   '<a class="button" href="/projects">Mis proyectos</a>'+
   '<a class="button '+(tab==='saved'?'button--primary':'')+'" href="/library?tab=saved">Guardados</a>'+
   '<a class="button '+(tab==='collaborations'?'button--primary':'')+'" href="/library?tab=collaborations">Colaboraciones</a>'+
  '</nav>';

 const states={
  active:'En curso',
  completed:'Completada',
  cancelled:'Cancelada'
 };

 const content=tab==='collaborations'?
  collaborations.map(c=>
   '<article class="community-panel">'+
    '<span class="badge">'+states[c.status]+'</span>'+
    '<h2>'+e(c.projects?.title??'Proyecto')+'</h2>'+
    '<p>Con '+e(c.counterpart_name||'otro artista')+' · Propuesta aceptada.</p>'+
    '<a class="button" href="/proposals">Escuchar propuesta</a>'+
    ((c.status==='active')?
     '<a class="button button--primary" href="/collaborations/'+c.id+'/messages">Abrir chat privado</a>'+
     '<form class="music-tile__actions" method="post" action="/collaborations/'+c.id+'">'+
      hiddenToken(token)+
      '<label class="field field--wide">Resultado o motivo<textarea name="result" rows="3" minlength="10" maxlength="1000" placeholder="Qué se logró o por qué terminó"></textarea></label>'+
      '<label class="field"><input type="checkbox" name="shareResult" value="true"> Mostrar el resultado en mi perfil</label>'+
      '<button class="button button--primary" name="status" value="completed">Marcar completada</button>'+
      '<button class="button" name="status" value="cancelled">Cancelar colaboración</button>'+
     '</form>'
     :'')+
    (c.status==='completed'&&c.share_result&&c.result_note?
     '<p><strong>Resultado acordado:</strong> '+e(c.result_note)+'</p>'
     :'')+
    (c.status==='cancelled'&&c.result_note?
     '<p><strong>Registro:</strong> '+e(c.result_note)+'</p>'
     :'')+
   '</article>'
  ).join('')||
  '<p class="empty">Cuando aceptes una propuesta, la colaboración aparecerá aquí.</p>'
  :'<div class="music-grid">'+publicationTiles(items,token,true)+'</div>';

 return layout(
  '<section class="heading"><div><p class="eyebrow">TU ESPACIO PARA CREAR</p><h1>Biblioteca</h1></div></section>'+
  tabs+
  content,
  token,
  'library',
  user.role
 );
}

export function notificationsView(rows:Notification[],token:string,user:AuthUser){
 return layout(
  '<section class="heading"><div><p class="eyebrow">LO QUE ESTÁ PASANDO</p><h1>Notificaciones</h1><p class="muted">'+rows.filter(n=>!n.read_at).length+' sin leer</p></div>'+
  '<form method="post" action="/notifications/read">'+hiddenToken(token)+'<button class="button">Marcar todas como leídas</button></form></section>'+
  '<div class="notification-list">'+
  (rows.map(n=>
   '<article class="community-panel notification '+(n.read_at?'':'notification--unread')+'">'+
    '<span class="badge">'+(n.read_at?'Leída':'Nueva')+'</span>'+
    '<p>'+e(n.message)+'</p>'+
    '<small class="muted">'+e(new Date(n.created_at).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}))+'</small>'+
    '<a class="button" href="'+(n.kind==='collaboration'?'/library?tab=collaborations':n.kind==='moderation'?'/projects':'/proposals')+'">Ver detalle ↗</a>'+
    (!n.read_at?'<form method="post" action="/notifications/'+n.id+'/read">'+hiddenToken(token)+'<button class="button">Marcar leída</button></form>':'')+
   '</article>'
  ).join('')||
  '<p class="empty">Aún no tienes novedades. Aquí llegarán tus solicitudes y cambios de colaboración.</p>')+
  '</div>',
  token,
  'notifications',
  user.role
 );
}

export function reportView(id:number,title:string,token:string,user:AuthUser,error=''){
 return layout(
  '<a class="back" href="/discover/'+id+'">← Volver a la publicación</a>'+
  '<section class="heading"><div><p class="eyebrow">CUIDEMOS ESTE ESPACIO</p><h1>Reportar publicación</h1><p>'+e(title)+'</p></div></section>'+
  (error?'<p class="notice notice--error">'+e(error)+'</p>':'')+
  '<form class="profile-editor" method="post" action="/reports/project/'+id+'">'+
   hiddenToken(token)+
   '<label class="field">¿Qué problema encontraste?<textarea name="reason" required minlength="10" maxlength="500" rows="5" placeholder="Describe el contenido que debe revisar administración."></textarea></label>'+
   '<p class="muted">Un administrador revisará tu reporte. Reportar no elimina automáticamente la publicación.</p>'+
   '<button class="button button--primary">Enviar reporte</button>'+
  '</form>',
  token,
  'feed',
  user.role
 );
}

export function reportsView(rows:Report[],token:string,message=''){
 return adminLayout(
  '<section class="heading"><div><p class="eyebrow">MODERACIÓN</p><h1>Reportes</h1><p class="muted">Oculta contenido con un motivo antes de recurrir a eliminarlo. Puedes restaurarlo después.</p></div></section>'+
  (message?'<p class="notice" role="status">'+e(message)+'</p>':'')+
  rows.map(r=>
   '<article class="community-panel">'+
    '<span class="badge">'+e(r.status==='open'?'Por revisar':r.status==='resolved'?'Resuelto':'Descartado')+'</span>'+
    '<h2>'+e(r.projects?.title??'Proyecto')+'</h2>'+
    '<p>'+e(r.reason)+'</p>'+
    '<p class="muted">'+(r.projects?.moderation_hidden?'Publicación oculta':'Publicación visible')+'</p>'+
    '<a class="button" href="/admin/projects/'+r.project_id+'">Revisar proyecto</a>'+
    '<form method="post" action="/admin/reports/'+r.id+'/moderate">'+
     hiddenToken(token)+
     '<input type="hidden" name="projectId" value="'+r.project_id+'">'+
     '<label class="field">Motivo de moderación<textarea name="reason" required minlength="10" maxlength="500" rows="2">'+e(r.projects?.moderation_reason||'')+'</textarea></label>'+
     '<button class="button button--primary" name="hidden" value="'+(!r.projects?.moderation_hidden)+'">'+(r.projects?.moderation_hidden?'Restaurar publicación':'Ocultar publicación')+'</button>'+
    '</form>'+
    (r.status==='open'?'<form method="post" action="/admin/reports/'+r.id+'/dismiss">'+hiddenToken(token)+'<button class="button">Descartar reporte</button></form>':'')+
   '</article>'
  ).join('')+
  (rows.length?'':'<p class="empty">No hay reportes. Las nuevas alertas aparecerán aquí.</p>'),
  token,
  'reports'
 );
}

export function artistsDirectory(rows:PublicProfile[],token:string,user:AuthUser){
 return layout(
  '<section class="heading"><div><p class="eyebrow">PERSONAS CON QUIENES CREAR</p><h1>Artistas</h1></div><a class="button" href="/profile">Mi perfil ↗</a></section>'+
  '<div class="artist-directory">'+
  rows.map(p=>
   '<a class="community-panel artist-directory__item" href="/artists/'+encodeURIComponent(p.username)+'">'+
    portrait(p.username,'artist-directory__photo')+
    '<h2>'+e(p.display_name||p.username)+'</h2>'+
    '<p class="muted">@'+e(p.username)+'</p>'+
    '<p>'+e(p.bio||'Explora sus publicaciones.')+'</p>'+
   '</a>'
  ).join('')+
  '</div>',
  token,
  'profile',
  user.role
 );
}

export function collaborationMessagesView(messages:CollaborationMessage[],collaborationId:number,token:string,user:AuthUser){
 return layout(
  '<a class="back" href="/library?tab=collaborations">← Volver a colaboraciones</a>'+
  '<section class="heading"><div><p class="eyebrow">CONVERSACIÓN PRIVADA</p><h1>Chat de colaboración</h1></div></section>'+
  '<div class="notification-list">'+
  (messages.map(message=>
   '<article class="community-panel">'+
    '<p>'+e(message.message)+'</p>'+
    '<small class="muted">'+e(message.sender_name||'Artista')+' · '+e(new Date(message.created_at).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}))+'</small>'+
   '</article>'
  ).join('')||
  '<p class="empty">Aún no hay mensajes.</p>')+
  '</div>'+
  '<form class="profile-editor" method="post" action="/collaborations/'+collaborationId+'/messages">'+
   hiddenToken(token)+
   '<label class="field">Mensaje<textarea name="message" required maxlength="2000" rows="4"></textarea></label>'+
   '<button class="button button--primary">Enviar</button>'+
  '</form>',
  token,
  'library',
  user.role
 );
}

export function moderationView(p:{id:number;title:string;moderation_hidden:boolean;moderation_reason:string},token:string){
 return adminLayout(
  '<section class="heading"><div><p class="eyebrow">MODERACIÓN DE PUBLICACIÓN</p><h1>'+e(p.title)+'</h1><p class="muted">'+(p.moderation_hidden?'Oculta':'Visible')+'</p></div></section>'+
  '<form class="profile-editor" method="post" action="/admin/reports/project/'+p.id+'/moderate">'+
   hiddenToken(token)+
   '<label class="field">Motivo<textarea name="reason" required minlength="10" maxlength="500" rows="4">'+e(p.moderation_reason)+'</textarea></label>'+
   '<button class="button button--primary" name="hidden" value="'+(!p.moderation_hidden)+'">'+(p.moderation_hidden?'Restaurar publicación':'Ocultar publicación')+'</button>'+
  '</form>',
  token,
  'reports'
 );
}
