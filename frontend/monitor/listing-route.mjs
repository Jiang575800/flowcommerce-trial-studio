// The bundled native editor and the standalone catalog share the same draft store.
export function connectListingRoute(html) {
  const visibility = "panel.hidden=!p||!['work','catalog'].includes(route)||!showListing;";
  const api = 'const api={briefFor,applyGenerationTemplates,validate:M.validateListing,';
  for (const marker of [visibility,api]) {
    if (!html.includes(marker) || html.indexOf(marker)!==html.lastIndexOf(marker)) {
      throw Error('Cannot locate the native listing host in the integrated HTML.');
    }
  }
  return html
    .replace(visibility,"panel.hidden=!p||!((['work','catalog'].includes(route)&&showListing)||(['fc-listing','fc-promotion'].includes(route)&&document.body.classList.contains('fc-merchant-listing')));")
    .replace(api,'const api={supportsProductRoute:true,briefFor,applyGenerationTemplates,validate:M.validateListing,');
}
