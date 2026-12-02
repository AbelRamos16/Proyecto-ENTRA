import 'dotenv/config';
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';

const url=process.env.SUPABASE_URL;
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url||!key)throw new Error('Define SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env.');
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const bucket='entra-audio';

function bytesOf(value){
 if(value instanceof Uint8Array)return new Uint8Array(value);
 if(typeof value==='string'&&/^\\x(?:[0-9a-f]{2})+$/i.test(value))return new Uint8Array(Buffer.from(value.slice(2),'hex'));
 throw new Error('Se encontró un formato bytea desconocido; no se modificó ese registro.');
}

async function migrate(table,kind){
 let total=0;
 for(;;){
  const {data,error}=await db.from(table).select(kind==='projects'
   ?'id,owner_id,audio_bytes,audio_name'
   :'id,applicant_id,audio_bytes,audio_mime').is('audio_storage_path',null).not('audio_bytes','is',null).limit(100);
  if(error)throw new Error('No se pudo leer '+table+': '+error.message);
  if(!data?.length)break;
  for(const row of data){
   const bytes=bytesOf(row.audio_bytes);
   const mime=kind==='projects'?'audio/mpeg':row.audio_mime;
   const owner=kind==='projects'?row.owner_id:row.applicant_id;
   const extension=mime==='audio/wav'?'wav':'mp3';
   const path=kind+'/'+owner+'/'+randomUUID()+'.'+extension;
   const uploaded=await db.storage.from(bucket).upload(path,bytes,{contentType:mime,upsert:false,cacheControl:'3600'});
   if(uploaded.error)throw new Error('No se pudo copiar '+table+' #'+row.id+': '+uploaded.error.message);
   const update=await db.from(table).update({audio_storage_path:path,audio_bytes:null}).eq('id',row.id);
   if(update.error){
    await db.storage.from(bucket).remove([path]);
    throw new Error('No se pudo actualizar '+table+' #'+row.id+': '+update.error.message);
   }
   total++;
  }
 }
 return total;
}

const projects=await migrate('projects','projects');
const proposals=await migrate('entra_proposals','proposals');
console.log('Audios migrados a Supabase Storage: '+projects+' proyectos, '+proposals+' propuestas.');
