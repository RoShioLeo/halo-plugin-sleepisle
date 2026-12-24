// Static Lucide 1.96.0 geometry, see licenses/lucide-LICENSE.txt.
const svg=(name,paths,cls='ui-icon')=>
  '<svg class="'+cls+'" data-lucide="'+name+'" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths+'</svg>';

export const externalLinkIcon=svg('external-link','<path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />');
export const chevronRightIcon=svg('chevron-right','<path d="m9 18 6-6-6-6" />');
// Solid rim stays visible on the island illustration.
export const settingsIcon='<svg class="ui-icon" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="M8.82 4.33 9.99 3.95 10.09 1.17 13.91 1.17 14.01 3.95 15.18 4.33 16.27 4.89 18.31 2.99 21.01 5.69 19.11 7.73 19.67 8.82 20.05 9.99 22.83 10.09 22.83 13.91 20.05 14.01 19.67 15.18 19.11 16.27 21.01 18.31 18.31 21.01 16.27 19.11 15.18 19.67 14.01 20.05 13.91 22.83 10.09 22.83 9.99 20.05 8.82 19.67 7.73 19.11 5.69 21.01 2.99 18.31 4.89 16.27 4.33 15.18 3.95 14.01 1.17 13.91 1.17 10.09 3.95 9.99 4.33 8.82 4.89 7.73 2.99 5.69 5.69 2.99 7.73 4.89Z M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8Z"/></svg>';
export const refreshIcon=svg('refresh-cw','<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" />');
export const folderIcon=svg('folder','<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />');
export const cloudDownloadIcon=svg('cloud-download','<path d="M12 21v-8" /><path d="M5 16.748A7 7 0 1 1 15.71 9h1.79a4.5 4.5 0 0 1 1.5 8.742" /><path d="m9 18 3 3 3-3" />');
export const monitorIcon=svg('monitor','<rect width="20" height="14" x="2" y="3" rx="2" /><line x1="8" x2="16" y1="21" y2="21" /><line x1="12" x2="12" y1="17" y2="21" />');
export const cloudCheckIcon=svg('cloud-check','<path d="m17 15-5.5 5.5L9 18" /><path d="M5.516 16.07A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 3.501 7.327" />');
export const infoIcon=svg('info','<circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" />');
export const alertIcon=svg('circle-alert','<circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="8" y2="12" /><line x1="12" x2="12.01" y1="16" y2="16" />');
export const successIcon=svg('circle-check','<circle cx="12" cy="12" r="10" /><path d="m16 9-5.5 5.5L8 12" />');
export const closeIcon=svg('x','<path d="M18 6 6 18" /><path d="m6 6 12 12" />');
export const editIcon=svg('pencil','<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /><path d="m15 5 4 4" />');
export const sparklesIcon=svg('sparkles','<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" />');
export const lockIcon=svg('lock','<rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />','field-lock');
export const checkIcon=svg('check','<path d="M20 6 9 17l-5-5" />');
export const searchIcon=svg('search','<path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" />');
export const calendarIcon=svg('calendar-days','<path d="M8 2v3" /><path d="M16 2v3" /><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18" /><path d="M8 13h.01" /><path d="M12 13h.01" /><path d="M16 13h.01" /><path d="M8 17h.01" /><path d="M12 17h.01" /><path d="M16 17h.01" />');
export const sortIcon=svg('arrow-up-down','<path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" />');
export const plusIcon=svg('plus','<path d="M5 12h14" /><path d="M12 5v14" />');
export const minusIcon=svg('minus','<path d="M5 12h14" />');

export const loadingDots='<span class="loading-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
