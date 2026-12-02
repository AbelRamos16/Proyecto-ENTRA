
import {supabaseAdmin as db} from '../config/supabase.ts';
import {ValidationError} from './project.ts';
import {validateArtistProfile,requireAdmin} from './admin.ts';
import type {AuthUser} from './user.ts';
import type {CatalogItem} from './catalog.ts';
import type {FeedItem} from './feed.ts';

export type PublicProfile={
 id:string;
 username:string;
 display_name:string|null;
 bio:string|null;
 instrument_ids:number[];
 genre_ids:number[];
 avatar_path?:string|null;
 banner_path?:string|null;
};

export type ProfileProject={
 id:number; title:string; genre:string; bpm:number; musical_key:string;
 need:string; description:string; status:string; publication_status:'draft'|'published';
 collaboration_status:'searching'|'open'|'closed'; owner_id:string; username:string;
 artist_name:string; hook_start:number|null; hook_end:number|null; published_at:string|null;
 moderation_hidden:boolean;
};

export type Collaboration={
 id:number;
 proposal_id:number;
 project_id:number;
 artist_id:string;
 collaborator_id:string;
 status:'active'|'completed'|'cancelled';
 created_at:string;
 result_note:string;
 share_result:boolean;
 closed_at:string|null;
 projects:{title:string}|null;
 counterpart_name?:string;
 counterpart_username?:string;
};

export type CollaborationMessage={
 id:number;
 collaboration_id:number;
 sender_id:string;
 message:string;
 created_at:string;
 sender_name?:string;
};

export type Notification={
 id:number;
 kind:string;
 message:string;
 read_at:string|null;
 created_at:string;
};

export type Report={
 id:number;
 project_id:number;
 reason:string;
 status:string;
 created_at:string;
 projects:{
  title:string;
  moderation_hidden:boolean;
  moderation_reason:string;
 }|null;
};

const check=(error:{message:string}|null)=>{
 if(error)throw new Error('No se pudo completar la operación de comunidad. '+error.message);
};

export function validatePreferences(fields:URLSearchParams,items:CatalogItem[]){
 const profile=validateArtistProfile(fields);

 const select=(key:string,kind:string)=>{
  const raw=fields.getAll(key);
  const ids=[...new Set(raw.map(Number))];

  if(ids.length>12||ids.some(id=>
   !Number.isSafeInteger(id)||
   !items.some(c=>c.id===id&&c.kind===kind&&c.active)
  )){
   throw new ValidationError('Elige hasta 12 opciones activas por categoría.');
  }

  return ids;
 };

 return {
  ...profile,
  instrument_ids:select('instruments','instrument'),
  genre_ids:select('genres','genre')
 };
}

export class CommunityModel{

 async artists(){
  const {data,error}=await db
   .from('profiles')
   .select('id,username,display_name,bio,instrument_ids,genre_ids,avatar_path,banner_path')
   .order('username')
   .limit(100);

  check(error);
  return data as PublicProfile[];
 }

 async profile(username:string){
  if(!username||username.length>80)return undefined;

  const {data,error}=await db
   .from('profiles')
   .select('id,username,display_name,bio,instrument_ids,genre_ids,avatar_path,banner_path')
   .eq('username',username)
   .maybeSingle();

  check(error);
  return data as PublicProfile|undefined;
 }

 async saveProfile(user:AuthUser,fields:URLSearchParams,items:CatalogItem[]){
  const input=validatePreferences(fields,items);
  const {error}=await db
   .from('profiles')
   .update(input)
   .eq('id',user.id);

  if(error?.code==='23514'){
   throw new ValidationError('Revisa las opciones de tu perfil.');
  }

  check(error);
 }

 async profileProjects(ownerId:string,includeDrafts=false):Promise<ProfileProject[]>{
  let query=db.from('projects')
   .select('id,title,genre,bpm,musical_key,need,description,status,publication_status,collaboration_status,owner_id,hook_start,hook_end,published_at,moderation_hidden,profiles!projects_owner_id_fkey(username,display_name)')
   .eq('owner_id',ownerId)
   .eq('moderation_hidden',false)
   .order('updated_at',{ascending:false})
   .limit(100);
  if(!includeDrafts)query=query.eq('publication_status','published');
  const {data,error}=await query;
  check(error);
  return (data??[]).map((p:any)=>{
   const u=Array.isArray(p.profiles)?p.profiles[0]:p.profiles;
   return {...p,username:u?.username??'artista',artist_name:u?.display_name||u?.username||'Artista'} as ProfileProject;
  });
 }

 async saveProfileMedia(user:AuthUser,fields:URLSearchParams,items:CatalogItem[],media:{avatar?:File;banner?:File;removeAvatar?:boolean;removeBanner?:boolean}){
  const bucket='entra-artist-media';
  const uploaded:string[]=[];
  const current=await this.profile(user.username);
  if(!current)throw new ValidationError('Perfil no encontrado.');
  const next={avatar_path:media.removeAvatar?null:current.avatar_path,banner_path:media.removeBanner?null:current.banner_path};
  const saveImage=async(file:File|undefined,kind:'avatar'|'banner')=>{
   if(!file||file.size===0)return;
   if(file.size>5*1024*1024)throw new ValidationError('Cada imagen debe pesar 5 MB o menos.');
   const bytes=Buffer.from(await file.arrayBuffer());
   const mime=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png'
    :bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff?'image/jpeg'
    :bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'image/webp':'';
   if(!mime)throw new ValidationError('Usa una imagen PNG, JPG o WebP válida.');
   const extension=mime==='image/png'?'png':mime==='image/jpeg'?'jpg':'webp';
   const path=user.id+'/'+kind+'-'+crypto.randomUUID()+'.'+extension;
   const {error}=await db.storage.from(bucket).upload(path,bytes,{contentType:mime,upsert:false,cacheControl:'3600'});
   if(error)throw new Error('No se pudo guardar la imagen del perfil. '+error.message);
   uploaded.push(path);
   if(kind==='avatar')next.avatar_path=path;else next.banner_path=path;
  };
  try{
   await saveImage(media.avatar,'avatar');
   await saveImage(media.banner,'banner');
   const input=validatePreferences(fields,items);
   const {error}=await db.from('profiles').update({...input,...next}).eq('id',user.id);
   if(error?.code==='23514')throw new ValidationError('Revisa las opciones de tu perfil.');
   check(error);
   const removed=[
    media.removeAvatar||media.avatar?current.avatar_path:null,
    media.removeBanner||media.banner?current.banner_path:null
   ].filter((p):p is string=>Boolean(p));
   if(removed.length)await db.storage.from(bucket).remove(removed);
  }catch(error){
   if(uploaded.length)await db.storage.from(bucket).remove(uploaded);
   throw error;
  }
 }

 mediaUrl(path:string|null|undefined){
  if(!path)return null;
  return db.storage.from('entra-artist-media').getPublicUrl(path).data.publicUrl;
 }

 async publications(owner?:string,ids?:number[]){
  if(ids&&!ids.length)return [];

  let query=db
   .from('projects')
   .select('id,title,genre,bpm,musical_key,need,owner_id,hook_start,hook_end,published_at,profiles!projects_owner_id_fkey(username,display_name)')
   .eq('publication_status','published')
   .eq('moderation_hidden',false)
   .order('published_at',{ascending:false})
   .limit(100);

  if(owner)query=query.eq('owner_id',owner);
  if(ids)query=query.in('id',ids);

  const {data,error}=await query;
  check(error);

  return (data??[]).map((p:any)=>{
   const u=Array.isArray(p.profiles)?p.profiles[0]:p.profiles;

   return {
    ...p,
    username:u?.username??'artista',
    artist_name:u?.display_name||u?.username||'Artista'
   } as FeedItem;
  });
 }

 async saved(user:AuthUser){
  const {data,error}=await db
   .from('entra_saved_projects')
   .select('project_id')
   .eq('user_id',user.id)
   .order('created_at',{ascending:false})
   .limit(100);

  check(error);
  return this.publications(undefined,(data??[]).map(r=>r.project_id));
 }

 async saveProject(id:number,user:AuthUser,save:boolean){
  if(!save){
   const {error}=await db
    .from('entra_saved_projects')
    .delete()
    .eq('user_id',user.id)
    .eq('project_id',id);

   check(error);
   return;
  }

  const visible=await db
   .from('projects')
   .select('id')
   .eq('id',id)
   .eq('publication_status','published')
   .eq('moderation_hidden',false)
   .maybeSingle();

  check(visible.error);

  if(!visible.data){
   throw new ValidationError('Esta publicación ya no está disponible.');
  }

  const {error}=await db
   .from('entra_saved_projects')
   .upsert(
    {user_id:user.id,project_id:id},
    {onConflict:'user_id,project_id',ignoreDuplicates:true}
   );

  check(error);
 }

 async collaborations(user:AuthUser){
  const {data,error}=await db
   .from('entra_collaborations')
   .select('id,proposal_id,project_id,artist_id,collaborator_id,status,created_at,result_note,share_result,closed_at,projects(title)')
   .or('artist_id.eq.'+user.id+',collaborator_id.eq.'+user.id)
   .order('created_at',{ascending:false})
   .limit(100);

  check(error);

  const rows=data as unknown as Collaboration[];

  if(!rows.length)return rows;

  const ids=[
   ...new Set(
    rows.map(c=>c.artist_id===user.id?c.collaborator_id:c.artist_id)
   )
  ];

  const names=await db
   .from('profiles')
   .select('id,username,display_name')
   .in('id',ids);

  check(names.error);

  return rows.map(c=>{
   const artist=names.data?.find(
    a=>a.id===(c.artist_id===user.id?c.collaborator_id:c.artist_id)
   );

   return {
    ...c,
    counterpart_name:artist?.display_name||artist?.username||'Artista',
    counterpart_username:artist?.username
   };
  });
 }

 // NUEVO: resultados de colaboraciones que se pueden mostrar
 // en el perfil público de cualquiera de los dos participantes.
 async sharedCollaborationResults(profileId:string):Promise<Collaboration[]>{
  const {data,error}=await db
   .from('entra_collaborations')
   .select(`
    id,
    proposal_id,
    project_id,
    artist_id,
    collaborator_id,
    status,
    created_at,
    result_note,
    share_result,
    closed_at,
    projects(title)
   `)
   .eq('status','completed')
   .eq('share_result',true)
   .neq('result_note','')
   .or('artist_id.eq.'+profileId+',collaborator_id.eq.'+profileId)
   .order('closed_at',{ascending:false});

  check(error);

  return (data??[]) as unknown as Collaboration[];
 }

 async closeCollaboration(
  id:number,
  user:AuthUser,
  status:string,
  resultNote='',
  shareResult=false
 ){
  if(!['completed','cancelled'].includes(status)){
   throw new ValidationError('Selecciona un estado válido.');
  }

  const result=resultNote.trim()||
   (status==='completed'?'Colaboración completada.':'Colaboración cancelada.');

  if(status==='completed'&&result.length<10){
   throw new ValidationError('Registra qué ocurrió en al menos 10 caracteres.');
  }

  const {data,error}=await db
   .from('entra_collaborations')
   .update({
    status,
    result_note:result,
    share_result:shareResult
   })
   .eq('id',id)
   .eq('status','active')
   .or('artist_id.eq.'+user.id+',collaborator_id.eq.'+user.id)
   .select('id,project_id');

  if(error?.code==='23514'){
   throw new ValidationError('Esta colaboración ya está cerrada.');
  }

  check(error);

  if(!data?.length){
   throw new ValidationError('Colaboración no encontrada o ya cerrada.');
  }
 }

 async collaborationMessages(id:number,user:AuthUser):Promise<CollaborationMessage[]>{
  const participation=await db
   .from('entra_collaborations')
   .select('id')
   .eq('id',id)
   .or('artist_id.eq.'+user.id+',collaborator_id.eq.'+user.id)
   .maybeSingle();

  check(participation.error);

  if(!participation.data){
   throw new ValidationError('Colaboración no encontrada.');
  }

  const {data,error}=await db
   .from('entra_collaboration_messages')
   .select('id,collaboration_id,sender_id,message,created_at')
   .eq('collaboration_id',id)
   .order('created_at',{ascending:true})
   .limit(200);

  check(error);

  const rows=(data??[]) as CollaborationMessage[];

  if(!rows.length)return rows;

  const ids=[...new Set(rows.map(row=>row.sender_id))];

  const names=await db
   .from('profiles')
   .select('id,username,display_name')
   .in('id',ids);

  check(names.error);

  return rows.map(row=>{
   const profile=names.data?.find(profile=>profile.id===row.sender_id);

   return {
    ...row,
    sender_name:profile?.display_name||profile?.username||'Artista'
   };
  });
 }

 async sendCollaborationMessage(id:number,user:AuthUser,message:string):Promise<void>{
  message=message.trim();

  if(message.length<1||message.length>2000){
   throw new ValidationError('El mensaje debe tener entre 1 y 2000 caracteres.');
  }

  const participation=await db
   .from('entra_collaborations')
   .select('id,status')
   .eq('id',id)
   .eq('status','active')
   .or('artist_id.eq.'+user.id+',collaborator_id.eq.'+user.id)
   .maybeSingle();

  check(participation.error);

  if(!participation.data){
   throw new ValidationError('Solo se puede chatear en una colaboración activa.');
  }

  const {error}=await db
   .from('entra_collaboration_messages')
   .insert({
    collaboration_id:id,
    sender_id:user.id,
    message
   });

  check(error);
 }

 async unreadCount(user:AuthUser){
  const {count,error}=await db
   .from('entra_notifications')
   .select('id',{count:'exact',head:true})
   .eq('user_id',user.id)
   .is('read_at',null);

  check(error);
  return count??0;
 }

 async notifications(user:AuthUser){
  const {data,error}=await db
   .from('entra_notifications')
   .select('id,kind,message,read_at,created_at')
   .eq('user_id',user.id)
   .order('created_at',{ascending:false})
   .limit(100);

  check(error);
  return data as Notification[];
 }

 async markRead(user:AuthUser,id?:number){
  let q=db
   .from('entra_notifications')
   .update({read_at:new Date().toISOString()})
   .eq('user_id',user.id)
   .is('read_at',null);

  if(id)q=q.eq('id',id);

  const {error}=await q;
  check(error);
 }

 async report(id:number,user:AuthUser,reason:string){
  reason=reason.trim();

  if(reason.length<10||reason.length>500){
   throw new ValidationError('Describe el problema en entre 10 y 500 caracteres.');
  }

  const visible=await db
   .from('projects')
   .select('id')
   .eq('id',id)
   .eq('publication_status','published')
   .eq('moderation_hidden',false)
   .maybeSingle();

  check(visible.error);

  if(!visible.data){
   throw new ValidationError('La publicación ya no está disponible.');
  }

  const {error}=await db
   .from('entra_reports')
   .insert({
    reporter_id:user.id,
    project_id:id,
    reason
   });

  if(error?.code==='23505'){
   throw new ValidationError('Ya reportaste esta publicación.');
  }

  check(error);
 }

 async moderationProject(id:number,user:AuthUser){
  requireAdmin(user);

  const {data,error}=await db
   .from('projects')
   .select('id,title,moderation_hidden,moderation_reason')
   .eq('id',id)
   .maybeSingle();

  check(error);
  return data;
 }

 async reports(user:AuthUser){
  requireAdmin(user);

  const {data,error}=await db
   .from('entra_reports')
   .select('id,project_id,reason,status,created_at,projects(title,moderation_hidden,moderation_reason)')
   .order('created_at',{ascending:false})
   .limit(100);

  check(error);
  return data as unknown as Report[];
 }

 async moderate(user:AuthUser,id:number,hidden:boolean,reason:string){
  requireAdmin(user);

  if(reason.trim().length<10||reason.trim().length>500){
   throw new ValidationError('Explica el motivo en entre 10 y 500 caracteres.');
  }

  const {error}=await db.rpc('entra_moderate_project',{
   p_actor:user.id,
   p_project:id,
   p_hidden:hidden,
   p_reason:reason.trim()
  });

  check(error);
 }

 async dismiss(user:AuthUser,id:number){
  requireAdmin(user);

  const {error}=await db
   .from('entra_reports')
   .update({
    status:'dismissed',
    resolved_by:user.id,
    resolved_at:new Date().toISOString()
   })
   .eq('id',id)
   .eq('status','open');

  check(error);
 }
}
