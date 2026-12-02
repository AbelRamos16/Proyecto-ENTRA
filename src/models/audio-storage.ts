import {randomUUID} from 'node:crypto';
import {supabaseAdmin} from '../config/supabase.ts';
import {env} from '../config/env.ts';
import {ValidationError} from './project.ts';

export type AudioUploadKind='projects'|'proposals'|'releases';
export type AudioUploadTicket={path:string;token:string;signedUrl:string;publicKey:string};

const bucket='entra-audio';

export class AudioStorage{
 async createPlaybackUrl(path:string,expiresIn=300):Promise<string>{
  const {data,error}=await supabaseAdmin.storage.from(bucket).createSignedUrl(path,expiresIn);
  if(error||!data?.signedUrl)throw new Error('No se pudo preparar la reproducción del audio.');
  return data.signedUrl;
 }

 async createUploadTicket(ownerId:string,kind:AudioUploadKind,fileName:string,mimeType:string):Promise<AudioUploadTicket>{
  const ext=fileName.toLowerCase().split('.').at(-1);
  const allowed=kind==='projects'
   ?ext==='mp3'&&mimeType==='audio/mpeg'
   :((ext==='mp3'&&mimeType==='audio/mpeg')||(ext==='wav'&&mimeType==='audio/wav'));
  if(!allowed)throw new ValidationError(kind==='projects'?'Adjunta un MP3 válido.':'Adjunta un MP3 o WAV válido.');
  const path=kind+'/'+ownerId+'/'+randomUUID()+'.'+ext;
  const {data,error}=await supabaseAdmin.storage.from(bucket).createSignedUploadUrl(path,{upsert:false});
  if(error)throw new Error('No se pudo preparar la subida de audio: '+error.message);
  return {path,token:data.token,signedUrl:data.signedUrl,publicKey:env.supabaseAnonKey};
 }

 async download(path:string):Promise<Uint8Array>{
  const {data,error}=await supabaseAdmin.storage.from(bucket).download(path);
  if(error||!data)throw new ValidationError('No se encontró el audio guardado.');
  const bytes=new Uint8Array(await data.arrayBuffer());
  if(!bytes.length||bytes.length>25*1024*1024)throw new ValidationError('El audio guardado supera el tamaño permitido.');
  return bytes;
 }

 async upload(path:string,bytes:Uint8Array,mimeType:string):Promise<void>{
  const {error}=await supabaseAdmin.storage.from(bucket).upload(path,bytes,{contentType:mimeType,upsert:false,cacheControl:'3600'});
  if(error)throw new Error('No se pudo copiar el audio a Storage: '+error.message);
 }

 async remove(paths:string[]):Promise<void>{
  if(!paths.length)return;
  const {error}=await supabaseAdmin.storage.from(bucket).remove(paths);
  if(error)throw new Error('No se pudo retirar el audio anterior de Storage: '+error.message);
 }
}
