/**
 * The icon set of the site: one drawing per name, all on the same 16 px grid so they sit sharp at the size the
 * interface uses them. Every icon is an outline 1.5 px wide with round ends and corners, kept inside a 13 px
 * square in the middle of the grid; the few solid dots are marked `class="f"`. The colour is the text colour
 * around it. The rail in index.html names its icons as <!--ic:name-->, and the build (scripts/build.ts) puts
 * the drawings in, so this file is the only place a shape is written.
 */
const dot = (x: number, y: number, r = 0.9) => `<circle class="f" cx="${x}" cy="${y}" r="${r}"/>`;
const ring = '<circle cx="8" cy="8" r="5.75"/>';

export const ICONS = {
  // the pages of the rail
  today: `${ring}<circle cx="8" cy="8" r="1.75"/>`,
  explore: `${ring}<path d="M10.5 5.5 9.25 9.25 5.5 10.5l1.25-3.75z"/>`,
  week: '<rect x="2.25" y="3.25" width="11.5" height="10.5" rx="2"/><path d="M2.25 7h11.5M5.5 1.75v2.75M10.5 1.75v2.75"/>',
  ports: '<path d="M2.25 5.25h9.5M9 2.5l2.75 2.75L9 8M13.75 10.75h-9.5M7 8l-2.75 2.75L7 13.5"/>',
  idea: '<path d="M6 11.25c0-1-.4-1.6-1-2.2a4.25 4.25 0 1 1 6 0c-.6.6-1 1.2-1 2.2zM6.75 13.75h2.5"/>',
  trends: '<path d="M1.75 11.25l4-4L8.5 10l5.25-5.25M9.75 4.75h4v4"/>',
  activity: '<path d="M1.75 8h2.5l2-5 3.5 10 2-5h2.5"/>',
  extensions: '<path d="M5 4.75a2 2 0 1 1 4 0h1.25a1 1 0 0 1 1 1V7a2 2 0 1 1 0 4v1.25a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-6.5a1 1 0 0 1 1-1z"/>',
  publishers: '<circle cx="6" cy="5.25" r="2.5"/><path d="M1.75 13.25a4.25 4.25 0 0 1 8.5 0M10.5 2.9a2.5 2.5 0 0 1 0 4.7M12 9.4a4.25 4.25 0 0 1 2.25 3.85"/>',
  record: '<path d="M2 4l1.25 1.25L5.5 3M2 8.25 3.25 9.5 5.5 7.25M2 12.5l1.25 1.25L5.5 11.5M8 4.25h6M8 8.5h6M8 12.75h6"/>',
  wins: '<path d="M4.75 2.25h6.5v4a3.25 3.25 0 0 1-6.5 0zM4.75 3.75h-2.5v.5a2.5 2.5 0 0 0 2.5 2.5M11.25 3.75h2.5v.5a2.5 2.5 0 0 1-2.5 2.5M8 9.5v4.25M5.5 13.75h5"/>',
  checklist: '<rect x="2.75" y="2.75" width="10.5" height="11" rx="2"/><path d="M6 1.75h4v2H6zM5.5 9l1.75 1.75L10.75 7"/>',
  launch: '<path d="M13.75 2.25 9.5 13.75 7.25 8.75 2.25 6.5zM13.75 2.25l-6.5 6.5"/>',
  alerts: '<path d="M4 11.25V6.5a4 4 0 0 1 8 0v4.75l1.25 1.5H2.75zM6.75 14.5a1.5 1.5 0 0 0 2.5 0"/>',
  log: `${ring}<path d="M8 4.75V8l2.25 1.5"/>`,
  method: '<path d="M8 4.25C6.5 3 4.5 2.75 2.25 3v9.25c2.25-.25 4.25 0 5.75 1.25 1.5-1.25 3.5-1.5 5.75-1.25V3C11.5 2.75 9.5 3 8 4.25zM8 4.25v9.25"/>',
  // controls
  search: '<circle cx="7" cy="7" r="4.75"/><path d="M10.5 10.5l3.75 3.75"/>',
  sun: '<circle cx="8" cy="8" r="2.75"/><path d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9"/>',
  moon: '<path d="M13.6 9.6A5.75 5.75 0 0 1 6.4 2.4a5.75 5.75 0 1 0 7.2 7.2z"/>',
  down: '<path d="M4.5 6.25 8 9.75l3.5-3.5"/>',
  up: '<path d="M4.5 9.75 8 6.25l3.5 3.5"/>',
  left: '<path d="M9.75 4.5 6.25 8l3.5 3.5"/>',
  right: '<path d="M6.25 4.5 9.75 8l-3.5 3.5"/>',
  check: '<path d="M3.25 8.5l3 3 6.5-7"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  menu: '<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>',
  sidebar: '<rect x="2.25" y="2.75" width="11.5" height="10.5" rx="2"/><path d="M6.25 2.75v10.5"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  filter: '<path d="M2.25 4.5h11.5M4.5 8h7M6.75 11.5h2.5"/>',
  sort: '<path d="M4.75 13.25V2.75M2.25 5.25l2.5-2.5 2.5 2.5M11.25 2.75v10.5M8.75 10.75l2.5 2.5 2.5-2.5"/>',
  sliders: '<path d="M2.25 5h6M11.75 5h2M2.25 11h2M7.75 11h6"/><circle cx="10" cy="5" r="1.75"/><circle cx="6" cy="11" r="1.75"/>',
  toggle: '<rect x="1.75" y="4.25" width="12.5" height="7.5" rx="3.75"/><circle cx="10.5" cy="8" r="1.5"/>',
  refresh: '<path d="M13.25 8a5.25 5.25 0 0 1-9.3 3.35M2.75 8a5.25 5.25 0 0 1 9.3-3.35M12.5 1.75v3h-3M3.5 14.25v-3h3"/>',
  // actions
  copy: '<rect x="5.25" y="5.25" width="8.5" height="8.5" rx="1.75"/><path d="M10.75 5.25v-1.5a1.5 1.5 0 0 0-1.5-1.5h-5.5a1.5 1.5 0 0 0-1.5 1.5v5.5a1.5 1.5 0 0 0 1.5 1.5h1.5"/>',
  download: '<path d="M8 2.25v8M4.75 7.25 8 10.5l3.25-3.25M2.75 13.75h10.5"/>',
  external: '<path d="M9.5 2.75h3.75V6.5M13.25 2.75 7.5 8.5M6.5 3.75H4.25a1.5 1.5 0 0 0-1.5 1.5v6.5a1.5 1.5 0 0 0 1.5 1.5h6.5a1.5 1.5 0 0 0 1.5-1.5V9.5"/>',
  upload: '<path d="M8 10.5v-8M4.75 5.5 8 2.25l3.25 3.25M2.75 13.75h10.5"/>',
  link: '<path d="M6.75 9.25a2.75 2.75 0 0 0 3.9 0l2-2a2.75 2.75 0 0 0-3.9-3.9l-.75.75M9.25 6.75a2.75 2.75 0 0 0-3.9 0l-2 2a2.75 2.75 0 0 0 3.9 3.9l.75-.75"/>',
  "arrow-up": '<path d="M8 13.25V2.75M3.75 7 8 2.75 12.25 7"/>',
  "arrow-down": '<path d="M8 2.75v10.5M3.75 9 8 13.25 12.25 9"/>',
  "arrow-right": '<path d="M2.75 8h10.5M9 3.75 13.25 8 9 12.25"/>',
  // things the pages talk about
  // what extensions are for: the tiles of the landing page's picture
  shield: '<path d="M8 1.75l5 2v3.5c0 3.2-2.1 5.6-5 7-2.9-1.4-5-3.8-5-7v-3.5z"/>',
  capture: '<path d="M2.5 5.75V2.5h3.25M10.25 2.5h3.25v3.25M13.5 10.25v3.25h-3.25M5.75 13.5H2.5v-3.25"/>',
  tabs: '<path d="M1.75 5.5h12.5v7.75H1.75zM1.75 5.5V3h4.5L7.5 5.5"/>',
  key: '<circle cx="5.25" cy="10.5" r="2.75"/><path d="M7.25 8.5l6-6M10.75 5l2 2"/>',
  play: '<path d="M4.75 2.75l8.5 5.25-8.5 5.25z"/>',
  translate: '<path d="M2 4h6.5M5.25 2.5V4M7.25 4C6.6 6.75 5 8.6 2.25 9.75M3.75 6c.7 1.75 2.1 2.9 4 3.5M8.5 13.75l2.75-7 2.75 7M9.5 11.5H13"/>',
  pen: '<path d="M2.5 13.5l.75-3.5 7.5-7.5 2.75 2.75-7.5 7.5z"/>',
  clock: `${ring}<path d="M8 4.75V8l2 2"/>`,
  volume: '<path d="M2.5 6.5v3h2.75l3.5 2.75v-8.5L5.25 6.5zM11.25 6a2.75 2.75 0 0 1 0 4"/>',
  user: '<circle cx="8" cy="5.25" r="2.75"/><path d="M2.75 13.75a5.25 5.25 0 0 1 10.5 0"/>',
  star: '<path d="M8 1.95 9.62 6.13 14.09 6.37 10.62 9.2 11.76 13.53 8 11.1 4.24 13.53 5.38 9.2 1.91 6.37 6.38 6.13z"/>',
  tag: `<path d="M2.25 3.75v3.9a1.5 1.5 0 0 0 .44 1.06l5.1 5.1a1.5 1.5 0 0 0 2.12 0l3.9-3.9a1.5 1.5 0 0 0 0-2.12l-5.1-5.1a1.5 1.5 0 0 0-1.06-.44h-3.9a1.5 1.5 0 0 0-1.5 1.5z"/>${dot(5.5, 5.5)}`,
  flame: '<path d="M8 14.25c2.75 0 4.5-1.9 4.5-4.4 0-2.1-1.2-3.4-2.25-4.6-.3 1.1-.8 1.75-1.5 2.25C8.9 5.4 8.2 3.3 6.25 1.75c.1 2.2-.9 3.4-1.75 4.6-.6.85-1 1.95-1 3.5 0 2.5 1.75 4.4 4.5 4.4z"/>',
  store: '<path d="M2.75 6.5v6a1.25 1.25 0 0 0 1.25 1.25h8a1.25 1.25 0 0 0 1.25-1.25v-6M1.75 6.25l1.5-4h9.5l1.5 4zM6.5 13.75v-3.5h3v3.5"/>',
  office: '<path d="M3.25 13.75v-10.5a1 1 0 0 1 1-1h4.5a1 1 0 0 1 1 1v10.5M9.75 6.75h2a1 1 0 0 1 1 1v6M1.75 13.75h12.5M5.5 5.25h2M5.5 8h2M5.5 10.75h2"/>',
  school: '<path d="M8 3 1.75 6.25 8 9.5l6.25-3.25zM4.25 7.75v3.5c1 1 2.25 1.5 3.75 1.5s2.75-.5 3.75-1.5v-3.5M14.25 6.25v4"/>',
  package: '<path d="M8 1.75l5.5 3v6.5l-5.5 3-5.5-3v-6.5zM2.5 4.75l5.5 3 5.5-3M8 7.75v6.5"/>',
  eye: '<path d="M1.5 8s2.25-4.5 6.5-4.5 6.5 4.5 6.5 4.5-2.25 4.5-6.5 4.5S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  globe: `${ring}<path d="M2.25 8h11.5M8 2.25c1.75 1.6 2.5 3.5 2.5 5.75s-.75 4.15-2.5 5.75c-1.75-1.6-2.5-3.5-2.5-5.75s.75-4.15 2.5-5.75z"/>`,
  feed: `<path d="M2.5 7.25a6.25 6.25 0 0 1 6.25 6.25M2.5 2.75A10.75 10.75 0 0 1 13.25 13.5"/>${dot(3.4, 12.6, 1)}`,
  agent: '<rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2"/><path d="M4.75 6.25 6.75 8l-2 1.75M8.5 10h2.75"/>',
  code: '<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/>',
  mail: '<rect x="1.75" y="3.25" width="12.5" height="9.5" rx="2"/><path d="M2.25 5 8 9l5.75-4"/>',
  bold: '<path d="M4.75 2.75h3.75a2.5 2.5 0 0 1 0 5H4.75zM4.75 7.75h4.5a2.75 2.75 0 0 1 0 5.5h-4.5z"/>',
  heading: '<path d="M4 3v10M12 3v10M4 8h8"/>',
  list: `<path d="M6.25 4h7.5M6.25 8h7.5M6.25 12h7.5"/>${dot(3, 4)}${dot(3, 8)}${dot(3, 12)}`,
  info: `${ring}<path d="M8 7.5v3.5"/>${dot(8, 5)}`,
  help: `${ring}<path d="M6.25 6.4a1.8 1.8 0 1 1 2.75 1.5c-.6.4-1 .8-1 1.6"/>${dot(8, 11.5, 0.85)}`,
} as const;

export type IconName = keyof typeof ICONS;

/** One icon as markup. Decoration by default; pass `label` when the icon stands alone and has to say what it is. */
export const ic = (name: IconName, label = "") =>
  `<svg class="ic ic-${name}" viewBox="0 0 16 16" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${ICONS[name]}</svg>`;

/** A page with every <!--ic:name--> replaced by its drawing. A name that is not in the set is an error, not a gap. */
export const withIcons = (html: string) => html.replace(/<!--ic:([a-z-]+)-->/g, (_, n: string) => {
  if (!(n in ICONS)) throw new Error(`no icon named "${n}"`);
  return ic(n as IconName);
});
