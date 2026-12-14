import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const code=await readFile(new URL('../studio/promotion-gallery.js',import.meta.url),'utf8');
// A fixed 350px viewport makes slow drags, flick timing and cancelled touch sequences deterministic.
function fixture(){
  const scroller={scrollLeft:0,scrollTop:670,style:{overflowY:'auto'},scrollTo({left,top}){this.scrollLeft=left;this.scrollTop=top}};
  const document={querySelector:()=>scroller}, context={window:{},document};
  vm.runInNewContext(code,context);
  class Node extends EventTarget {
    constructor(tag,cls='',text=''){super();this.tag=tag;this.className=cls;this.textContent=text;this.children=[];this.attrs=new Map();this.style={};this.isConnected=true}
    get classList(){const self=this, parts=()=>self.className.split(/\s+/).filter(Boolean);
      return {add(k){if(!parts().includes(k))self.className=parts().concat(k).join(' ')},remove(k){self.className=parts().filter(x=>x!==k).join(' ')},toggle(k){const yes=!parts().includes(k);if(yes)this.add(k);else this.remove(k);return yes}}}
    setAttribute(k,v){this.attrs.set(k,v)} removeAttribute(k){this.attrs.delete(k)}
    append(...kids){for(const child of kids){child.parent=this;this.children.push(child)}}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(v=>v!==this);this.isConnected=false}
    all(cls){return [this,...this.children.flatMap(c=>c.all())].filter(e=>!cls||e.className.split(' ').includes(cls))}
    one(cls){const match=this.all(cls);assert.equal(match.length,1,cls);return match[0]}
    focus(opts){document.active=this;this.preventScroll=opts?.preventScroll}
    setPointerCapture(id){this.captured=id} hasPointerCapture(id){return this.captured===id} releasePointerCapture(){this.captured=null}
    showModal(){this.open=true} close(){this.open=false;this.emit('close')}
    getBoundingClientRect(){const m=/^translate3d\((-?[.\d]+)(%|px)/.exec(this.style.transform||'');return {width:350,left:m?Number(m[1])*(m[2]==='%'?3.5:1):0}}
    emit(type,props={}){const e=new Event(type,{cancelable:true});for(const [k,v] of Object.entries(props))Object.defineProperty(e,k,{value:v});
      this.dispatchEvent(e);this['on'+type]?.(e);return e}
  }
  const el=(tag,cls,text)=>new Node(tag,cls,text), mount=context.window.FCPromotionGallery({
    el,button:txt=>el('button','',txt),t:(_zh,en)=>en,readError:()=>el('p')
  });
  document.createElementNS=(_ns,tag)=>el(tag,'');
  document.createTextNode=txt=>el('#text','',txt);
  const items=[1,2,3].map(i=>({src:i+'.jpg',width:1000,height:1130,copy:[['Title '+i,'Preview']]}));
  const post={shortTitle:'Wall Shelves, Set of 4',fullTitle:'Four Wood Wall Shelves with Brackets',tags:['#FloatingShelves','#DeskSetup','#WallDecor']};
  const panel=el('section'), data={cards:items,caption:'A caption',aplus:items,post,publisher:'Vorspack'};
  return {mount,panel,data,scroller,document};
}
function deck(){
  const f=fixture(),state={slide:0};f.mount.cards(f.panel,f.data,state);
  const pick=k=>f.panel.one('fc-card-'+k), viewport=pick('window');
  const pointer=(type,x,y,ms,extra={})=>viewport.emit('pointer'+type,{isPrimary:true,button:0,pointerId:1,pointerType:'touch',clientX:x,clientY:y,timeStamp:ms,...extra});
  return {...f,state,pick,pointer};
}

test('a swipe follows the pointer without rebuilding frames and snaps when released',()=>{
  const {panel,pointer,pick,state}=deck(),frames=panel.all('fc-card-slide'),track=pick('track');
  pointer('down',260,50,0);pointer('move',130,58,180);
  assert.equal(state.slide,0);assert.equal(track.style.transform,'translate3d(-130px,0,0)');
  pointer('up',128,58,220);assert.equal(state.slide,1);assert.equal(track.style.transform,'translate3d(-100%,0,0)');
  for(const [i,f] of frames.entries()){assert.equal(panel.all('fc-card-slide')[i],f);assert.equal(f.attrs.get('aria-hidden'),String(i!==1))}
  assert.equal(pick('count').textContent,'2 / 3');
});
test('a short slow pull springs back, a short fast flick advances, and the last image resists overscroll',()=>{
  const {pointer,pick,state}=deck();
  pointer('down',190,40,0);pointer('move',162,41,220);pointer('up',162,41,300);assert.equal(state.slide,0);
  pointer('down',190,40,400);pointer('move',170,40,417);pointer('up',162,41,435);assert.equal(state.slide,1);
  pick('next').emit('click');assert.equal(state.slide,2);
  pointer('down',190,40,600);pointer('move',75,40,680);
  const offset=parseFloat(pick('track').style.transform.split('(')[1]);assert(offset < -700 && offset > -815);
  pointer('up',75,40,700);assert.equal(state.slide,2);assert.equal(pick('next').attrs.get('aria-disabled'),'true');
});
test('vertical panning, a second pointer and cancelled or lost gestures leave the selected card unchanged',()=>{
  const {pointer,pick,state}=deck();
  assert(!pointer('down',200,20,0).defaultPrevented);assert(!pointer('move',195,100,80).defaultPrevented);
  pointer('up',195,100,95);assert.equal(state.slide,0);
  pointer('down',200,20,200,{isPrimary:false,pointerId:2});pointer('move',40,20,240,{pointerId:2});assert.equal(pick('track').style.transform,'translate3d(0%,0,0)');
  for(const cancel of ['pointercancel','lostpointercapture']){
    pointer('down',200,20,300);pointer('move',75,24,330);pick('window').emit(cancel,{pointerId:1});
    assert.equal(pick('track').style.transform,'translate3d(0%,0,0)');assert.equal(state.slide,0);
  }
});
test('a vertical mouse drag over the second photo scrolls the workbench in either direction without turning the photo',()=>{
  const {pointer,pick,state,scroller}=deck(),mouse=(type,x,y,ms)=>pointer(type,x,y,ms,{pointerType:'mouse'});
  pick('next').emit('click');
  mouse('down',170,100,0);
  assert(!pick('window').hasPointerCapture(1));
  mouse('move',174,150,30);assert.equal(scroller.scrollTop,620);
  mouse('move',178,210,60);assert.equal(scroller.scrollTop,560);
  mouse('up',178,210,65);assert(!pick('window').hasPointerCapture(1));
  mouse('down',150,210,100);mouse('move',146,100,140);mouse('up',146,100,150);
  assert.equal(scroller.scrollTop,670);assert.equal(state.slide,1);
  assert.equal(pick('track').style.transform,'translate3d(-100%,0,0)');
});
test('touch and pen can pan vertically from a diagonal start without the gallery taking capture or moving the page itself',()=>{
  for(const pointerType of ['touch','pen']){
    const {pointer,pick,state,scroller}=deck(),send=(type,x,y,ms)=>pointer(type,x,y,ms,{pointerType});
    pick('next').emit('click');
    assert(!send('down',120,80,0).defaultPrevented);assert(!pick('window').hasPointerCapture(1));
    assert(!send('move',137,95,20).defaultPrevented);assert(!pick('window').hasPointerCapture(1));
    assert(!send('move',145,200,60).defaultPrevented);send('up',146,220,70);
    assert.equal(scroller.scrollTop,670);assert.equal(state.slide,1);
    send('down',220,80,100);send('move',100,82,150);assert(pick('window').hasPointerCapture(1));
    send('up',95,83,160);assert.equal(state.slide,2);assert(!pick('window').hasPointerCapture(1));
  }
});
test('buttons, dots and keyboard share a bounded slide index and do not scroll the outer page',()=>{
  const {panel,state,pick,scroller}=deck(),dots=panel.all('fc-card-dot'),group=panel.one('fc-result-deck');
  assert.equal(pick('next').attrs.get('aria-label'),'Next');assert.equal(pick('next').textContent,'');
  dots[2].emit('click');assert.equal(state.slide,2);assert.equal(dots[2].attrs.get('aria-current'),'true');
  pick('next').emit('click');assert.equal(state.slide,2);
  for(const [key,result] of [['ArrowLeft',1],['ArrowLeft',0],['ArrowRight',1]]){
    assert(group.emit('keydown',{key}).defaultPrevented);assert.equal(state.slide,result);
  }
  for(const key of ['Home','End','PageUp','PageDown','ArrowUp','ArrowDown',' ']) assert(!group.emit('keydown',{key}).defaultPrevented,key);
  assert(!pick('window').emit('wheel',{deltaX:3,deltaY:-120}).defaultPrevented);
  assert(!group.emit('keydown',{key:'ArrowRight',altKey:true}).defaultPrevented);assert.equal(state.slide,1);assert.equal(scroller.scrollTop,670);
});
test('the English Shop strip, brand byline and tagged caption stay put as photos advance',()=>{
  const {panel,data,pointer,pick,state}=deck(),post=panel.one('fc-photo-post');
  assert.equal(post.lang,'en-US');assert.equal(post.dir,'ltr');
  assert.equal(post.one('fc-post-shop-name').textContent,'Shop · '+data.post.shortTitle);
  assert.equal(post.one('fc-post-shop').title,data.post.fullTitle);
  assert.equal(post.one('fc-post-publisher').textContent,data.publisher);
  assert.equal(panel.one('fc-feed-avatar').textContent,'V');
  assert.equal(post.one('fc-post-type').textContent,'Photo');
  const caption=post.one('fc-result-caption');
  const text=n=>n.children.length?n.children.map(text).join(''):n.textContent;
  assert.equal(text(caption),[data.caption,...data.post.tags].join(' '));
  assert.equal(pick('track').all('fc-photo-post').length,0);
  assert(!post.all().some(n=>['a','button'].includes(n.tag)));
  pointer('down',290,44,0);pointer('move',100,46,150);pointer('up',98,46,180);assert.equal(state.slide,1);
  pick('next').emit('click');assert.equal(state.slide,2);
  assert.equal(panel.one('fc-photo-post'),post);assert.equal(panel.one('fc-result-caption'),caption);
});
test('the US photo feed keeps the archived slides, product, dots and byline inside one screen',()=>{
  const {panel,pick,data}=deck(),screen=panel.one('fc-feed-screen'),body=screen.one('fc-feed-body');
  assert.equal(screen.lang,'en-US');assert.equal(screen.dir,'ltr');
  assert.deepEqual(screen.children.map(n=>n.className),['fc-feed-header','fc-feed-body','fc-feed-nav']);
  assert.deepEqual(body.one('fc-card-track').all('fc-result-card-image').map(n=>[n.src,n.width,n.height]),
    data.cards.map(i=>[i.src,i.width,i.height]));
  assert.equal(body.one('fc-photo-post').one('fc-post-shop').title,data.post.fullTitle);
  assert.equal(body.one('fc-card-count'),pick('count'));assert.equal(body.all('fc-card-dot').length,3);
  for(const cls of ['fc-feed-header','fc-feed-rail','fc-feed-nav']){
    const n=screen.one(cls);assert.equal(n.attrs.get('aria-hidden'),'true');
    assert(!n.all().some(child=>['button','a','input','audio','video'].includes(child.tag)));
  }
  assert.equal(screen.all('fc-card-arrow').length,0);
  const rail=body.one('fc-feed-rail'),footer=screen.one('fc-feed-nav');
  pick('next').emit('click');assert.equal(body.one('fc-feed-rail'),rail);assert.equal(screen.one('fc-feed-nav'),footer);
});
test('an old export without photo labels still displays its own original caption',()=>{
  const {mount,panel,data}=fixture();delete data.post;mount.cards(panel,data,{slide:0});
  assert.equal(panel.one('fc-post-copy').textContent,data.caption);
  assert.equal(panel.all('fc-post-shop').length,0);assert.equal(panel.all('fc-post-tag').length,0);
});
test('each A+ section opens its own original, restores reading position/focus on close, and unlocks on unmount',()=>{
  const {mount,panel,data,document,scroller}=fixture(),cleanup=mount.aplus(panel,data),tiles=panel.all('fc-aplus-tile');
  assert.equal(panel.all('fc-photo-post').length,0);
  for(const [i,tile] of tiles.entries()){
    tile.emit('click');const dialog=panel.one('fc-detail-dialog'),img=dialog.one('fc-detail-image');
    assert(dialog.open);assert.equal(img.src,data.aplus[i].src);assert.equal(scroller.style.overflowY,'hidden');
    const zoom=dialog.all('fc-detail-action')[0];zoom.emit('click');assert.equal(zoom.attrs.get('aria-pressed'),'true');
    img.emit('click');assert.equal(zoom.attrs.get('aria-pressed'),'false');
    scroller.scrollTop=0;
    if(i===0)dialog.one('fc-detail-close').emit('click');else if(i===1)dialog.emit('cancel');else dialog.emit('click');
    assert(!dialog.open);assert.equal(scroller.scrollTop,670);assert.equal(scroller.style.overflowY,'auto');
    assert.equal(document.active,tile);assert(tile.preventScroll);
  }
  tiles[0].emit('click');scroller.scrollTop=25;cleanup();assert.equal(scroller.style.overflowY,'auto');
  assert.equal(scroller.scrollTop,25);assert.equal(panel.all('fc-detail-dialog').length,0);
});
