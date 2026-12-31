import { test, expect } from '@playwright/test';

const LESSON='/lesson/math.cbse7.ganita-prakash.p2ch1.congruent-figures-correspondence.v1';

test('practice cycles between authored assessment questions and updates prompt',async({page})=>{
  await page.goto(LESSON);
  const root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  const prompt=page.locator('.lesson-content .assessment h3');
  const first=await prompt.textContent();
  await expect(root).toContainText('Question 1 of');
  await root.getByRole('button',{name:'Next'}).click();
  await expect(root).toContainText('Question 2 of');
  expect(await prompt.textContent()).not.toEqual(first);
  await root.getByRole('button',{name:'Previous'}).click();
  await expect(root).toContainText('Question 1 of');
  expect(await prompt.textContent()).toEqual(first);
});

test('correct multiple choice answer accepted by option letter and stored under stable assessment ID',async({page})=>{
  await page.goto(LESSON);
  const root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  const data=await page.evaluate(()=>{
    const lessonId=decodeURIComponent(location.pathname.split('/')[2]||'');
    const questions=window.KV_ASSESSMENTS.filter(a=>a.lessonId===lessonId&&a.correctAnswer);
    const index=questions.findIndex(a=>Array.isArray(a.options)&&a.options.length>0);
    const a=questions[index],correctIndex=a.options.findIndex(o=>String(o).toLowerCase().trim().replace(/^[a-z][).:-]\s*/i,'')===String(a.correctAnswer).toLowerCase().trim());
    return {index,letter:String.fromCharCode(65+correctIndex),id:a.stableAssessmentId};
  });
  expect(data.index).toBeGreaterThanOrEqual(0);expect(data.letter).toMatch(/^[A-D]$/);
  for(let i=0;i<data.index;i++)await root.getByRole('button',{name:'Next'}).click();
  await root.locator('#lc-answer').fill(data.letter);
  await root.locator('#lc-form button[type=submit]').click();
  await expect(root.locator('#lc-status')).toContainText('Correct');
  const stored=await page.evaluate(id=>JSON.parse(localStorage.getItem('kirthiverse.hitech.lessoncheck.v1'))?.[id],decodeURIComponent(new URL(page.url()).pathname.split('/')[2]));
  expect(stored.correct).toBe(true);
  expect(stored.questions[data.id].verifiedCorrect).toBe(true);
});

test('question progression retains local state after navigation and reload',async({page})=>{
  await page.goto(LESSON);
  const root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  const lessonId=decodeURIComponent(new URL(page.url()).pathname.split('/')[2]);
  const attempts=()=>page.evaluate(id=>JSON.parse(localStorage.getItem('kirthiverse.hitech.lessoncheck.v1')||'{}')?.[id]?.attempts||0,lessonId);
  await root.locator('#lc-answer').fill('intentionally wrong answer');
  await root.locator('#lc-form button[type=submit]').click();
  await expect.poll(attempts).toBe(1);
  await root.getByRole('button',{name:'Next'}).click();
  await expect(root).toContainText('Question 2 of');
  await root.locator('#lc-answer').fill('another intentionally wrong answer');
  await root.locator('#lc-form button[type=submit]').click();
  await expect.poll(attempts).toBe(2);
  const stateBefore=await page.evaluate(()=>JSON.parse(localStorage.getItem('kirthiverse.hitech.lessoncheck.v1')));
  await page.reload();await expect(page.locator('[data-lesson-practice="v2"]')).toBeVisible();
  await expect(page.locator('[data-lesson-practice="v2"]')).toContainText('Question 2 of');
  const stateAfter=await page.evaluate(()=>JSON.parse(localStorage.getItem('kirthiverse.hitech.lessoncheck.v1')));
  expect(stateAfter).toEqual(stateBefore);
  const id=decodeURIComponent(new URL(page.url()).pathname.split('/')[2]);
  expect(stateAfter[id].attempts).toBe(2);
  expect(Object.keys(stateAfter[id].questions).length).toBe(2);
});

test('open-ended response is self-rated and never recorded as automatically verified',async({page})=>{
  await page.goto(LESSON);
  await page.waitForSelector('[data-lesson-practice="v2"]');
  const id=decodeURIComponent(new URL(page.url()).pathname.split('/')[2]);
  await page.evaluate(lessonId=>{
    const a=window.KV_ASSESSMENTS.find(x=>x.lessonId===lessonId);
    a.assessmentType='open_ended';
    a.correctAnswer='A considered example supported with evidence and personal explanation.';
    localStorage.removeItem('kirthiverse.hitech.lessoncheck.v1');
    document.querySelector('.assessment').removeAttribute('data-check-injected');
    document.querySelector('[data-lesson-practice]').remove();
    window.dispatchEvent(new Event('kv:rendered'));
  },id);
  const root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  await expect(root.locator('#lc-form button[type=submit]')).toHaveText('Compare answer');
  await root.locator('#lc-answer').fill('A considered response');
  await root.locator('#lc-form button[type=submit]').click();
  await expect(root).toContainText('self-reflection');
  await root.getByRole('button',{name:'I understand'}).click();
  const record=await page.evaluate(lessonId=>JSON.parse(localStorage.getItem('kirthiverse.hitech.lessoncheck.v1'))?.[lessonId],id);
  expect(record.correct).toBe(false);
  const values=Object.values(record.questions);
  expect(values[0].verifiedCorrect).toBe(false);
  expect(values[0].selfRating).toBe('understood');
});

 test('unfinished Science answer and checked history survive reload and question navigation',async({page})=>{
  await page.goto('/lesson/science.cbse8.curiosity.ch4.heating-effect-and-safety.v1');
  const root=page.locator('[data-lesson-practice="v2"]'),answer=root.locator('#lc-answer');
  await expect(root).toContainText('Question 1 of');
  await answer.fill('short circuit');
  await root.locator('#lc-form button[type=submit]').click();
  await expect(root.locator('#lc-status')).toContainText('Correct');
  await root.getByRole('button',{name:'Next'}).click();
  await answer.fill('melts and breaks the circuit');
  await page.reload();
  await expect(root).toContainText('Question 2 of');
  await expect(answer).toHaveValue('melts and breaks the circuit');
  await root.getByRole('button',{name:'Previous'}).click();
  await expect(root.locator('#lc-status')).toContainText('Previously checked correct');
  await expect(answer).toHaveValue('');
  await root.getByRole('button',{name:'Next'}).click();
  await expect(answer).toHaveValue('melts and breaks the circuit');
  await answer.fill('');
  await page.reload();
  await expect(root).toContainText('Question 2 of');
  await expect(answer).toHaveValue('');
 });

const HISTORY_KEY='kirthiverse.hitech.lessoncheck.v1';

async function reinject(page,mutate){
  await page.evaluate(mutate);
  await page.evaluate(()=>{
    document.querySelector('.assessment').removeAttribute('data-check-injected');
    document.querySelector('[data-lesson-practice]').remove();
    window.dispatchEvent(new Event('kv:rendered'));
  });
  const root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  return root;
}

test('same ID with changed assessment content never restores an incompatible draft',async({page})=>{
  await page.goto(LESSON);
  let root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  await root.locator('#lc-answer').fill('unfinished response');
  root=await reinject(page,()=>{
    const id=decodeURIComponent(location.pathname.split('/')[2]);
    const a=window.KV_ASSESSMENTS.find(x=>x.lessonId===id&&x.correctAnswer);
    a.questionActivity='Replacement prompt with the same assessment ID';
  });
  await expect(root.locator('#lc-answer')).toHaveValue('');
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[decodeURIComponent(location.pathname.split('/')[2])],HISTORY_KEY);
  expect(saved.drafts).toEqual({});
  expect(saved.attempts).toBeUndefined();
});

test('expired and pre-signature drafts are discarded without losing checked history',async({page})=>{
  await page.goto(LESSON);
  const root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  await root.locator('#lc-answer').fill('wrong response');
  await root.locator('#lc-form button[type=submit]').click();
  await root.getByRole('button',{name:'Next'}).click();
  await root.locator('#lc-answer').fill('unfinished response');
  const before=await page.evaluate(key=>{
    const id=decodeURIComponent(location.pathname.split('/')[2]),data=JSON.parse(localStorage.getItem(key)),old=data[id];
    const draft=old.drafts[old.activeAssessmentId];
    old.drafts[old.activeAssessmentId]={...draft,at:Date.now()-25*60*60*1000};
    old.drafts[old.assessmentId]={text:'unversioned draft',at:Date.now()};
    localStorage.setItem(key,JSON.stringify(data));
    return {attempts:old.attempts,questions:old.questions};
  },HISTORY_KEY);
  await page.reload();
  await expect(root).toContainText('Question 2 of');
  await expect(root.locator('#lc-answer')).toHaveValue('');
  const after=await page.evaluate(key=>JSON.parse(localStorage.getItem(key))[decodeURIComponent(location.pathname.split('/')[2])],HISTORY_KEY);
  expect(after.drafts).toEqual({});
  expect(after.attempts).toEqual(before.attempts);
  expect(after.questions).toEqual(before.questions);
});

test('unreadable saved history is not silently replaced by a new draft or submission',async({page})=>{
  await page.goto(LESSON);
  const root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  await page.evaluate(key=>localStorage.setItem(key,'{broken json'),HISTORY_KEY);
  await root.locator('#lc-answer').fill('new response');
  await expect(root.locator('#lc-status')).toContainText('Unable to save your place');
  await root.locator('#lc-form button[type=submit]').click();
  await expect(root.locator('#lc-status')).toContainText('Existing data will not be overwritten');
  expect(await page.evaluate(key=>localStorage.getItem(key),HISTORY_KEY)).toBe('{broken json');
});

test('failed reflection write is not reported as saved and can be retried',async({page})=>{
  await page.goto(LESSON);
  await expect(page.locator('[data-lesson-practice="v2"]')).toBeVisible();
  const root=await reinject(page,()=>{
    const id=decodeURIComponent(location.pathname.split('/')[2]);
    const a=window.KV_ASSESSMENTS.find(x=>x.lessonId===id&&x.correctAnswer);
    a.assessmentType='open_ended';
  });
  await root.locator('#lc-answer').fill('synthetic self-reflection');
  await root.locator('#lc-form button[type=submit]').click();
  await expect(root.getByRole('button',{name:'I understand'})).toBeVisible();
  await page.evaluate(key=>{
    window.kvTestSetItem=Storage.prototype.setItem;
    window.kvTestReflectionEvents=0;
    addEventListener('kv:lessoncheck',e=>{if(e.detail.selfRated)window.kvTestReflectionEvents++;});
    Storage.prototype.setItem=function(k,v){if(k===key)throw new DOMException('Test quota','QuotaExceededError');return window.kvTestSetItem.call(this,k,v);};
  },HISTORY_KEY);
  await root.getByRole('button',{name:'I understand'}).click();
  await expect(root.locator('#lc-status')).toContainText('Unable to save this reflection');
  await expect(root.getByRole('button',{name:'I understand'})).toBeVisible();
  expect(await page.evaluate(()=>window.kvTestReflectionEvents)).toBe(0);
  await page.evaluate(()=>{Storage.prototype.setItem=window.kvTestSetItem;});
  await root.getByRole('button',{name:'I understand'}).click();
  await expect(root.locator('#lc-status')).toContainText('Reflection saved locally');
  expect(await page.evaluate(()=>window.kvTestReflectionEvents)).toBe(1);
});

test('a draft alone is not counted as parent activity; parent reset removes resume data',async({page})=>{
  await page.goto(LESSON);
  const root=page.locator('[data-lesson-practice="v2"]');
  await expect(root).toBeVisible();
  await root.locator('#lc-answer').fill('unfinished synthetic draft');
  await page.evaluate(()=>{
    localStorage.setItem('kirthiverse.hitech.parentgate.v1',JSON.stringify({pin:'1234',assistanceEnabled:true}));
    sessionStorage.setItem('kirthiverse.hitech.parentgate.unlocked.v1','1');
  });
  await page.goto('/parent');
  const activity=page.locator('.pv-grid article').filter({hasText:'ACTIVITY LOGGED'});
  await expect(activity.locator('h2')).toHaveText('0');
  await page.goto(LESSON);
  await expect(root.locator('#lc-answer')).toHaveValue('unfinished synthetic draft');
  await root.locator('#lc-form button[type=submit]').click();
  await page.goto('/parent');
  await expect(activity.locator('h2')).toHaveText('1');
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Reset learning data'}).click();
  await expect(activity.locator('h2')).toHaveText('0');
  expect(await page.evaluate(key=>localStorage.getItem(key),HISTORY_KEY)).toBeNull();
  await page.goto(LESSON);
  await expect(root.locator('#lc-answer')).toHaveValue('');
});
