/** The side bar. A new area needs an entry here and a route below `/admin` in the router. */
export const AREAS = [
  { path: '/admin', label: 'Overview' },
  { path: '/admin/players', label: 'Players' },
] as const;

/** The area an address belongs to: the longest one it starts with. */
export const areaOf = (path: string) =>
  AREAS.filter((area) => path === area.path || path.startsWith(`${area.path}/`)).at(-1)?.path;
