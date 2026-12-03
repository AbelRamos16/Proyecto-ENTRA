import type {IncomingMessage,ServerResponse} from 'node:http';
import {CommunityModel} from '../models/community.ts';
import type {AuthUser} from '../models/user.ts';
import {CatalogModel} from '../models/catalog.ts';
import {ValidationError} from '../models/project.ts';
import {html,readForm} from './project-controller.ts';
import {layout,escapeHtml as e} from '../views/layout.ts';
import {feedView} from '../views/feed.ts';
import {profileView,profileForm,libraryView,notificationsView,reportView,reportsView,artistsDirectory,moderationView,collaborationMessagesView} from '../views/community.ts';
import {sendAudio} from './audio-response.ts';
const id=(value:string)=>{const n=Number(value);if(!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(n))throw new ValidationError('Identificador inválido.');return n;};
const MAX_PROFILE_REQUEST=11*1024*1024;
async function readProfileForm(req:IncomingMessage):Promise<{fields:URLSearchParams;avatar?:File;banner?:File}>{
 if(!req.headers['content-type']?.startsWith('multipart/form-data'))return {fields:await readForm(req)};
 const chunks:Buffer[]=[];let size=0;
 for await(const chunk of req){const buffer=Buffer.from(chunk);size+=buffer.length;if(size>MAX_PROFILE_REQUEST)throw new ValidationError('El formulario de imágenes supera 10 MB.');chunks.push(buffer);}
 let form:FormData;
 try{form=await new Response(Buffer.concat(chunks),{headers:{'Content-Type':req.headers['content-type']!}}).formData();}catch{throw new ValidationError('No se pudo leer el formulario del perfil.');}
 const fields=new URLSearchParams();for(const [name,value] of form.entries())if(typeof value==='string')fields.set(name,value);
 const avatar=form.get('avatar'),banner=form.get('banner');
 return {fields,avatar:avatar instanceof File&&avatar.size?avatar:undefined,banner:banner instanceof File&&banner.size?banner:undefined};
}
export async function communityController(req:IncomingMessage,res:ServerResponse,url:URL,model:CommunityModel,catalogs:CatalogModel,user:AuthUser,token:string){
 const path=url.pathname,redirect=(to:string)=>{res.writeHead(303,{Location:to});res.end();};
 try{
  if(path.startsWith('/admin/reports')&&!['superadmin','admin'].includes(user.role)){html(res,'Acceso exclusivo del administrador.',403);return;}
  if(req.method==='POST'){
   if(path==='/profile/edit'){
    const parsed=await readProfileForm(req),fields=parsed.fields;
    if(fields.get('csrf')!==token){html(res,'Formulario caducado. Recarga la página.',403);return;}
    const profile=await model.profile(user.username);if(!profile){html(res,'Perfil no encontrado.',404);return;}
    const items=await catalogs.list();
    try{await model.saveProfileMedia(user,fields,items,{avatar:parsed.avatar,banner:parsed.banner,removeAvatar:fields.get('removeAvatar')==='true',removeBanner:fields.get('removeBanner')==='true'});}
    catch(error){if(!(error instanceof ValidationError))throw error;html(res,profileForm(profile,items,token,user,error.message,fields,{avatar:model.mediaUrl(profile.avatar_path),banner:model.mediaUrl(profile.banner_path)}),422);return;}
    redirect('/profile');return;
   }
   const fields=await readForm(req);if(fields.get('csrf')!==token){html(res,'Formulario caducado. Recarga la página.',403);return;}
   const releaseTicket=path.match(/^\/collaborations\/([1-9]\d*)\/release-upload-ticket$/);
   if(releaseTicket){
    const ticket=await model.createReleaseUploadTicket(id(releaseTicket[1]),user,fields.get('fileName')??'',fields.get('mimeType')??'');
    res.writeHead(201,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(ticket));return;
   }
   const resultLike=path.match(/^\/collaborations\/([1-9]\d*)\/result-like$/);
   if(resultLike){await model.toggleResultLike(id(resultLike[1]),user);redirect('/artists/'+encodeURIComponent(fields.get('profile')||user.username)+'#collaboration-'+id(resultLike[1]));return;}
   const resultComment=path.match(/^\/collaborations\/([1-9]\d*)\/result-comments$/);
   if(resultComment){await model.addResultComment(id(resultComment[1]),user,fields.get('comment')??'');redirect('/artists/'+encodeURIComponent(fields.get('profile')||user.username)+'#collaboration-'+id(resultComment[1]));return;}
   const saved=path.match(/^\/library\/([1-9]\d*)\/(save|remove)$/);if(saved){await model.saveProject(id(saved[1]),user,saved[2]==='save');redirect('/library?tab=saved');return;}
   const collaborationMessage=path.match(/^\/collaborations\/([1-9]\d*)\/messages$/);if(collaborationMessage){await model.sendCollaborationMessage(id(collaborationMessage[1]),user,fields.get('message')??'');redirect('/collaborations/'+id(collaborationMessage[1])+'/messages');return;}
   const collaboration=path.match(/^\/collaborations\/([1-9]\d*)$/);if(collaboration){const result=await model.closeCollaboration(id(collaboration[1]),user,fields.get('status')??'',fields.get('result')??'',fields.get('shareResult')==='true',fields.get('resultTitle')??'',fields.get('resultLink')??'',fields.get('resultAudioPath')??'',fields.get('resultAudioName')??'',fields.get('resultLabelId')??'');redirect('/collaborations'+(result?'?completion='+result:''));return;}
   const read=path.match(/^\/notifications(?:\/([1-9]\d*))?\/read$/);if(read){await model.markRead(user,read[1]?id(read[1]):undefined);redirect('/notifications');return;}

  const report=path.match(/^\/reports\/project\/([1-9]\d*)$/);if(report){await model.report(id(report[1]),user,fields.get('reason')??'');html(res,layout('<h1>Reporte recibido</h1><p>Administración revisará esta publicación.</p><a class="button" href="/feed">Volver a Descubrir</a>',token,'feed',user.role));return;}
   const directModerate=path.match(/^\/admin\/reports\/project\/([1-9]\d*)\/moderate$/);if(directModerate){if(!['true','false'].includes(fields.get('hidden')??''))throw new ValidationError('Acción inválida.');await model.moderate(user,id(directModerate[1]),fields.get('hidden')==='true',fields.get('reason')??'');redirect('/admin/reports?updated=1');return;}
   const moderate=path.match(/^\/admin\/reports\/([1-9]\d*)\/moderate$/);if(moderate){if(!['true','false'].includes(fields.get('hidden')??''))throw new ValidationError('Acción inválida.');await model.moderate(user,id(fields.get('projectId')??''),fields.get('hidden')==='true',fields.get('reason')??'');redirect('/admin/reports?updated=1');return;}
   const dismiss=path.match(/^\/admin\/reports\/([1-9]\d*)\/dismiss$/);if(dismiss){await model.dismiss(user,id(dismiss[1]));redirect('/admin/reports?updated=1');return;}
   html(res,'Ruta no encontrada.',404);return;
  }
  if(req.method!=='GET'){res.setHeader('Allow','GET, POST');html(res,'Método no permitido.',405);return;}
   const collaborationMessages=path.match(/^\/collaborations\/([1-9]\d*)\/messages$/);if(collaborationMessages){html(res,collaborationMessagesView(await model.collaborationMessages(id(collaborationMessages[1]),user),id(collaborationMessages[1]),token,user));return;}
  const resultAudio=path.match(/^\/collaborations\/([1-9]\d*)\/result-audio$/);
  if(resultAudio){const clip=await model.sharedResultAudio(id(resultAudio[1]));if(!clip){html(res,'Audio de resultado no disponible.',404);return;}sendAudio(req,res,clip.bytes,clip.mime);return;}
  if(path==='/library'||path==='/collaborations'){const tab=path==='/collaborations'||url.searchParams.get('tab')==='collaborations'?'collaborations':'saved',completion=url.searchParams.get('completion'),message=completion==='waiting'?'Tu confirmación quedó guardada. La otra persona debe confirmar para cerrar y compartir el resultado.':completion==='completed'?'Ambos confirmaron. La colaboración se cerró con el resultado acordado.':'';html(res,libraryView(tab==='saved'?await model.saved(user):[],tab==='collaborations'?await model.collaborations(user):[],tab,token,user,tab==='collaborations'?await model.labels():[],message));return;}
  if(path==='/notifications/count'){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({count:await model.unreadCount(user)}));return;}
  if(path==='/notifications/recent'){res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({items:await model.notifications(user,6),count:await model.unreadCount(user)}));return;}
  if(path==='/notifications'){html(res,notificationsView(await model.notifications(user),token,user));return;}
  if(path==='/artists'){const artists=await model.artists();html(res,artistsDirectory(artists.map(artist=>({...artist,avatarUrl:model.mediaUrl(artist.avatar_path)})),token,user));return;}
  if(path==='/admin/reports'){html(res,reportsView(await model.reports(user),token,url.searchParams.has('updated')?'Moderación actualizada.':''));return;}
  const moderation=path.match(/^\/admin\/reports\/project\/([1-9]\d*)$/);if(moderation){const p=await model.moderationProject(id(moderation[1]),user);if(!p){html(res,'Proyecto no encontrado.',404);return;}html(res,moderationView(p,token));return;}
  const report=path.match(/^\/reports\/project\/([1-9]\d*)$/);
  const discover=path.match(/^\/discover\/([1-9]\d*)$/);
  if(report||discover){const items=await model.publications(undefined,[id((report??discover)![1])]);const p=items[0];if(!p){html(res,'Publicación no disponible.',404);return;}html(res,report?reportView(p.id,p.title,token,user):feedView({items,nextCursor:null},token,user.id,user.role));return;}
  const match=path.match(/^\/artists\/([^/]+)$/);
  if(path==='/profile'||path==='/profile/edit'||match){
   let username=user.username;if(match){try{username=decodeURIComponent(match[1]);}catch{throw new ValidationError('Artista inválido.');}}
   const profile=await model.profile(username);if(!profile){html(res,'Artista no encontrado.',404);return;}
   const items=await catalogs.list();
   if(path==='/profile/edit'){html(res,profileForm(profile,items,token,user,'',undefined,{avatar:model.mediaUrl(profile.avatar_path),banner:model.mediaUrl(profile.banner_path)}));return;}
   const collaborations=await model.sharedCollaborationResults(profile.id,user.id);
   html(res,profileView(profile,items,token,user,collaborations,{avatar:model.mediaUrl(profile.avatar_path),banner:model.mediaUrl(profile.banner_path)}));return;
  }
  html(res,'Página no encontrada.',404);
 }catch(error){if(!(error instanceof ValidationError))throw error;html(res,layout('<h1>No se pudo guardar</h1><p role="alert">'+e(error.message)+'</p><a class="button" href="'+(path.startsWith('/admin')?'/admin/reports':path.startsWith('/profile')?'/profile/edit':'/library')+'">Volver</a>',token,'library',user.role),422);}
}
