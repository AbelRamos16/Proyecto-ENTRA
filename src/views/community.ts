
import {layout,escapeHtml as e} from './layout.ts';
import {adminLayout} from './admin-shell.ts';
import {artistPortrait} from './artist-art.ts';
import {feedCard} from './feed.ts';
import type {FeedItem} from '../models/feed.ts';
import type {PublicProfile,Collaboration,Notification,Report,CollaborationMessage} from '../models/community.ts';
import type {CatalogItem} from '../models/catalog.ts';
import type {AuthUser} from '../models/user.ts';

export const hiddenToken=(token:string)=>'<input type="hidden" name="csrf" value="'+e(token)+'">';

const portrait=(username:string,cls:string)=>{
 const n=artistPortrait(username);
 return '<span class="'+cls+(n===null?'':' artist-portrait artist-portrait--'+n)+'" aria-hidden="true">'+(n===null?e(username[0]?.toUpperCase()):'')+'</span>';
};

export function publicationTiles(items:FeedItem[],token:string,remove=false){
 return items.map(p=>feedCard(p,'', '',token,{saved:remove})).join('')||'<div class="empty"><h3>Aquí empieza tu siguiente idea.</h3><p>Todavía no hay publicaciones en esta sección.</p><a class="button" href="/feed">Descubrir artistas</a></div>';
}

export function profileView(
 profile:PublicProfile,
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
   const artists=(c.result_participants??[]).map(person=>'<a class="community-result__artist" href="/artists/'+encodeURIComponent(person.username)+'" aria-label="Ver perfil de '+e(person.display_name||person.username)+'">'+(person.avatar_url?'<img src="'+e(person.avatar_url)+'" alt="">':portrait(person.username,'community-result__avatar'))+'<span>'+e(person.display_name||person.username)+'</span></a>').join('');
   const comments=(c.result_comments??[]).map(comment=>'<li class="community-result__comment">'+(comment.avatar_url?'<img src="'+e(comment.avatar_url)+'" alt="">':portrait(comment.username,'community-result__avatar'))+'<div><strong>'+e(comment.display_name||comment.username)+'</strong><p>'+e(comment.body)+'</p></div></li>').join('');
   return '<article class="community-panel community-result" id="collaboration-'+c.id+'">'+
    '<span class="badge">Colaboración completada</span>'+
    '<div class="community-result__artists" aria-label="Artistas que colaboraron">'+artists+'</div>'+
    '<h3>'+e(c.projects?.title??'Proyecto colaborativo')+'</h3>'+
    (c.result_title?'<p class="community-result__release">'+e(c.result_title)+'</p>':'')+
    '<p class="muted">Proyecto realizado junto a otro artista.</p>'+
    '<p><strong>Resultado:</strong> '+e(c.result_note)+'</p>'+
    (c.result_link?'<a class="button" href="'+e(c.result_link)+'" target="_blank" rel="noopener noreferrer">Escuchar o anunciar el lanzamiento ↗</a>':'')+
    (c.result_audio_path?'<audio controls preload="none" src="/collaborations/'+c.id+'/result-audio" aria-label="Resultado de '+e(c.result_title||c.projects?.title)+'"></audio>':'')+
    (c.result_label_name?'<p class="community-result__credit">Con el apoyo de <strong>'+e(c.result_label_name)+'</strong></p>':'')+
    '<div class="community-result__social"><form method="post" action="/collaborations/'+c.id+'/result-like">'+hiddenToken(token)+'<input type="hidden" name="profile" value="'+e(profile.username)+'"><button class="community-result__like" type="submit" aria-pressed="'+(c.result_liked_by_me?'true':'false')+'"><span aria-hidden="true">'+(c.result_liked_by_me?'♥':'♡')+'</span> '+(c.result_liked_by_me?'Te gusta':'Me gusta')+' · '+(c.result_likes??0)+'</button></form><span>'+((c.result_comments??[]).length)+' comentarios</span></div>'+
    '<ul class="community-result__comments">'+comments+'</ul>'+
    '<form class="community-result__comment-form" method="post" action="/collaborations/'+c.id+'/result-comments">'+hiddenToken(token)+'<input type="hidden" name="profile" value="'+e(profile.username)+'"><label class="sr-only" for="result-comment-'+c.id+'">Escribe un comentario</label><input id="result-comment-'+c.id+'" name="comment" required maxlength="1000" placeholder="Escribe un comentario…"><button class="button" type="submit">Comentar</button></form>'+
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

 const shortcutIcons:Record<string,string>={
  projects:'<path d="M4 7.5h16v12H4z"/><path d="M4 7.5 6 4h5l2 3.5M8 12h3v4H8zM14 12h3M14 15h3"/>',
  saved:'<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-3.8L6 21z"/>',
  collaborations:'<circle cx="8" cy="8" r="3"/><circle cx="17" cy="16" r="3"/><path d="M10.5 10.5 14.5 14.5M14.5 6.5a3 3 0 0 1 3 3M6.5 14.5a3 3 0 0 0 3 3"/>',
  proposals:'<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2 1-4.5A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 11h7M8 14h4"/>',
  notifications:'<path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',
  admin:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>'
 };
 const shortcut=(href:string,title:string,description:string,key:string)=>
  '<a class="profile-shortcut" href="'+href+'" aria-label="'+title+': '+description+'" title="'+title+' · '+description+'">'+
   '<span class="profile-shortcut__icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" focusable="false">'+shortcutIcons[key]+'</svg></span>'+
   '<span class="profile-shortcut__copy"><strong>'+title+'</strong><span>'+description+'</span></span>'+
   '<span class="profile-shortcut__arrow" aria-hidden="true">↗</span>'+
  '</a>';

 return layout(
  (own?
   '<nav class="profile-shortcuts" aria-label="Mi actividad">'+
    shortcut('/projects','Mis proyectos','Borradores y publicaciones','projects')+
    shortcut('/library?tab=saved','Guardados','Ideas para volver a escuchar','saved')+
    shortcut('/library?tab=collaborations','Colaboraciones','En curso y completadas','collaborations')+
    shortcut('/proposals','Propuestas','Recibidas y enviadas','proposals')+
    shortcut('/notifications','Avisos','Solicitudes y cambios de estado','notifications')+
    (user.role==='superadmin'||user.role==='admin'?
     shortcut('/admin/reports','Administración','Artistas, proyectos y reportes','admin')
     :'')+
   '</nav>'
   :'')+
  '<section class="artist-hero">'+
   '<div class="artist-hero__cover">'+
    (media.banner?'<img class="artist-hero__banner" src="'+e(media.banner)+'" alt="" aria-hidden="true">':'')+
    (media.avatar?'<img class="artist-hero__photo artist-hero__photo--uploaded" src="'+e(media.avatar)+'" alt="Foto de '+e(profile.display_name||profile.username)+'">':portrait(profile.username,'artist-hero__photo'))+
   '</div>'+
   '<div class="artist-hero__identity">'+
    '<p class="eyebrow">'+(profile.account_type==='label'?'SELLO / EQUIPO MUSICAL':'EL SONIDO DETRÁS DEL NOMBRE')+'</p>'+
    '<h1>'+e(profile.account_type==='label'?(profile.label_name||profile.display_name||profile.username):(profile.display_name||profile.username))+'</h1>'+
    '<p class="muted">@'+e(profile.username)+'</p>'+
    '<p class="artist-bio">'+e(profile.bio||'Este artista todavía está escribiendo su historia.')+'</p>'+
    (profile.account_type==='label'&&profile.label_website?'<a class="button" href="'+e(profile.label_website)+'" target="_blank" rel="noopener noreferrer">Visitar discográfica ↗</a>':'')+
    '<div class="artist-tags"><strong>Instrumentos</strong>'+names(profile.instrument_ids??[])+'</div>'+
    '<div class="artist-tags"><strong>Géneros</strong>'+names(profile.genre_ids??[])+'</div>'+
    (own?'<a class="button button--primary" href="/profile/edit">Editar mi perfil</a>':'')+
   '</div>'+
  '</section>'+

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
   '<label class="field">Tipo de perfil<select name="accountType"><option value="artist" '+((fields?.get('accountType')??profile.account_type??'artist')==='artist'?'selected':'')+'>Artista</option><option value="label" '+((fields?.get('accountType')??profile.account_type)==='label'?'selected':'')+'>Discográfica / sello</option></select><span class="muted">El tipo de perfil no cambia tus permisos de acceso.</span></label>'+
   '<label class="field">Nombre de la discográfica<input name="labelName" maxlength="100" value="'+e(fields?.get('labelName')??profile.label_name??'')+'" placeholder="Se usa si eliges Discográfica / sello"></label>'+
   '<label class="field">Sitio web<input name="labelWebsite" type="url" maxlength="300" value="'+e(fields?.get('labelWebsite')??profile.label_website??'')+'" placeholder="https://"></label>'+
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

export function libraryView(items:FeedItem[],collaborations:Collaboration[],tab:string,token:string,user:AuthUser,labels:{id:string;label_name:string;username:string}[]=[],message=''){
 const tabs=
  '<nav class="community-tabs" aria-label="Biblioteca">'+
   '<a class="button" href="/projects">Mis proyectos</a>'+
   '<a class="button '+(tab==='saved'?'button--primary':'')+'" href="/library?tab=saved">Guardados</a>'+
   '<a class="button '+(tab==='collaborations'?'button--primary':'')+'" href="/collaborations">Colaboraciones</a>'+
  '</nav>';

 const states={
  active:'En curso',
  completed:'Completada',
  cancelled:'Cancelada'
 };

 const content=tab==='collaborations'?
  collaborations.map(c=>
   (()=>{const confirmed=c.artist_id===user.id?c.artist_completed:c.collaborator_completed;return
   '<article class="community-panel">'+
    '<span class="badge">'+states[c.status]+'</span>'+
    '<h2>'+e(c.projects?.title??'Proyecto')+'</h2>'+
    '<p>Con '+e(c.counterpart_name||'otro artista')+' · Propuesta aceptada.</p>'+
    '<a class="button" href="/proposals">Escuchar propuesta</a>'+
    ((c.status==='active')?
     '<a class="button button--primary" href="/collaborations/'+c.id+'/messages">Abrir chat privado</a>'+
     (confirmed?'<p class="community-form__status" role="status">Ya confirmaste el resultado. La colaboración se cerrará cuando la otra persona confirme.</p>':'<form class="music-tile__actions" method="post" action="/collaborations/'+c.id+'">'+
      hiddenToken(token)+
      '<label class="field field--wide">Qué pasó después<textarea name="result" rows="3" minlength="10" maxlength="1000" placeholder="Qué lograron juntos y qué sigue para el proyecto"></textarea></label>'+
      '<label class="field"><input type="checkbox" name="shareResult" value="true"> Mostrar el resultado en mi perfil</label>'+
      '<label class="field">Título del lanzamiento o resultado<input name="resultTitle" maxlength="120" placeholder="Sencillo, álbum, demo final…"></label>'+
      '<label class="field">Enlace público de escucha o lanzamiento<input name="resultLink" type="url" maxlength="1000" placeholder="https://"></label>'+
      '<label class="field">Audio final <span class="muted">(opcional · WAV o MP3 hasta 10 MB)</span><input type="file" accept="audio/mpeg,audio/wav,.mp3,.wav" data-release-audio><small class="community-form__status" data-release-status role="status"></small></label>'+
      '<input type="hidden" name="resultAudioPath" data-release-path><input type="hidden" name="resultAudioName" data-release-name>'+
      '<label class="field">Discográfica que acompaña este lanzamiento<select name="resultLabelId"><option value="">Sin discográfica</option>'+labels.map(label=>'<option value="'+e(label.id)+'">'+e(label.label_name||label.username)+'</option>').join('')+'</select></label>'+
      '<button class="button button--primary" name="status" value="completed">Confirmar resultado</button>'+
      '<button class="button" name="status" value="cancelled">Cancelar colaboración</button>'+
     '</form>')
     :'')+
    (c.status==='completed'&&c.share_result&&c.result_note?
     '<p><strong>Resultado acordado:</strong> '+e(c.result_note)+'</p>'+(c.result_title?'<p><strong>Lanzamiento:</strong> '+e(c.result_title)+'</p>':'')+(c.result_link?'<a class="button" href="'+e(c.result_link)+'" target="_blank" rel="noopener noreferrer">Abrir enlace de lanzamiento ↗</a>':'')+(c.result_audio_path?'<audio controls preload="none" src="/collaborations/'+c.id+'/result-audio" aria-label="Audio final de la colaboración"></audio>':'')+(c.result_label_name?'<p class="community-result__credit">Con el apoyo de '+e(c.result_label_name)+'</p>':'')
     :'')+
    (c.status==='cancelled'&&c.result_note?
     '<p><strong>Registro:</strong> '+e(c.result_note)+'</p>'
     :'')+
   '</article>'})()
  ).join('')||
  '<p class="empty">Cuando aceptes una propuesta, la colaboración aparecerá aquí.</p>'
  :'<div class="music-grid">'+publicationTiles(items,token,true)+'</div>';

 return layout(
  '<section class="heading"><div><p class="eyebrow">TU ESPACIO PARA CREAR</p><h1>'+(tab==='collaborations'?'Colaboraciones':'Biblioteca')+'</h1></div></section>'+
  (message?'<p class="notice" role="status">'+e(message)+'</p>':'')+
  tabs+
  content,
  token,
  tab==='collaborations'?'collaborations':'library',
  user.role,
  'library-page'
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
    '<a class="button" href="'+(n.kind==='collaboration'?'/collaborations':n.kind==='moderation'?'/projects':'/proposals')+'">Ver detalle ↗</a>'+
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
  '<section class="heading"><div><p class="eyebrow">PERSONAS Y SELLOS CON QUIENES CREAR</p><h1>Artistas y discográficas</h1></div><a class="button" href="/profile">Mi perfil ↗</a></section>'+
  '<div class="artist-directory">'+
  rows.map(p=>
   '<a class="community-panel artist-directory__item" href="/artists/'+encodeURIComponent(p.username)+'">'+
    (p.avatarUrl?'<img class="artist-directory__photo artist-directory__photo--uploaded" src="'+e(p.avatarUrl)+'" alt="">':portrait(p.username,'artist-directory__photo'))+
    '<h2>'+e(p.display_name||p.username)+'</h2>'+
    '<p class="muted">'+(p.account_type==='label'?'Discográfica':'Artista')+' · @'+e(p.username)+'</p>'+
    (p.account_type==='label'&&p.label_website?'<span class="badge">Conecta y apoya lanzamientos</span>':'')+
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
  '<a class="back" href="/collaborations">← Volver a colaboraciones</a>'+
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
  'collaborations',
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
