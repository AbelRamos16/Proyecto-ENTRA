
import {supabaseAdmin as db} from '../config/supabase.ts';
import {ValidationError} from './project.ts';
import {validateArtistProfile,requireAdmin} from './admin.ts';
import type {AuthUser} from './user.ts';
import type {CatalogItem} from './catalog.ts';
import type {FeedItem} from './feed.ts';
import {AudioStorage} from './audio-storage.ts';
import {getFeaturedJamendoInstrumentals} from '../services/jamendo.ts';
import {parseBuffer} from 'music-metadata';

const audioStorage=new AudioStorage();

export type PublicProfile={
 avatarUrl?:string|null;
 id:string;
 username:string;
 display_name:string|null;
 bio:string|null;
 instrument_ids:number[];
 genre_ids:number[];
 avatar_path?:string|null;
 banner_path?:string|null;
 account_type?:'artist'|'label';
 label_name?:string;
 label_website?:string;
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
 result_title?:string;
 result_link?:string;
 result_audio_path?:string|null;
 result_audio_mime?:string|null;
 result_label_id?:string|null;
 result_label_name?:string;
 artist_completed?:boolean;
 collaborator_completed?:boolean;
 artist_share_result?:boolean;
 collaborator_share_result?:boolean;
 projects:{title:string}|null;
 counterpart_name?:string;
 counterpart_username?:string;
 result_participants?:{id:string;username:string;display_name:string|null;avatar_url:string|null}[];
 result_likes?:number;
 result_liked_by_me?:boolean;
 result_comments?:{id:number;user_id:string;body:string;created_at:string;username:string;display_name:string|null;avatar_url:string|null}[];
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
 project_id:number|null;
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
   .select('id,username,display_name,bio,instrument_ids,genre_ids,avatar_path,banner_path,account_type,label_name,label_website')
   .order('username')
   .limit(100);

  check(error);
  return data as PublicProfile[];
 }

 async profile(username:string){
  if(!username||username.length>80)return undefined;

  const {data,error}=await db
   .from('profiles')
   .select('id,username,display_name,bio,instrument_ids,genre_ids,avatar_path,banner_path,account_type,label_name,label_website')
   .eq('username',username)
   .maybeSingle();

  check(error);
  return data as PublicProfile|undefined;
 }

 async saveProfile(user:AuthUser,fields:URLSearchParams,items:CatalogItem[]){
  const input=validatePreferences(fields,items);
  const accountType=fields.get('accountType')==='label'?'label':'artist';
  const labelName=(fields.get('labelName')??'').trim();
  const labelWebsite=(fields.get('labelWebsite')??'').trim();
  if(accountType==='label'&&!labelName)throw new ValidationError('Escribe el nombre de la discográfica.');
  if(labelName.length>100)throw new ValidationError('El nombre de la discográfica supera 100 caracteres.');
  if(labelWebsite){try{const link=new URL(labelWebsite);if(!['http:','https:'].includes(link.protocol)||labelWebsite.length>300)throw new Error();}catch{throw new ValidationError('El enlace de la discográfica debe ser una URL http o https.');}}
  const {error}=await db
   .from('profiles')
   .update({...input,account_type:accountType,label_name:accountType==='label'?labelName:'',label_website:accountType==='label'?labelWebsite:''})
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
   const accountType=fields.get('accountType')==='label'?'label':'artist';
   const labelName=(fields.get('labelName')??'').trim();
   const labelWebsite=(fields.get('labelWebsite')??'').trim();
   if(accountType==='label'&&!labelName)throw new ValidationError('Escribe el nombre de la discográfica.');
   if(labelName.length>100)throw new ValidationError('El nombre de la discográfica supera 100 caracteres.');
   if(labelWebsite){try{const link=new URL(labelWebsite);if(!['http:','https:'].includes(link.protocol)||labelWebsite.length>300)throw new Error();}catch{throw new ValidationError('El enlace de la discográfica debe ser una URL http o https.');}}
   const {error}=await db.from('profiles').update({...input,...next,account_type:accountType,label_name:accountType==='label'?labelName:'',label_website:accountType==='label'?labelWebsite:''}).eq('id',user.id);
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
  const items=await this.publications(undefined,(data??[]).map(r=>r.project_id));
  const demos=items.filter(item=>/^entra\.demo\.\d+@example\.com$/i.test(item.username));
  if(demos.length)try{const tracks=await getFeaturedJamendoInstrumentals();if(tracks.length)for(const item of demos){const track=tracks[Math.abs(item.id)%tracks.length];item.demoInstrumental=track;const hookLength=Math.min(12,Math.max(1,track.duration));item.hook_start=Math.min(Number(item.hook_start)||0,Math.max(0,track.duration-hookLength));item.hook_end=Math.min(track.duration,item.hook_start+hookLength);}}catch{/* La biblioteca conserva la publicación aunque falle el catálogo. */}
  return items;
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
  // Repara colaboraciones aceptadas que no se hubieran creado por el trigger SQL.
  const accepted=await db.from('entra_proposals')
   .select('id,project_id,recipient_id,applicant_id')
   .eq('status','accepted')
   .or('recipient_id.eq.'+user.id+',applicant_id.eq.'+user.id);
  check(accepted.error);
  if(accepted.data?.length){
   const repaired=await db.from('entra_collaborations').upsert(accepted.data.map(proposal=>({
    proposal_id:proposal.id,
    project_id:proposal.project_id,
    artist_id:proposal.recipient_id,
    collaborator_id:proposal.applicant_id,
   })),{onConflict:'proposal_id',ignoreDuplicates:true});
   check(repaired.error);
  }

  const {data,error}=await db
   .from('entra_collaborations')
   .select('id,proposal_id,project_id,artist_id,collaborator_id,status,created_at,result_note,share_result,closed_at,result_title,result_link,result_audio_path,result_audio_mime,result_label_id,artist_completed,collaborator_completed,artist_share_result,collaborator_share_result,projects(title)')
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

  const labelIds=[...new Set(rows.flatMap(row=>row.result_label_id?[row.result_label_id]:[]))];
  const labels=labelIds.length?await db.from('profiles').select('id,label_name,username').in('id',labelIds):{data:[],error:null};
  check(labels.error);
  return rows.map(c=>{
   const artist=names.data?.find(
    a=>a.id===(c.artist_id===user.id?c.collaborator_id:c.artist_id)
   );

   return {
    ...c,
    counterpart_name:artist?.display_name||artist?.username||'Artista',
    counterpart_username:artist?.username,
    result_label_name:labels.data?.find(label=>label.id===c.result_label_id)?.label_name||labels.data?.find(label=>label.id===c.result_label_id)?.username||''
   };
  });
 }

 // NUEVO: resultados de colaboraciones que se pueden mostrar
 // en el perfil público de cualquiera de los dos participantes.
 async sharedCollaborationResults(profileId:string,currentUserId:string):Promise<Collaboration[]>{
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
    result_title,result_link,result_audio_path,result_audio_mime,result_label_id,artist_completed,collaborator_completed,artist_share_result,collaborator_share_result,
    projects(title)
   `)
   .eq('status','completed')
   .eq('share_result',true)
   .neq('result_note','')
   .or('artist_id.eq.'+profileId+',collaborator_id.eq.'+profileId)
   .order('closed_at',{ascending:false});

  check(error);

  const rows=(data??[]) as unknown as Collaboration[];
  if(!rows.length)return rows;
  const collaborationIds=rows.map(row=>row.id);
  const profileIds=[...new Set(rows.flatMap(row=>[row.artist_id,row.collaborator_id]))];
  const [likes,comments,labels]=await Promise.all([
   db.from('entra_collaboration_likes').select('collaboration_id,user_id').in('collaboration_id',collaborationIds),
   db.from('entra_collaboration_comments').select('id,collaboration_id,user_id,body,created_at').in('collaboration_id',collaborationIds).order('created_at',{ascending:true}),
   (()=>{const labelIds=[...new Set(rows.flatMap(row=>row.result_label_id?[row.result_label_id]:[]))];return labelIds.length?db.from('profiles').select('id,label_name,username').in('id',labelIds):Promise.resolve({data:[],error:null});})()
  ]);
  check(likes.error);check(comments.error);check(labels.error);
  const allProfileIds=[...new Set([...profileIds,...(comments.data??[]).map(comment=>comment.user_id)])];
  const people=await db.from('profiles').select('id,username,display_name,avatar_path,label_name').in('id',allProfileIds);
  check(people.error);
  return rows.map(row=>{
   const participants=profileIds.filter(personId=>personId===row.artist_id||personId===row.collaborator_id).map(personId=>people.data?.find(person=>person.id===personId)).filter((person):person is NonNullable<typeof person>=>Boolean(person)).map(person=>({id:person.id,username:person.username,display_name:person.display_name,avatar_url:this.mediaUrl(person.avatar_path)}));
   const rowLikes=(likes.data??[]).filter(like=>like.collaboration_id===row.id);
   const rowComments=(comments.data??[]).filter(comment=>comment.collaboration_id===row.id).map(comment=>{const author=people.data?.find(person=>person.id===comment.user_id);return {id:comment.id,user_id:comment.user_id,body:comment.body,created_at:comment.created_at,username:author?.username??'artista',display_name:author?.display_name??null,avatar_url:this.mediaUrl(author?.avatar_path)};});
   const label=labels.data?.find(item=>item.id===row.result_label_id);
   return {...row,result_label_name:label?.label_name||label?.username||'',result_participants:participants,result_likes:rowLikes.length,result_liked_by_me:rowLikes.some(like=>like.user_id===currentUserId),result_comments:rowComments};
  });
 }

 async toggleResultLike(id:number,user:AuthUser){
  const access=await db.from('entra_collaborations').select('id').eq('id',id).eq('status','completed').eq('share_result',true).maybeSingle();
  check(access.error);if(!access.data)throw new ValidationError('Este resultado no está disponible.');
  const existing=await db.from('entra_collaboration_likes').select('collaboration_id').eq('collaboration_id',id).eq('user_id',user.id).maybeSingle();
  check(existing.error);
  if(existing.data){const removed=await db.from('entra_collaboration_likes').delete().eq('collaboration_id',id).eq('user_id',user.id);check(removed.error);}
  else{const added=await db.from('entra_collaboration_likes').insert({collaboration_id:id,user_id:user.id});check(added.error);}
 }

 async addResultComment(id:number,user:AuthUser,body:string){
  const message=body.trim();if(!message||message.length>1000)throw new ValidationError('El comentario debe tener entre 1 y 1000 caracteres.');
  const access=await db.from('entra_collaborations').select('id').eq('id',id).eq('status','completed').eq('share_result',true).maybeSingle();
  check(access.error);if(!access.data)throw new ValidationError('Este resultado no está disponible.');
  const added=await db.from('entra_collaboration_comments').insert({collaboration_id:id,user_id:user.id,body:message});check(added.error);
 }

 async createReleaseUploadTicket(id:number,user:AuthUser,fileName:string,mimeType:string){
  const access=await db.from('entra_collaborations').select('id').eq('id',id).eq('status','active').or('artist_id.eq.'+user.id+',collaborator_id.eq.'+user.id).maybeSingle();
  check(access.error);if(!access.data)throw new ValidationError('Solo los participantes pueden preparar el resultado.');
  return audioStorage.createUploadTicket(user.id,'releases',fileName,mimeType);
 }

 async sharedResultAudio(id:number){
  const row=await db.from('entra_collaborations').select('result_audio_path,result_audio_mime').eq('id',id).eq('status','completed').eq('share_result',true).maybeSingle();
  check(row.error);if(!row.data?.result_audio_path)return undefined;
  return {bytes:await audioStorage.download(row.data.result_audio_path),mime:row.data.result_audio_mime||'audio/mpeg'};
 }

 async labels(){
  const {data,error}=await db.from('profiles').select('id,label_name,username').eq('account_type','label').order('label_name').limit(100);
  check(error);return data??[];
 }

 async closeCollaboration(
  id:number,
  user:AuthUser,
  status:string,
  resultNote='',
  shareResult=false,
  resultTitle='',
  resultLink='',
  resultAudioPath='',
  resultAudioName='',
  labelId=''
 ){
  if(!['completed','cancelled'].includes(status)){
   throw new ValidationError('Selecciona un estado válido.');
  }

  const result=resultNote.trim()||'Colaboración cancelada.';

  if(status==='completed'&&resultNote.trim()&&result.length<10){
   throw new ValidationError('Registra qué ocurrió en al menos 10 caracteres.');
  }

  resultTitle=resultTitle.trim();resultLink=resultLink.trim();
  if(resultTitle.length>120)throw new ValidationError('El título del resultado no puede superar 120 caracteres.');
  if(resultLink){try{const link=new URL(resultLink);if(!['http:','https:'].includes(link.protocol)||resultLink.length>1000)throw new Error();}catch{throw new ValidationError('El enlace del resultado debe ser una URL http o https.');}}
  if(resultAudioPath&&!resultAudioPath.startsWith('releases/'+user.id+'/'))throw new ValidationError('El audio del resultado no pertenece a tu cuenta.');
  if(labelId){const label=await db.from('profiles').select('id').eq('id',labelId).eq('account_type','label').maybeSingle();check(label.error);if(!label.data)throw new ValidationError('Selecciona una discográfica válida.');}
  if(resultAudioPath){
   const bytes=await audioStorage.download(resultAudioPath);
   try{const meta=await parseBuffer(bytes,{size:bytes.length},{duration:true}),mime=meta.format.container==='WAVE'?'audio/wav':meta.format.codec?.includes('Layer 3')?'audio/mpeg':'';if(bytes.length>10*1024*1024||!meta.format.duration||meta.format.duration>600||!mime||mime!==(resultAudioName.toLowerCase().endsWith('.wav')?'audio/wav':'audio/mpeg'))throw new Error();}
   catch{await audioStorage.remove([resultAudioPath]);throw new ValidationError('El resultado debe ser un audio WAV o MP3 válido de hasta 10 minutos.');}
  }

  if(status==='completed'){
   const {data,error}=await db.rpc('entra_confirm_collaboration_completion',{
    p_actor:user.id,p_collaboration:id,p_result_note:resultNote.trim(),p_share_result:shareResult,
    p_result_title:resultTitle,p_result_link:resultLink,p_audio_path:resultAudioPath||null,
    p_audio_mime:resultAudioPath?(resultAudioName.toLowerCase().endsWith('.wav')?'audio/wav':'audio/mpeg'):null,
    p_label_id:labelId||null
   });
   if(error?.code==='22023'||error?.code==='42501'||error?.code==='P0002')throw new ValidationError(error.message);
   check(error);return data as 'waiting'|'completed';
  }

  const {data,error}=await db
   .from('entra_collaborations')
   .update({
    status,
    result_note:result,
    share_result:shareResult,
    result_title:resultTitle,
    result_link:resultLink,
    result_audio_path:resultAudioPath||null,
    result_audio_mime:resultAudioPath?(resultAudioName.toLowerCase().endsWith('.wav')?'audio/wav':'audio/mpeg'):null,
    result_label_id:labelId||null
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

 async notifications(user:AuthUser,limit=100){
  const {data,error}=await db
   .from('entra_notifications')
   .select('id,project_id,kind,message,read_at,created_at')
   .eq('user_id',user.id)
   .order('created_at',{ascending:false})
   .limit(Math.max(1,Math.min(100,limit)));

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
