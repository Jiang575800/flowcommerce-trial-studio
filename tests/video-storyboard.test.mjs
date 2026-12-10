import assert from 'node:assert/strict';
import test from 'node:test';
import bagsmart from '../server/video-storyboard/bagsmart-10s.mjs';
import {
  buildStoryboardMessages, compileVideoPrompt, parseStoryboardResponse, validateStoryboard,
} from '../server/video-storyboard.mjs';

function smallBoard(duration = 3) {
  const shot = {...structuredClone(bagsmart.shots[0]), startFrame: 0, endFrame: duration * 24 - 1,
    referenceIndices: [], highlightIndices: [], beats: [{frame: 0, action: '第一帧已看见产品'}]};
  return {...structuredClone(bagsmart), duration, ratio: '9:16', references: [], highlights: [], shots: [shot]};
}

test('完整 BAGSMART 范本的九图十动作及绝对帧可直接用完整稿校验', () => {
  assert.equal(validateStoryboard(bagsmart, {duration: 10, ratio: '16:9', referenceCount: 9}), bagsmart);
  assert.deepEqual(bagsmart.shots.map(s => s.startFrame), [0, 96, 113, 128, 144, 157, 173, 192, 216, 232]);
  assert.equal(bagsmart.shots.flatMap(s => s.beats).length, 77);
  const [system, user] = buildStoryboardMessages({platform: 'TikTok Shop', duration: 3, product: {name: '试片商品'}});
  assert.ok(system.content.includes(JSON.stringify(bagsmart)));
  assert.match(user.content, /"ratio":"9:16"/);
  assert.match(user.content, /试片商品/);
});

test('接受整秒范围两端与无图、无可靠卖点的商品；拒绝非法时间或越界关联', () => {
  for (const duration of [3, 30]) assert.ok(validateStoryboard(smallBoard(duration)));
  for (const duration of [2, 3.5, 31]) assert.throws(() => validateStoryboard(smallBoard(duration)), /整秒/);
  const invalid = [
    [b => { b.shots[0].startFrame = 1; }, /连续/],
    [b => { b.shots[0].endFrame -= 1; }, /最后一帧/],
    [b => { b.shots[0].beats[0].frame = b.duration * 24; }, /拍点/],
    [b => { b.shots[0].referenceIndices.push(1); }, /参考图/],
    [b => { b.shots[0].highlightIndices.push(1); }, /卖点/],
    [b => { b.highlights.push({claim: '超轻', evidence: '商品重量'}); }, /关联/],
    [b => { b.shots[0].detail = ' '; }, /detail/],
  ];
  for (const [edit, expected] of invalid) {
    const board = smallBoard();
    edit(board);
    assert.throws(() => validateStoryboard(board), expected);
  }
});

test('文本网关接收参考图的证据信息，多模态只在显式配置后提供图片', () => {
  const image = {url: 'https://example.test/item.png?signature=test', label: '图一', description: '单株正面'};
  const input = {duration: 5, platform: 'Amazon', images: [image], product: {topHighlights: ['可单独悬挂'], images: [image]}};
  const text = buildStoryboardMessages(input)[1].content;
  assert.match(text, /单株正面/);
  assert.match(text, /可单独悬挂/);
  assert.doesNotMatch(text, /signature=test/);
  assert.equal(buildStoryboardMessages({...input, visionEnabled: true})[1].content[1].image_url.url, image.url);
  assert.throws(() => buildStoryboardMessages({...input, visionEnabled: true, images: [{label: '仅图片名'}]}), /HTTPS/);
});

test('旧样例首次扩充接受完整稿，后续单镜修订不改动其余镜头', () => {
  const previousStoryboard = structuredClone(bagsmart);
  const legacy = {shots: [{title: '旧版成片镜头'}]};
  const full = parseStoryboardResponse(JSON.stringify(previousStoryboard), {duration: 10, previousStoryboard: legacy});
  assert.deepEqual(full, previousStoryboard);
  const images = Array.from({length: 9}, (_, i) => ({label: '商品图 ' + (i + 1)}));
  const revisions = buildStoryboardMessages({duration: 10, previousStoryboard, images, revisionNotes: '纠正提前切镜'});
  assert.match(revisions[0].content, /2\.08 秒/);
  assert.ok(!revisions[0].content.includes(JSON.stringify(bagsmart)));
  assert.ok(revisions[1].content.includes(JSON.stringify(previousStoryboard)));
  const input = {duration: 10, previousStoryboard, revisionShotNumbers: [1]};
  const shot = {...previousStoryboard.shots[0], action: '持续到 4 秒，F050 仍展示主仓，F096 才硬切。'};
  const edits = {replacements: [{shotNumber: 1, shot}]};
  const outcome = parseStoryboardResponse(JSON.stringify(edits), input);
  assert.equal(outcome.shots[0].action, shot.action);
  assert.deepEqual(outcome.shots.slice(1), previousStoryboard.shots.slice(1));
  assert.deepEqual(previousStoryboard, bagsmart);
  assert.throws(() => parseStoryboardResponse(previousStoryboard, input), /replacements/);
  assert.throws(() => parseStoryboardResponse({replacements: [{shotNumber: 2, shot}]}, input), /未选中/);
  assert.throws(() => parseStoryboardResponse({replacements: [{shotNumber: 1, shot: {...shot, endFrame: 49}}]}, input), /拍点|连续/);
  assert.throws(() => parseStoryboardResponse({replacements: [...edits.replacements, ...edits.replacements]}, input), /重复/);
});

test('使用用户的最后一次编辑确定性编译全部镜头字段和次秒切点', () => {
  const board = structuredClone(bagsmart);
  board.shots[0].caption = '把这里改为测试字幕';
  board.shots[5].beats[0].action = '从右上入画；中指被包边遮住';
  const prompt = compileVideoPrompt(board);
  assert.equal(compileVideoPrompt(board), prompt);
  assert.match(prompt, /把这里改为测试字幕/);
  assert.match(prompt, /从右上入画；中指被包边遮住/);
  assert.match(prompt, /9\.667–10\.000 秒/);
  assert.doesNotMatch(prompt, /https?:\/\//);
  assert.ok(!prompt.includes(board.highlights[0].evidence));
  assert.doesNotMatch(prompt, /关联卖点|highlightIndices/);
  assert.throws(() => compileVideoPrompt(board, {ratio: '9:16'}), /画幅/);
});

test('生成的完整稿只保留镜头引用的卖点，顺序、证据与每镜身份不变', () => {
  const original = smallBoard();
  original.highlights = ['背景材质', '用途', '商品部件', '摆放方向'].map(claim => ({claim, evidence:'商品资料 · '+claim}));
  original.shots[0].highlightIndices = [4, 2];
  const received = structuredClone(original);
  const board = parseStoryboardResponse(received, {duration:3});
  assert.deepEqual(board.highlights, [original.highlights[1],original.highlights[3]]);
  assert.deepEqual(board.shots, [{...original.shots[0],highlightIndices:[2,1]}]);
  assert.deepEqual(received, original);
  assert.equal(validateStoryboard(board),board);
  assert.throws(() => validateStoryboard(original),/关联/);
  for (const [change, error] of [
    [x=>x.shots[0].highlightIndices.push(5), /超出范围/],
    [x=>x.shots[0].highlightIndices.push(2), /重复/],
    [x=>x.highlights[0].evidence='', /依据/],
    [x=>x.shots[0].startFrame=2, /连续/],
    [x=>x.shots[0].highlightIndices=[], /没有关联/],
  ]) {
    const invalid=structuredClone(original);change(invalid);
    assert.throws(()=>parseStoryboardResponse(invalid),error);
  }
  assert.throws(()=>parseStoryboardResponse({replacements:[{shotNumber:1,shot:{...board.shots[0],highlightIndices:[1]}}]}, {previousStoryboard:board}),/关联/);
});
