import {composeMonitor} from './compose.mjs';
import {connectListingRoute} from './listing-route.mjs';

// These controls exist before the optional home player script finishes loading.
export function connectHomeEntry(html) {
  return html
    .replace('<button class="primary" data-route="catalog">進入工作台</button>', '<button class="primary" data-route="research">進入工作台</button>')
    .replace('<button data-route="work">進入工作台探索</button>', '<button data-route="research">進入工作台探索</button>');
}

// Only the connected Node entry uses these native recommendation hooks.
// Direct file opening continues to use the unchanged offline selection screen.
const replacements = [
  // Retained products share the editable evidence form. Enter the original
  // ranking view without selecting a removed legacy trial product.
  [
    'if(!prod()._shared)return originalSelection();',
    'if(window.NativeBackend?.showingRecommendations)return originalSelection();if(!prod()._shared)return originalSelection();'
  ],
  [
    "if(action==='back'){const anchor=saved().categoryAnchor;",
    "if(action==='back'&&window.NativeBackend){window.NativeBackend.openRecommendations();return}if(action==='back'){const anchor=saved().categoryAnchor;"
  ],
  [
    '<script src="studio/bridge.js"></script>',
    '<script src="studio/video-iteration-model.js"></script>' +
    // Explicit rollback restores the entire archived player as well as its service.
    (process.env.FC_VIDEO_LAB_ENABLED === '0' ? '' :
      ['review-model','review-titles','review-frames','review'].map(name => '<script src="studio/video-lab/'+name+'.js"></script>').join('')) +
    '<script src="studio/video-iteration.js"></script><script src="studio/bridge.js"></script>'
  ],
  [
    "bridge.a={\n sync(items)",
    "bridge.a={\n selectionWeights:()=>[...scoringWeights()],\n sync(items)"
  ],
  [
    "function render(){const p=prod();document.title=`${pageNames[page]} · 出海试销台`;$(\"tabs\").innerHTML=[2,0,1,4,5].map(i=>`<button data-tab=\"${i}\" aria-current=\"${i===page?\"page\":\"false\"}\" class=\"${i===page?\"active\":\"\"}\">${pageNames[i]}</button>`).join(\"\");$(\"app\").innerHTML=[selection,supply,overview,kols,service,monitor][page]()}\n",
    "function render(){const p=prod();document.title=`${pageNames[page]} · 出海试销台`;$(\"tabs\").innerHTML=[2,0,1,4,5].map(i=>`<button data-tab=\"${i}\" aria-current=\"${i===page?\"page\":\"false\"}\" class=\"${i===page?\"active\":\"\"}\">${pageNames[i]}</button>`).join(\"\");$(\"app\").innerHTML=[selection,supply,overview,kols,service,monitor][page]();const footer=$(\"app\").nextElementSibling;if(footer?.tagName===\"FOOTER\")footer.hidden=page===0&&usesSelectionRecommendations()}\nfunction usesSelectionRecommendations(){return !!window.NativeBackend}\n"
  ],
  [
    "if(!current()&&['research','cost','service','creators'].includes(next))",
    "if(!current()&&['research','cost','service','creators'].includes(next)&&!(window.NativeBackend&&['research','cost'].includes(next)))"
  ],
  [
    "function selection(){\nconst all=rank()",
    "function selection(){\n if(usesSelectionRecommendations())return headline(\"哪款商品值得试卖？\",\"选择市场和平台，初筛后按权重查看候选商品。\")+selectionFilters()+`\n <section class=\"panel ops\" data-native-keyword-research data-no-i18n></section>\n <section class=\"panel\" data-selection-recommendations data-no-i18n>\n  <h2>加权推荐</h2>\n  <div data-recommendation-content aria-busy=\"true\" aria-live=\"polite\"><p role=\"status\">正在加载推荐…</p></div>\n </section>`;\nconst all=rank()"
  ],
  [
    "    ${filterRow(\"category\", \"销售品类\", [\"\", ...productCategories].map(name => chip(\"category\", name, name || \"全部品类\", S.category === name)).join(\"\"))}",
    "    ${!usesSelectionRecommendations() ? filterRow(\"category\", \"销售品类\", [\"\", ...productCategories].map(name => chip(\"category\", name, name || \"全部品类\", S.category === name)).join(\"\")) : ''}"
  ],
  [
    "    ${filterRow(\"budget\", \"投入预算\", budgets.map(value => chip(\"budget\", value, value ? money(value) : \"不限\", amount === value)).join(\"\") + budgetEditor(amount, !budgets.includes(amount)))}",
    "    ${usesSelectionRecommendations() ? \"\" : filterRow(\"budget\", \"投入预算\", budgets.map(value => chip(\"budget\", value, value ? money(value) : \"不限\", amount === value)).join(\"\") + budgetEditor(amount, !budgets.includes(amount)))}"
  ],
  [
    "  if (changed && [\"market\", \"platform\", \"category\"].includes(key)) S.id = rank()[0]?.id ?? S.id;",
    "  if (!usesSelectionRecommendations() && changed && [\"market\", \"platform\", \"category\"].includes(key)) S.id = rank()[0]?.id ?? S.id;"
  ],
  [
    "  const native=root.querySelector('.selection-filters [aria-labelledby=label-category] .chip-track'),host=native||root.querySelector('#app');if(!host)return;",
    "  const connected=Boolean(root.querySelector('[data-selection-recommendations]'));\n  const destination=I.bridge.a.current();\n  if(connected&&(destination.market!=='US'||destination.platform!=='Amazon')){\n    root.querySelector('[data-category-search-form]')?.remove();\n    root.querySelector('[data-category-results]')?.remove();\n    return;\n  }\n  const native=root.querySelector(connected?'.selection-filters':'.selection-filters [aria-labelledby=label-category] .chip-track'),host=native||root.querySelector('#app');if(!host)return;"
  ],
  [
    "(grid||form).after(results)",
    "(grid||root.querySelector('[data-selection-recommendations]')||form).after(results)"
  ]
];
export async function composeStudio(html) {
  for (const [old, replacement] of replacements) {
    if (!html.includes(old) || html.indexOf(old)!==html.lastIndexOf(old)) throw Error('Cannot uniquely locate native selection view in the integrated HTML.');
    html=html.replace(old,()=>replacement);
  }
  if (process.env.FC_VIDEO_LAB_ENABLED === '1') {
    const video = ['model','board','film','controller'].map(name => '<script src="studio/video-lab/'+name+'.js"></script>').join('');
    html = html.replace('<script src="studio/video-iteration.js"></script>',video);
  }
  // The store-scoped dashboard only consumes UCI transactions on “View sales example”.
  return composeMonitor(connectListingRoute(connectHomeEntry(html)), {lazyRetail: true});
}
