import assert from 'node:assert/strict';
import {test} from 'node:test';
import {currentFamily} from '../studio/amazon-inspection/family.js';

const parent = 'B0PARENT01';
const red = {asin:'B0CHILD001',label:'红色 / S'};
const blue = {asin:'B0CHILD002',label:'蓝色 / M'};
const page = {asin:red.asin,parentAsin:parent,familyAsin:parent,children:[blue,red]};

test('只列当前父子关系，当前规格置顶，父商品不计入子件',()=>{
  const result=currentFamily({...page,children:[blue,{asin:parent},red,blue]});
  assert.equal(result.parent,parent);
  assert.deepEqual(result.children,[red,blue]);
  assert.deepEqual(page.children,[blue,red]);
});
test('父 ASIN 输入不会被计为当前子商品',()=>{
  const result=currentFamily({...page,asin:parent,parentAsin:null,children:[red,blue,{asin:parent}]});
  assert.equal(result.parent,parent);
  assert.deepEqual(result.children,[red,blue]);
});
test('父关联明确时补齐当前子商品，优先展示可用的规格名称',()=>{
  const result=currentFamily({...page,label:red.label,children:[blue]});
  assert.deepEqual(result.children,[red,blue]);
  const duplicate=currentFamily({...page,children:[{asin:red.asin},blue,red]});
  assert.deepEqual(duplicate.children,[red,blue]);
});
test('没有关系数据时不把商品自身算作子体，也不猜父编号',()=>{
  const result=currentFamily({asin:red.asin,children:[]});
  assert.equal(result.parent,null);
  assert.deepEqual(result.children,[]);
  assert.equal(result.conflict,false);
  assert.equal(currentFamily({asin:red.asin,children:[blue,red]}).parent,null);
});
test('关系冲突或存在多个父编号时不拼出虚假的父子树',()=>{
  for(const extra of [{relationshipConflict:true},{familyAsin:'B0PARENT02'}]){
    const result=currentFamily({...page,...extra});
    assert.equal(result.conflict,true);
    assert.equal(result.parent,null);
    assert.deepEqual(result.children,[]);
  }
});
test('无效和重复编号不进入可见规格列表',()=>{
  const result=currentFamily({...page,children:[red,null,{asin:'invalid id'},blue,red]});
  assert.deepEqual(result.children,[red,blue]);
});
