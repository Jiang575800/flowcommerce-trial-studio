;(() => {
'use strict'
const paths={
 research:'<path d="m3 6 8-4 8 4-8 4zM3 6v10l8 4m0-10v10m7-13v3"/><circle cx="17" cy="16" r="4"/><path d="m20 19 2.5 2.5"/>',
 cost:'<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M8 7h8M8 12h.3M12 12h.3M16 12h.3M8 17h.3M12 17h.3M16 17h.3"/>',
 monitor:'<path d="M3 3v17h18M7 14l5-5 3 3 6-7M16 5h5v5"/>',
 layout:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
 history:'<path d="M3 11a9 9 0 1 1 2 7M3 5v6h5M12 7v5l3 2"/>',
 restart:'<path d="M20 10a8 8 0 1 0-1.5 7M20 4v6h-6"/>',
 undo:'<path d="M4 10h10a6 6 0 0 1 6 6v3M9 5l-5 5 5 5"/>',
 spark:'<path d="M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6M16 5h6"/>',
 book:'<path d="M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>',
 send:'<path d="M12 20V4M5 11l7-7 7 7"/>', bolt:'<path d="m13 2-9 12h7l-1 8 10-13h-8z"/>',
 close:'<path d="M6 6l12 12M18 6 6 18"/>',return:'<path d="M20 12H4m7-7-7 7 7 7"/>',
 check:'<path d="m4 13 5 5L20 6"/>', right:'<path d="m9 5 7 7-7 7"/>',next:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
 down:'<path d="m6 9 6 6 6-6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.2"/>',
 edit:'<path d="m5 15-1 5 5-1L21 7l-4-4zM14 6l4 4"/>',
 pulse:'<path d="M2 12h5l3-8 4 16 3-8h5"/>', stop:'<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
 location:'<circle cx="12" cy="12" r="7"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="1"/>',
 box:'<path d="m3 7 9-5 9 5-9 5zM3 7v10l9 5 9-5V7m-9 5v10M8 4l9 5"/>',
};
const icon=(key,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+paths[key]+'</svg>';

Object.assign(globalThis.FlowGuide ??= {}, {icon})
})()
