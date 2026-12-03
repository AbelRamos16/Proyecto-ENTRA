import {supabaseAdmin as db} from '../config/supabase.ts';
import {parseBuffer} from 'music-metadata';
import {ValidationError} from './project.ts';
import type {AuthUser} from './user.ts';
import {AudioStorage} from './audio-storage.ts';
import {randomUUID} from 'node:crypto';
import type {AudioUploadTicket} from './audio-storage.ts';
import {proposalNotifier} from '../services/proposal-email.ts';
const audioStorage=new AudioStorage();
export async function validateProposalAudio(file:File){
 if(!file.size||file.size>10*1024*1024)throw new ValidationError('Adjunta un audio de hasta 10 MB y 60 segundos.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 try{
  const {format}=await parseBuffer(bytes,{size:bytes.length},{duration:true});
  const duration=format.duration;
  const mime=format.container==='WAVE'?'audio/wav':format.codec?.includes('Layer 3')?'audio/mpeg':null;
  if(!mime||!duration||!Number.isFinite(duration)||duration<.5||duration>60.1)throw new Error();
  return {bytes,duration,mime};
 }catch{throw new ValidationError('La propuesta debe ser un WAV o MP3 válido de 0,5 a 60 segundos.');}
}
export type Proposal={id:number;project_id:number;applicant_id:string;recipient_id:string;message:string;audio_mime:string|null;audio_duration:number|null;audio_storage_path?:string|null;status:'pending'|'accepted'|'rejected'|'withdrawn';created_at:string;projects:{title:string}|null;artist_name?:string;collaboration_id?:number};
export class ProposalModel{
 async studioProject(id:number,user:AuthUser){
  const {data,error}=await db.from('projects').select('id,title,need,description,bpm,musical_key,audio_duration,hook_start,hook_end,owner_id,profiles!projects_owner_id_fkey(username,display_name)').eq('id',id).eq('publication_status','published').eq('moderation_hidden',false).maybeSingle();
  if(error)throw new Error('No se pudo cargar el proyecto para el estudio.');
  if(!data||data.owner_id===user.id)throw new ValidationError('Este proyecto no admite propuestas.');
  const profile=Array.isArray(data.profiles)?data.profiles[0]:data.profiles;
  return {...data,artist_name:profile?.display_name||profile?.username||'Artista'};
 }
 async createUploadTicket(project:number,user:AuthUser,fileName:string,mimeType:string):Promise<AudioUploadTicket>{
  const target=await db.from('projects').select('id,owner_id').eq('id',project).eq('publication_status','published').eq('moderation_hidden',false).maybeSingle();
  if(target.error)throw new Error('No se pudo revisar el proyecto.');
  if(!target.data||target.data.owner_id===user.id)throw new ValidationError('Este proyecto no admite propuestas.');
  return audioStorage.createUploadTicket(user.id,'proposals',fileName,mimeType);
 }
 async create(project:number,user:AuthUser,message:string,file?:File,audioPath?:string,audioName='propuesta.wav'){
  message=message.trim();if(message.length<5||message.length>1000)throw new ValidationError('Describe tu aporte en entre 5 y 1000 caracteres.');
  let path=audioPath||null,audio:{bytes:Uint8Array;duration:number;mime:string}|null=null;
  if(file){
   audio=await validateProposalAudio(file);
   path='proposals/'+user.id+'/'+randomUUID()+(audio.mime==='audio/wav'?'.wav':'.mp3');
   await audioStorage.upload(path,audio.bytes,audio.mime);
  }else if(path){
   if(!path.startsWith('proposals/'+user.id+'/'))throw new ValidationError('La muestra no pertenece a tu cuenta.');
   const bytes=await audioStorage.download(path);
   const mime=audioName.toLowerCase().endsWith('.wav')?'audio/wav':'audio/mpeg';
   const copy=new ArrayBuffer(bytes.byteLength);new Uint8Array(copy).set(bytes);
   audio=await validateProposalAudio(new File([copy],audioName,{type:mime}));
  }
  const target=await db.from('projects').select('owner_id,title').eq('id',project).maybeSingle();
  if(target.error||!target.data){if(path)await audioStorage.remove([path]);throw new ValidationError('El proyecto ya no está disponible.');}
  const {data,error}=await db.rpc('entra_submit_proposal',{p_actor:user.id,p_project:project,p_message:message,p_audio_path:path,p_mime:audio?.mime??null,p_duration:audio?.duration??null});
  if(error){if(path)await audioStorage.remove([path]);if(['23505','22023','42501','P0002'].includes(error.code))throw new ValidationError(error.code==='23505'?'Ya enviaste una propuesta a este proyecto.':error.message);throw new Error('No se pudo guardar la propuesta. Revisa la migración de Storage.');}
  if(target.data.owner_id){
   try{
    const [recipient,artist]=await Promise.all([
     db.auth.admin.getUserById(target.data.owner_id),
     db.from('profiles').select('display_name,username').eq('id',user.id).maybeSingle()
    ]);
    const email=recipient.data.user?.email;
    if(!email)throw new Error('La cuenta propietaria no tiene un correo registrado en Auth.');
    await proposalNotifier.send({to:email,title:target.data.title,from:artist.data?.display_name||artist.data?.username||user.username,message});
   }catch(error){console.error('[proposal-email] La propuesta quedó guardada, pero no se pudo enviar el aviso:',error instanceof Error?error.message:'Error desconocido');}
  }
  return data as number;
 }
 async list(user:AuthUser){
  const columns='id,project_id,applicant_id,recipient_id,message,audio_mime,audio_duration,status,created_at,projects(title)';
  const [received,sent]=await Promise.all([
   db.from('entra_proposals').select(columns).eq('recipient_id',user.id).order('created_at',{ascending:false}).limit(100),
   db.from('entra_proposals').select(columns).eq('applicant_id',user.id).order('created_at',{ascending:false}).limit(100),
  ]);
  if(received.error||sent.error)throw new Error('No se pudieron cargar las propuestas. Aplica 20261118_audio_proposals.sql.');
  const rows=[...new Map([...(received.data??[]),...(sent.data??[])].map(row=>[row.id,row])).values()] as unknown as Proposal[];
  const ids=[...new Set(rows.flatMap(p=>[p.applicant_id,p.recipient_id]))];
  const acceptedIds=rows.filter(proposal=>proposal.status==='accepted').map(proposal=>proposal.id);
  const collaborations=acceptedIds.length
   ?await db.from('entra_collaborations').select('id,proposal_id').in('proposal_id',acceptedIds)
   :{data:[],error:null};
  if(collaborations.error)throw new Error('No se pudieron cargar los chats de las propuestas aceptadas.');
  const withCollaboration=rows.map(proposal=>({...proposal,collaboration_id:collaborations.data?.find(row=>row.proposal_id===proposal.id)?.id}));
  if(!ids.length)return withCollaboration;
  const names=await db.from('profiles').select('id,username,display_name').in('id',ids);
  if(names.error)throw new Error('No se pudieron consultar los artistas.');
  return withCollaboration.map(p=>({...p,artist_name:names.data.find(n=>n.id===(p.recipient_id===user.id?p.applicant_id:p.recipient_id))?.display_name||names.data.find(n=>n.id===(p.recipient_id===user.id?p.applicant_id:p.recipient_id))?.username||'Artista'}));
 }
 async audio(id:number,user:AuthUser){
  const {data,error}=await db.from('entra_proposals').select('audio_bytes,audio_storage_path,audio_mime').eq('id',id).or('applicant_id.eq.'+user.id+',recipient_id.eq.'+user.id).maybeSingle();
  if(error)throw new Error('No se pudo leer la propuesta.');if(!data)return;
  if(data.audio_storage_path)return {bytes:await audioStorage.download(data.audio_storage_path),mime:data.audio_mime as string};
  if(!data.audio_bytes)return;
  if(typeof data.audio_bytes!=='string'||!/^\\x(?:[0-9a-f]{2})+$/i.test(data.audio_bytes))throw new Error('Audio inválido.');
  return {bytes:new Uint8Array(Buffer.from(data.audio_bytes.slice(2),'hex')),mime:data.audio_mime as string};
 }
 async decide(id:number,status:string,user:AuthUser):Promise<number|boolean>{
  if(!['accepted','rejected'].includes(status))throw new ValidationError('Decisión inválida.');
  const {data,error}=await db.from('entra_proposals').update({status,decided_at:new Date().toISOString()}).eq('id',id).eq('recipient_id',user.id).eq('status','pending').select('id,project_id,recipient_id,applicant_id');
  if(error)throw new Error('No se pudo actualizar la propuesta.');
  const proposal=data?.[0];if(!proposal)return false;
  if(status!=='accepted')return true;
  const {error:collaborationError}=await db.from('entra_collaborations').upsert({
   proposal_id:proposal.id,project_id:proposal.project_id,
   artist_id:proposal.recipient_id,collaborator_id:proposal.applicant_id
  },{onConflict:'proposal_id',ignoreDuplicates:true});
  if(collaborationError)throw new Error('La propuesta fue aceptada, pero no se pudo preparar la colaboración.');
  const collaboration=await db.from('entra_collaborations').select('id').eq('proposal_id',proposal.id).maybeSingle();
  if(collaboration.error||!collaboration.data)throw new Error('La propuesta fue aceptada, pero no se pudo abrir su chat.');
  return Number(collaboration.data.id);
 }
 async withdraw(id:number,user:AuthUser){
  const {data,error}=await db.from('entra_proposals').delete().eq('id',id).eq('applicant_id',user.id).eq('status','pending').select('id,project_id,recipient_id,audio_storage_path');
  if(error)throw new Error('No se pudo eliminar la propuesta.');
  const proposal=data?.[0];
  if(!proposal)return false;
  if(proposal.audio_storage_path){
   try{await audioStorage.remove([proposal.audio_storage_path]);}
   catch(error){console.error('[proposal] No se pudo limpiar el audio de la propuesta eliminada:',error instanceof Error?error.message:'Error desconocido');}
  }
  const pending=await db.from('entra_proposals').select('id',{count:'exact',head:true}).eq('project_id',proposal.project_id).eq('recipient_id',proposal.recipient_id).eq('status','pending');
  if(!pending.error&&pending.count===0){
   const notice=await db.from('entra_notifications').delete().eq('user_id',proposal.recipient_id).eq('project_id',proposal.project_id).eq('kind','proposal');
   if(notice.error)console.error('[proposal] No se pudo limpiar el aviso de la propuesta eliminada:',notice.error.message);
  }
  return true;
 }
}
