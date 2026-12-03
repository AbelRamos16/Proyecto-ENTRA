import { layout, escapeHtml as e } from './layout.ts';
export type AdminSection = 'catalogs' | 'artists' | 'projects' | 'reports' | 'users';
export function adminLayout(content: string, token: string, section: AdminSection, role = 'admin') {
  const tabs: [AdminSection, string, string][] = [
    ['catalogs', '/admin', 'Catálogos'],
    ['artists', '/admin/artists', 'Artistas'],
    ['projects', '/admin/projects', 'Proyectos'],
    ['reports','/admin/reports','Reportes'],
    ...(role === 'superadmin' ? [['users', '/admin/users', 'Usuarios'] as [AdminSection, string, string]] : []),
  ];
  return layout(`<nav class="admin-nav" aria-label="Administración">${tabs.map(([key, href, label]) => `<a class="admin-nav__link ${key === section ? 'admin-nav__link--active' : ''}" href="${href}" ${key === section ? 'aria-current="page"' : ''}>${e(label)}</a>`).join('')}</nav>${content}`, token, 'admin', role);
}
