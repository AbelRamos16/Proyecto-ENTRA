
import { supabaseAdmin } from '../config/supabase.ts';
import type { AuthUser } from './user.ts';
import type { ProjectAudio } from './audio.ts';
import { requirePublishable } from './publication.ts';
import {AudioStorage} from './audio-storage.ts';

export const genres = [
  'Alternativo',
  'Electrónica',
  'Hip hop',
  'Indie',
  'Pop',
  'Rock',
];

export const statuses = [
  'Borrador',
  'Buscando colaboración',
  'En producción',
  'Finalizado',
];
export const collaborationStatuses = [
  { value: 'searching', label: 'Buscando colaboración' },
  { value: 'open', label: 'Colaboración acordada · abierta a más propuestas' },
  { value: 'closed', label: 'Colaboración acordada · cerrada' },
] as const;
export type CollaborationSearchStatus = typeof collaborationStatuses[number]['value'];

export type ProjectInput = {
  genreId?: number | null;
  instrumentId?: number | null;
  collaborationId?: number | null;
  title: string;
  genre: string;
  bpm: number;
  musicalKey: string;
  need: string;
  description: string;
  status: string;
  collaborationStatus?: CollaborationSearchStatus;
  hookStart?: number | null;
  hookEnd?: number | null;
  audio?: ProjectAudio;
};

export type Project = Omit<ProjectInput, 'audio'> & {
  id: number;
  publicationStatus?: 'draft' | 'published';
  collaborationStatus?: CollaborationSearchStatus;
  moderationHidden?:boolean;
  moderationReason?:string;
  publishedAt?: string | null;
  ownerId: string;
  updatedAt: string;
  audioName: string | null;
  audioDuration: number | null;
  audioPath?:string|null;
};

type ProjectRow = {
  moderation_hidden?:boolean;
  moderation_reason?:string;
  publication_status: 'draft' | 'published';
  collaboration_status?: CollaborationSearchStatus;
  published_at: string | null;
  genre_id: number | null;
  instrument_id: number | null;
  collaboration_id: number | null;
  id: number;
  owner_id: string;
  title: string;
  genre: string;
  bpm: number;
  musical_key: string;
  need: string;
  description: string;
  status: string;
  updated_at: string;
  audio_bytes: string | Uint8Array | null;
  audio_storage_path?:string|null;
  audio_name: string | null;
  audio_duration: number | null;
  hook_start: number | null;
  hook_end: number | null;
};

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

function parseOptionalNumber(
  fields: URLSearchParams,
  name: string,
): number | null {
  const value = fields.get(name)?.trim();

  if (!value) {
    return null;
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    throw new ValidationError(`El campo ${name} debe ser numérico.`);
  }

  return number;
}

export function validateProject(
  fields: URLSearchParams,
  allowedGenres: string[] = genres,
): ProjectInput {
  const title = (fields.get('title') ?? '').trim();
  const genre = (fields.get('genre') ?? '').trim();
  const bpmText = (fields.get('bpm') ?? '').trim();
  const musicalKey = (fields.get('musicalKey') ?? '').trim();
  const need = (fields.get('need') ?? '').trim();
  const description = (fields.get('description') ?? '').trim();
  const status = (fields.get('status') ?? '').trim();
  const collaborationStatus = (fields.get('collaborationStatus') ?? 'searching').trim() as CollaborationSearchStatus;

  if (title.length < 3 || title.length > 80) {
    throw new ValidationError(
      'El título debe tener entre 3 y 80 caracteres.',
    );
  }

  if (!allowedGenres.includes(genre)) {
    throw new ValidationError('Selecciona un género musical válido.');
  }

  const bpm = Number(bpmText);

  if (
    !bpmText ||
    !Number.isInteger(bpm) ||
    bpm < 40 ||
    bpm > 240
  ) {
    throw new ValidationError(
      'El BPM debe ser un entero entre 40 y 240.',
    );
  }

  if (!musicalKey || musicalKey.length > 20) {
    throw new ValidationError(
      'La tonalidad es obligatoria y no puede superar 20 caracteres.',
    );
  }

  if (need.length < 3 || need.length > 120) {
    throw new ValidationError(
      'La necesidad debe tener entre 3 y 120 caracteres.',
    );
  }

  if (description.length > 1000) {
    throw new ValidationError(
      'La descripción no puede superar 1000 caracteres.',
    );
  }

  if (!statuses.includes(status)) {
    throw new ValidationError('Selecciona un estado válido.');
  }
  if (!collaborationStatuses.some(item => item.value === collaborationStatus)) {
    throw new ValidationError('Selecciona un estado de búsqueda válido.');
  }

  const hookStart = parseOptionalNumber(fields, 'hookStart');
  const hookEnd = parseOptionalNumber(fields, 'hookEnd');

  if (
    (hookStart !== null && hookStart < 0) ||
    (hookEnd !== null && hookEnd < 0)
  ) {
    throw new ValidationError(
      'Los tiempos del hook no pueden ser negativos.',
    );
  }

  if (
    hookStart !== null &&
    hookEnd !== null &&
    hookEnd <= hookStart
  ) {
    throw new ValidationError(
      'El final del hook debe ser posterior al inicio.',
    );
  }

  return {
    title,
    genre,
    bpm,
    musicalKey,
    need,
    description,
    status,
    collaborationStatus,
    hookStart,
    hookEnd,
  };
}

function throwIfError(
  error: { message: string; code?: string } | null,
  action: string,
): void {
  if (error?.code === '23514' && /publicar|publicado|hook|demo/i.test(error.message)) throw new ValidationError(error.message);
  if (error && ['23514', '23503'].includes(error.code ?? '')) throw new ValidationError('Las opciones del catálogo cambiaron. Revisa tus selecciones antes de guardar.');
  if (error) {
    throw new Error(`${action}: ${error.message}`);
  }
}

function mapProject(row: ProjectRow): Project {
  return {
    id: Number(row.id),
    moderationHidden:row.moderation_hidden??false,
    moderationReason:row.moderation_reason??'',
    publicationStatus: row.publication_status ?? 'draft',
    collaborationStatus: row.collaboration_status ?? 'searching',
    publishedAt: row.published_at,
    genreId: row.genre_id,
    instrumentId: row.instrument_id,
    collaborationId: row.collaboration_id,
    ownerId: row.owner_id,
    title: row.title,
    genre: row.genre,
    bpm: row.bpm,
    musicalKey: row.musical_key,
    need: row.need,
    description: row.description,
    status: row.status,
    updatedAt: row.updated_at,
    audioName: row.audio_name,
    audioDuration: row.audio_duration,
    audioPath:row.audio_storage_path??null,
    hookStart: row.hook_start,
    hookEnd: row.hook_end,
  };
}

function canManageAllProjects(user: AuthUser): boolean {
  return user.role === 'admin' || user.role === 'superadmin';
}

function encodeBytea(bytes: Uint8Array): string {
  return `\\x${Buffer.from(bytes).toString('hex')}`;
}

function decodeBytea(
  value: string | Uint8Array | null,
): Uint8Array | undefined {
  if (value === null) {
    return undefined;
  }

  if (value instanceof Uint8Array) {
    return new Uint8Array(value);
  }

  if (value.startsWith('\\x')) {
    const hex = value.slice(2);

    if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) {
      throw new Error(
        'Supabase devolvió datos de audio bytea inválidos.',
      );
    }

    return new Uint8Array(Buffer.from(hex, 'hex'));
  }

  throw new Error(
    'El formato de audio recibido desde Supabase no es válido.',
  );
}

export class ProjectModel {
  private audioStorage=new AudioStorage();
  createAudioUploadTicket(user:AuthUser,fileName:string,mimeType:string){
    return this.audioStorage.createUploadTicket(user.id,'projects',fileName,mimeType);
  }
  // Los administradores gestionan todos los proyectos; las cuentas normales solo los propios.
  async list(user: AuthUser, ownerId?: string): Promise<Project[]> {
    let query = supabaseAdmin
      .from('projects')
      .select(
        'moderation_hidden, moderation_reason, publication_status, collaboration_status, published_at, genre_id, instrument_id, collaboration_id, id, owner_id, title, genre, bpm, musical_key, need, description, status, updated_at, audio_name, audio_duration, audio_storage_path, hook_start, hook_end',
      )
      .order('updated_at', { ascending: false });

    if (!canManageAllProjects(user)) {
      query = query.eq('owner_id', user.id);
    } else if (ownerId) {
      query = query.eq('owner_id', ownerId);
    }

    const { data, error } = await query;

    throwIfError(error, 'No se pudieron consultar los proyectos');

    return ((data ?? []) as ProjectRow[]).map(mapProject);
  }

  // Busca un proyecto respetando los permisos del usuario.
  async find(
    id: number,
    user: AuthUser,
  ): Promise<Project | undefined> {
    if (!Number.isSafeInteger(id) || id <= 0) {
      return undefined;
    }

    let query = supabaseAdmin
      .from('projects')
      .select(
        'moderation_hidden, moderation_reason, publication_status, collaboration_status, published_at, genre_id, instrument_id, collaboration_id, id, owner_id, title, genre, bpm, musical_key, need, description, status, updated_at, audio_name, audio_duration, audio_storage_path, hook_start, hook_end',
      )
      .eq('id', id);

    if (!canManageAllProjects(user)) {
      query = query.eq('owner_id', user.id);
    }

    const { data, error } = await query.maybeSingle();

    throwIfError(error, 'No se pudo consultar el proyecto');

    return data ? mapProject(data as ProjectRow) : undefined;
  }

  // Obtiene el audio si el usuario tiene permiso para acceder al proyecto.
  async audio(
    id: number,
    user: AuthUser,
  ): Promise<Uint8Array | undefined> {
    if (!Number.isSafeInteger(id) || id <= 0) {
      return undefined;
    }

    let query = supabaseAdmin
      .from('projects')
      .select('audio_bytes,audio_storage_path')
      .eq('id', id);

    if (!canManageAllProjects(user)) {
      query = query.eq('owner_id', user.id);
    }

    const { data, error } = await query.maybeSingle();

    throwIfError(error, 'No se pudo consultar el audio');

    if (!data) {
      return undefined;
    }

    if(data.audio_storage_path)return this.audioStorage.download(data.audio_storage_path);
    return decodeBytea(data.audio_bytes as string | Uint8Array | null);
  }

  async validatedAudioUpload(path:string,name:string,user:AuthUser):Promise<ProjectAudio>{
    if(!path.startsWith('projects/'+user.id+'/')||path.length>300)throw new ValidationError('El audio no pertenece a tu cuenta.');
    const bytes=await this.audioStorage.download(path);
    const copy=new ArrayBuffer(bytes.byteLength);new Uint8Array(copy).set(bytes);
    const file=new File([copy],name||'demo.mp3',{type:'audio/mpeg'});
    try{return await (await import('./audio.ts')).validateAudio(file,path);}
    catch(error){await this.audioStorage.remove([path]);throw error;}
  }

  // Crea un proyecto asignándolo al usuario autenticado.
  async create(
    project: ProjectInput,
    user: AuthUser,
    publishImmediately = false,
  ): Promise<number> {
    const audio = project.audio;

    const row = {
      owner_id: user.id,
      publication_status: publishImmediately ? 'published' : 'draft',
      genre_id: project.genreId ?? null,
      instrument_id: project.instrumentId ?? null,
      collaboration_id: project.collaborationId ?? null,
      title: project.title,
      genre: project.genre,
      bpm: project.bpm,
      musical_key: project.musicalKey,
      need: project.need,
      description: project.description,
      status: project.status,
      collaboration_status: project.collaborationStatus,
      hook_start: project.hookStart ?? null,
      hook_end: project.hookEnd ?? null,
      audio_bytes: null,
      audio_storage_path:audio?.storagePath??null,
      audio_name: audio?.name ?? null,
      audio_duration: audio?.duration ?? null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabaseAdmin
      .from('projects')
      .insert(row)
      .select('id')
      .single();

    if(error){
      if(audio?.storagePath)await this.audioStorage.remove([audio.storagePath]);
      throwIfError(error, 'No se pudo crear el proyecto');
    }

    // Supabase puede devolver data como null; lo comprobamos explícitamente.
    if (!data) {
      if(audio?.storagePath)await this.audioStorage.remove([audio.storagePath]);
      throw new Error(
        'Supabase no devolvió el ID del proyecto creado.',
      );
    }

    return Number(data.id);
  }

  // Actualiza un proyecto sin reemplazar el audio si no se adjunta otro.
  async update(
    id: number,
    project: ProjectInput,
    user: AuthUser,
  ): Promise<boolean> {
    if (!Number.isSafeInteger(id) || id <= 0) {
      return false;
    }

    const changes: Record<string, unknown> = {
      genre_id: project.genreId ?? null,
      instrument_id: project.instrumentId ?? null,
      collaboration_id: project.collaborationId ?? null,
      title: project.title,
      genre: project.genre,
      bpm: project.bpm,
      musical_key: project.musicalKey,
      need: project.need,
      description: project.description,
      status: project.status,
      collaboration_status: project.collaborationStatus,
      hook_start: project.hookStart ?? null,
      hook_end: project.hookEnd ?? null,
      updated_at: new Date().toISOString(),
    };

    let previousAudioPath:string|null=null;
    if(project.audio?.storagePath){
      let previousQuery=supabaseAdmin.from('projects').select('audio_storage_path').eq('id',id);
      if(!canManageAllProjects(user))previousQuery=previousQuery.eq('owner_id',user.id);
      const previous=await previousQuery.maybeSingle();
      throwIfError(previous.error,'No se pudo consultar el audio actual');
      previousAudioPath=previous.data?.audio_storage_path??null;
      changes.audio_bytes = null;
      changes.audio_storage_path=project.audio!.storagePath;changes.audio_name=project.audio!.name;changes.audio_duration=project.audio!.duration;
    }

    let query = supabaseAdmin
      .from('projects')
      .update(changes)
      .eq('id', id);

    if (!canManageAllProjects(user)) {
      query = query.eq('owner_id', user.id);
    }

    const { data, error } = await query.select('id');

    throwIfError(error, 'No se pudo actualizar el proyecto');

    const updated=(data?.length ?? 0)>0;
    if(updated&&previousAudioPath&&previousAudioPath!==project.audio?.storagePath)await this.audioStorage.remove([previousAudioPath]);
    return updated;
  }

  // Cambia la visibilidad sin transferir la autoría.
  async setPublication(id: number, published: boolean, user: AuthUser): Promise<boolean> {
    const project = await this.find(id, user);
    if (!project) return false;
    if (published) requirePublishable(project);
    let query = supabaseAdmin.from('projects').update({ publication_status: published ? 'published' : 'draft', updated_at: new Date().toISOString() }).eq('id', id);
    if (!canManageAllProjects(user)) query = query.eq('owner_id', user.id);
    const { data, error } = await query.select('id');
    throwIfError(error, 'No se pudo cambiar la publicación');
    return (data?.length ?? 0) > 0;
  }

  // Elimina un proyecto solo si el usuario tiene permiso.
  async delete(
    id: number,
    user: AuthUser,
  ): Promise<boolean> {
    if (!Number.isSafeInteger(id) || id <= 0) {
      return false;
    }

    let query = supabaseAdmin
      .from('projects')
      .delete()
      .eq('id', id);

    if (!canManageAllProjects(user)) {
      query = query.eq('owner_id', user.id);
    }

    const previous=await supabaseAdmin.from('projects').select('audio_storage_path').eq('id',id).maybeSingle();
    throwIfError(previous.error,'No se pudo consultar el proyecto');
    const { data, error } = await query.select('id');

    throwIfError(error, 'No se pudo eliminar el proyecto');

    const deleted=(data?.length ?? 0)>0;
    if(deleted&&previous.data?.audio_storage_path)await this.audioStorage.remove([previous.data.audio_storage_path]);
    return deleted;
  }
}
