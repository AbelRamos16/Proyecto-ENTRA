import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AuthUser } from '../models/user.ts';
import {CatalogModel} from '../models/catalog.ts';
import {parseDiscoverFilters} from '../models/feed.ts';
import { FeedModel } from '../models/feed.ts';
import { ValidationError } from '../models/project.ts';
import { feedView, feedCard } from '../views/feed.ts';
import { layout } from '../views/layout.ts';
import { html } from './project-controller.ts';
import { sendAudio } from './audio-response.ts';
import { getAlbumArtwork } from '../services/album-artwork.ts';
export async function feedController(req: IncomingMessage, res: ServerResponse, url: URL, model: FeedModel, user: AuthUser, token: string, catalogs?:CatalogModel) {
  if (req.method !== 'GET') { res.setHeader('Allow','GET'); html(res,'Método no permitido',405); return; }
  try {
    if (url.pathname === '/feed/artwork') {
      const genre = url.searchParams.get('genre') ?? '';
      const project = url.searchParams.get('project') ?? '';
      const artwork = await getAlbumArtwork(genre, project);
      if (!artwork) { res.writeHead(204, { 'Cache-Control': 'private, max-age=300' }); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=21600' });
      res.end(JSON.stringify(artwork));
      return;
    }
    if (url.pathname === '/feed' || url.pathname === '/feed/page') {
      const page=await model.list(url.searchParams.get('cursor'),parseDiscoverFilters(url.searchParams));
      if (url.pathname === '/feed/page') {
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify({html:page.items.map(item=>feedCard(item,user.id,user.role,token)).join(''),nextCursor:page.nextCursor}));
      } else html(res,feedView(page,token,user.id,user.role,{params:url.searchParams,items:catalogs?await catalogs.list():[]}));
      return;
    }
    const match=url.pathname.match(/^\/feed\/([1-9]\d*)\/audio$/);
    if (match) {
      const delivery=await model.audioDelivery(Number(match[1]));
      if(!delivery){html(res,'La publicación ya no está disponible.',404);return;}
      if('signedUrl'in delivery){res.writeHead(302,{'Location':delivery.signedUrl,'Cache-Control':'private, no-store'});res.end();return;}
      if(!delivery.bytes.length){html(res,'La publicación ya no está disponible.',404);return;}
      sendAudio(req,res,delivery.bytes);return;
    }
    html(res,'Publicación no encontrada',404);
  } catch(error) {
    if (!(error instanceof ValidationError)) throw error;
    html(res,layout('<h1>No se pudo abrir esta página del feed.</h1><a class="button" href="/feed">Volver al feed</a>',token,'feed',user.role),422);
  }
}
