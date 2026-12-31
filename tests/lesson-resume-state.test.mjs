import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';

// Exercise the real lesson and parent scripts with a minimal DOM/storage fixture.
// Browser behavior is separately covered in lesson-practice-progression.spec.mjs.
const source=name=>readFileSync(resolve(process.env.KV_TEST_ROOT||fileURLToPath(new URL('..',import.meta.url)),name),'utf8');
const KEY='kirthiverse.hitech.lessoncheck.v1';
const ID='fixture.lesson';
const QUESTIONS=[
  {lessonId:ID,stableAssessmentId:'q1',questionActivity:'First prompt?',assessmentType:'mcq',options:['A. Yes','B. No'],correctAnswer:'Yes'},
  {lessonId:ID,stableAssessmentId:'q2',questionActivity:'Second prompt?',assessmentType:'mcq',options:['A. Red','B. Blue'],correctAnswer:'Blue'},
  {lessonId:ID,stableAssessmentId:'q3',questionActivity:'Explain the result.',assessmentType:'open_ended',correctAnswer:'Model explanation.'},
];

class Element {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.style={};this.hidden=false;this.value='';this.textContent='';this.events={};this.selectors={};}
  append(...nodes){this.children.push(...nodes);}
  appendChild(node){this.append(node);return node;}
  insertBefore(node){this.append(node);}
  setAttribute(k,v){this[k]=v;}
  querySelector(k){return this.selectors[k]||null;}
  addEventListener(k,fn){(this.events[k]??=[]).push(fn);}
  fire(k){for(const fn of this.events[k]||[])fn({preventDefault(){},target:this});}
  find(fn){return fn(this)?this:this.children.map(ch=>ch.find(fn)).find(Boolean);}
}

function fixture({storage=new Map(),questions=structuredClone(QUESTIONS),route='/lesson/'+ID,failRead=false,failWrite=false}={}){
  const main=new Element('main'),article=new Element('article'),block=new Element('section'),details=new Element('details');
  article.selectors['.assessment']=block;
  block.selectors={details,h3:new Element('h3'),small:new Element('small'),'.count':new Element('span')};
  details.selectors={'.answer b':new Element('b'),'.answer p':new Element('p')};
  const document={body:new Element('body'),createElement:t=>new Element(t),querySelector:k=>({'main':main,'.lesson-content':article,'.lesson-content .assessment':block}[k]||null),getElementById:()=>null};
  const globalEvents={},emitted=[];
  const s={getItem(k){if(failRead&&k===KEY)throw new Error('read blocked');return storage.get(k)??null;},setItem(k,v){if(failWrite&&k===KEY)throw new Error('write blocked');storage.set(k,String(v));},removeItem(k){storage.delete(k);}};
  const ctx={window:null,document,location:{pathname:route,search:''},localStorage:s,sessionStorage:{getItem:()=> '1'},KV_ASSESSMENTS:questions,URLSearchParams,console,setTimeout:fn=>fn(),CustomEvent:class{constructor(type,{detail}={}){this.type=type;this.detail=detail;}},addEventListener(k,fn){(globalEvents[k]??=[]).push(fn);},dispatchEvent(e){emitted.push(e);for(const fn of globalEvents[e.type]||[])fn(e);}};
  ctx.window=ctx;
  if(route==='/parent'){
    storage.set('kirthiverse.hitech.parentgate.v1',JSON.stringify({pin:'1234',assistanceEnabled:true}));
    runInNewContext(source('parent-v1.js'),ctx);
    return {main,storage};
  }
  runInNewContext(source('lesson-check-v1.js'),ctx);
  ctx.dispatchEvent({type:'kv:rendered'});
  const find=fn=>{const node=block.find(fn);assert.ok(node,'fixture control missing');return node;};
  const answer=find(n=>n.id==='lc-answer'),status=find(n=>n.id==='lc-status'),form=find(n=>n.id==='lc-form');
  return {storage,answer,status,emitted,questions,setWriteFailure:value=>{failWrite=value;},
    fill(value){answer.value=value;answer.fire('input');},submit(){form.fire('submit');},
    click(label){find(n=>n.tag==='button'&&n.textContent===label).fire('click');},
    read(){return JSON.parse(storage.get(KEY)||'{}')[ID];},
    progress(){return find(n=>n.tag==='p'&&n.textContent.startsWith('Question ')).textContent;},
    events(){return emitted.filter(e=>e.type==='kv:lessoncheck');},
  };
}
const reload=(f,questions=structuredClone(f.questions))=>fixture({storage:f.storage,questions});

test('stable ID resume survives reorder; per-question draft and checked history are separate',()=>{
  let f=fixture();f.fill('Yes');f.submit();f.click('Next');f.fill('unfinished');f=reload(f,[f.questions[1],f.questions[0],f.questions[2]]);
  assert.equal(f.progress(),'Question 1 of 3');assert.equal(f.answer.value,'unfinished');assert.equal(f.read().attempts,1);
  f.click('Next');assert.equal(f.answer.value,'');assert.match(f.status.textContent,/Previously checked correct/);
  f.click('Previous');assert.equal(f.answer.value,'unfinished');f.fill('');f=reload(f);assert.equal(f.answer.value,'');
});
for(const [label,change] of [
  ['prompt',q=>q.questionActivity='Revised prompt'],
  ['option order',q=>q.options.reverse()],
  ['correct answer',q=>q.correctAnswer='No'],
  ['assessment type',q=>q.assessmentType='open_ended'],
]){
  test('incompatible '+label+' discards the draft under the same stable ID',()=>{
    const f=fixture();f.fill('unfinished');const questions=structuredClone(f.questions);change(questions[0]);
    const restored=reload(f,questions);assert.equal(restored.answer.value,'');assert.deepEqual(restored.read().drafts,{});assert.equal(restored.read().attempts,undefined);
  });
}
test('draft age and legacy compatibility cleanup preserve submitted history',()=>{
  let f=fixture();f.fill('Yes');f.submit();f.click('Next');f.fill('old draft');
  const old=f.read(),checked=structuredClone(old.questions);
  old.drafts.q2.at=Date.now()-25*60*60*1000;old.drafts.q1={text:'legacy',at:Date.now()};
  f.storage.set(KEY,JSON.stringify({[ID]:old}));f=reload(f);
  assert.equal(f.answer.value,'');assert.deepEqual(f.read().drafts,{});assert.deepEqual(f.read().questions,checked);assert.equal(f.read().attempts,1);
});
test('future, oversize and orphaned drafts are never restored',()=>{
  let f=fixture();f.fill('draft');const old=f.read();const d=old.drafts.q1;
  old.drafts={q1:{...d,at:Date.now()+1e6},q2:{...d,text:'x'.repeat(2001)},unknown:d};
  f.storage.set(KEY,JSON.stringify({[ID]:old}));f=reload(f);
  assert.equal(f.answer.value,'');assert.deepEqual(f.read().drafts,{});
});
test('duplicate stable assessment IDs do not restore ambiguous drafts',()=>{
  let f=fixture();f.fill('draft');const questions=structuredClone(f.questions);questions[1].stableAssessmentId='q1';
  f=reload(f,questions);assert.equal(f.answer.value,'');assert.deepEqual(f.read().drafts,{});
});
for(const raw of ['{broken json','null','[]',JSON.stringify({[ID]:{questions:[]}})]){
  test('malformed stored history survives draft and submit: '+raw,()=>{
    const f=fixture({storage:new Map([[KEY,raw]])});f.fill('Yes');f.submit();
    assert.equal(f.storage.get(KEY),raw);assert.match(f.status.textContent,/Unable to save/);assert.equal(f.events().length,0);
  });
}
test('read denial cannot replace a pre-existing storage record',()=>{
  let f=fixture();f.fill('Yes');f.submit();const before=f.storage.get(KEY);
  f=fixture({storage:f.storage,failRead:true});f.fill('new');f.submit();
  assert.equal(f.storage.get(KEY),before);assert.equal(f.events().length,0);
});
test('quota failure cannot emit saved reflection evidence; retry succeeds',()=>{
  const f=fixture();f.click('Next');f.click('Next');f.fill('synthetic reflection');f.submit();assert.equal(f.events().length,1);
  f.setWriteFailure(true);f.click('I understand');
  assert.match(f.status.textContent,/Unable to save this reflection/);assert.equal(f.events().length,1);assert.equal(f.read().questions.q3.selfRating,undefined);
  f.setWriteFailure(false);f.click('I understand');
  assert.match(f.status.textContent,/Reflection saved locally/);assert.equal(f.events().length,2);assert.equal(f.read().questions.q3.selfRating,'understood');assert.equal(f.read().questions.q3.verifiedCorrect,false);
});
test('draft-only entries do not inflate parent activity; a checked attempt counts',()=>{
  const f=fixture();f.fill('unfinished');
  const parent=()=>fixture({storage:f.storage,route:'/parent'}).main.innerHTML;
  assert.match(parent(),/ACTIVITY LOGGED<\/small><h2>0<\/h2>/);assert.doesNotMatch(parent(),/unfinished/);
  f.fill('Yes');f.submit();assert.match(parent(),/ACTIVITY LOGGED<\/small><h2>1<\/h2>/);
});

test('failed checked attempt retains the persisted draft and emits no saved event',()=>{
  const f=fixture();f.fill('Yes');const before=f.storage.get(KEY);f.setWriteFailure(true);f.submit();
  assert.match(f.status.textContent,/Unable to save this attempt/);assert.equal(f.storage.get(KEY),before);assert.equal(f.events().length,0);
  f.setWriteFailure(false);f.submit();assert.equal(f.read().attempts,1);assert.deepEqual(f.read().drafts,{});assert.equal(f.events().length,1);
});
test('a successful draft retry clears the preceding save-failure message',()=>{
  const f=fixture();f.setWriteFailure(true);f.fill('first');assert.match(f.status.textContent,/Unable to save your place/);
  f.setWriteFailure(false);f.fill('retry');assert.match(f.status.textContent,/Your place is saved/);assert.equal(f.read().drafts.q1.text,'retry');
});
