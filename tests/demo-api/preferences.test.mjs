import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preset} from '../../server/demo-api/db.mjs';
import {checkPreferences, preferenceFocus, scenarioOverrides} from '../../frontend/selection-preferences.mjs';

test('旧页面的预算和五项偏好保留原值', () => {
  const desired = {budget: '9200', scheme: 'custom', weights: [20, 15, 40, 15, 10]};
  assert.deepEqual(checkPreferences(desired), desired);
  assert.equal(preferenceFocus(desired), 'margin');
  assert.equal(checkPreferences({...desired, budget: ''}).budget, '');
  assert.equal(checkPreferences({...desired, budget: '-5'}), null);
  assert.equal(checkPreferences({...desired, weights: [20, 15, 40, 15, 9]}), null);
});

test('新加坡样例只应用白名单权重，保留用户原偏好', () => {
  const desired = {budget: '9200', scheme: 'custom', weights: [20, 15, 40, 15, 10]};
  const overrides = scenarioOverrides(desired, preset);
  assert.deepEqual(overrides, {competition: 11.54, margin: 30.77, content: 7.69});
  assert.deepEqual(desired.weights, [20, 15, 40, 15, 10]);
  assert.equal(scenarioOverrides({...desired, scheme: 'platform'}, preset), undefined);
  assert.equal(scenarioOverrides({...desired, weights: [50, 0, 0, 50, 0]}, preset), undefined);
});
