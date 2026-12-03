export const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
export const icon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;

const icons: Record<string, string> = {
  feed: '<path d="M3 12h3l2-7 4 14 3-10 2 3h4"/>',
  notifications: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  projects: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 4v16M12 9h5M12 13h5"/>',
  library: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5v14A2.5 2.5 0 0 1 6.5 17H20"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
  proposals: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/><path d="M8 12h8M8 9h5"/>',
  collaborations: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v1"/>',
  admin: '<path d="M12 3 4 7v5c0 5 3.4 8 8 9 4.6-1 8-4 8-9V7z"/><path d="M9 12h6M12 9v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  logout: '<path d="M9 4H4v16h5M14 8l4 4-4 4M8 12h12"/>',
};

const svgIcon = (name: keyof typeof icons) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

export function layout(content: string, token: string, section = 'projects', role = '', bodyClass = ''): string {
  const titles:Record<string,string>={admin:'Administración',feed:'Descubrir',projects:'Proyectos',profile:'Perfil del artista',library:'Biblioteca',collaborations:'Colaboraciones',notifications:'Notificaciones',proposals:'Propuestas',studio:'Estudio de grabación'};
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${titles[section]??'ENTRA'} · ENTRA</title>
  <link rel="icon" type="image/svg+xml" href="/brand/entra-isotipo.svg?v=2">
  <link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/community.css"><link rel="stylesheet" href="/jamendo.css">
  ${section === 'feed' || section === 'library' ? '<link rel="stylesheet" href="/feed.css">' : ''}
  ${section === 'studio' ? '<link rel="stylesheet" href="/feed.css"><link rel="stylesheet" href="/studio.css">' : ''}
</head>
<body class="${escapeHtml(bodyClass)}">
  <div class="app-shell">
    <header class="masthead">
      <a class="masthead__brand" href="/feed" aria-label="ENTRA, descubrir">
        <img class="masthead__brand-mark" src="/brand/entra-isotipo.svg?v=2" alt="ENTRA" width="2000" height="2200">
        <img class="masthead__brand-wordmark" src="/brand/entra-logo-vertical.svg?v=2" alt="" width="2000" height="2200">
      </a>

      <nav class="masthead__nav" aria-label="Principal">
        <a class="masthead__link ${section === 'feed' ? 'masthead__link--active' : ''}" href="/feed" aria-label="Descubrir">${svgIcon('feed')}<span>Descubrir</span></a>
        <a class="masthead__link ${section === 'projects' ? 'masthead__link--active' : ''}" href="/projects" aria-label="Proyectos">${svgIcon('projects')}<span>Proyectos</span></a>
        <a class="masthead__link ${section === 'library' ? 'masthead__link--active' : ''}" href="/library" aria-label="Biblioteca">${svgIcon('library')}<span>Biblioteca</span></a>
        <a class="masthead__link ${section === 'collaborations' ? 'masthead__link--active' : ''}" href="/collaborations" aria-label="Colaboraciones">${svgIcon('collaborations')}<span>Colaboraciones</span></a>
        <a class="masthead__link ${section === 'proposals' ? 'masthead__link--active' : ''}" href="/proposals" aria-label="Propuestas">${svgIcon('proposals')}<span>Propuestas</span></a>
        <a class="masthead__link ${section === 'profile' ? 'masthead__link--active' : ''}" href="/profile" aria-label="Perfil">${svgIcon('profile')}<span>Perfil</span></a>
        ${role === 'superadmin' || role === 'admin' ? `<a class="masthead__link ${section === 'admin' ? 'masthead__link--active' : ''}" href="/admin" aria-label="Administración">${svgIcon('admin')}<span>Admin</span></a>` : ''}
      </nav>

      <div class="masthead__actions">
        <div class="masthead__inbox-wrap"><button class="masthead__inbox ${section === 'notifications' ? 'masthead__inbox--active' : ''}" type="button" aria-label="Notificaciones" aria-haspopup="dialog" aria-expanded="false" aria-controls="notification-peek" data-notification-toggle>${svgIcon('notifications')}<span data-notification-count hidden></span></button><section class="notification-peek" id="notification-peek" aria-label="Notificaciones recientes" role="dialog" hidden><header><strong>Notificaciones</strong><span data-notification-unread></span></header><div class="notification-peek__items" data-notification-items><p class="muted">Abre la bandeja para ver novedades.</p></div><a class="notification-peek__all" href="/notifications">Ver todas</a></section></div>
        <a class="masthead__create" href="/projects/new" aria-label="Nuevo proyecto">${svgIcon('plus')}<span>Crear</span></a>
        <details class="masthead__more"><summary aria-label="Más opciones">${svgIcon('more')}</summary><div class="masthead__more-menu"><form class="masthead__logout-form" method="post" action="/logout"><input type="hidden" name="csrf" value="${escapeHtml(token)}"><button class="masthead__logout" type="submit" aria-label="Cerrar sesión" title="Cerrar sesión">${svgIcon('logout')}</button></form></div></details>
      </div>
    </header>

    <main class="workspace">${content}</main>

    <footer class="app-footer">
      <span>Hecho para hacer música.</span>
      <span>ENTRA / Estudio de colaboración</span>
    </footer>
  </div>

  <nav class="mobile-dock" aria-label="Navegación principal">
    <a class="mobile-dock__link ${section === 'feed' ? 'mobile-dock__link--active' : ''}" data-dock-index="0" href="/feed" aria-label="Descubrir" title="Descubrir">${svgIcon('feed')}<span>Feed</span></a>
    <a class="mobile-dock__link ${section === 'projects' ? 'mobile-dock__link--active' : ''}" data-dock-index="1" href="/projects" aria-label="Proyectos" title="Proyectos">${svgIcon('projects')}<span>Proyectos</span></a>
    <a class="mobile-dock__create" href="/projects/new" aria-label="Crear proyecto" title="Crear proyecto">${svgIcon('plus')}</a>
    <a class="mobile-dock__link ${section === 'collaborations' ? 'mobile-dock__link--active' : ''}" data-dock-index="3" href="/collaborations" aria-label="Colaboraciones" title="Colaboraciones">${svgIcon('collaborations')}<span>Colabs.</span></a>
    <a class="mobile-dock__link ${section === 'proposals' ? 'mobile-dock__link--active' : ''}" data-dock-index="4" href="/proposals" aria-label="Propuestas" title="Propuestas">${svgIcon('proposals')}<span>Propuestas</span></a>
    <a class="mobile-dock__link ${section === 'profile' ? 'mobile-dock__link--active' : ''}" data-dock-index="5" href="/profile" aria-label="Perfil" title="Perfil">${svgIcon('profile')}<span>Perfil</span></a>
  </nav>

  <input type="hidden" name="pageToken" value="${escapeHtml(token)}">

  <script type="module" src="/onboarding.js"></script>
  <script type="module" src="/project-audio.js"></script>
<script src="/catalog-selects.js" defer></script>
<script type="module" src="/community.js"></script><script type="module" src="/navigation.js"></script></body>
</html>`;
}


