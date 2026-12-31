/* KirthiVerse Lesson Practice Progression v2 — local-only, question-scoped.
   Keeps legacy per-lesson progress fields for mastery/parent compatibility.
   Self-rated long-form work is never claimed to be machine-verified correct. */
(()=>{
  const KEY='kirthiverse.hitech.lessoncheck.v1';
  const norm=s=>String(s??'').trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}.\-]/gu,'');
  const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
  const own=(o,k)=>record(o)&&Object.hasOwn(o,k)?o[k]:undefined;
  // Missing storage is a blank history; unreadable/corrupt storage must never be overwritten.
  const read=()=>{try{const raw=localStorage.getItem(KEY),o=raw===null?{}:JSON.parse(raw);return record(o)?o:null}catch{return null}};
  const lessonRecord=(data,id)=>{if(!data)return null;const old=own(data,id);return old===undefined?{}:record(old)&&(old.questions===undefined||record(old.questions))?old:null;};
  const write=v=>{try{localStorage.setItem(KEY,JSON.stringify(v));return true}catch{return false}};
  const DRAFT_LIMIT=2000, DRAFT_AGE=24*60*60*1000;
  const compatible=(a)=>JSON.stringify([question(a),String(a.assessmentType||''),Array.isArray(a.options)?a.options.map(String):[],String(a.correctAnswer)]);
  const validDraft=(d,signature)=>record(d)&&typeof d.text==='string'&&d.text.length<=DRAFT_LIMIT&&d.signature===signature&&Number.isFinite(d.at)&&Date.now()-d.at>=0&&Date.now()-d.at<DRAFT_AGE;
  const safeKey=k=>!!k&&!['__proto__','constructor','prototype'].includes(k);
  const assistanceEnabled=()=>window.KV_ASSISTANCE_ENABLED?window.KV_ASSISTANCE_ENABLED():true;
  const qid=(a,i)=>String(a.stableAssessmentId||a.id||a.assessmentId||('question-'+i));
  const question=a=>typeof a.questionActivity==='string'?a.questionActivity:String(a.questionActivity?.prompt||'');
  const openEnded=a=>/open.?ended|reflection|essay|project|discussion|creative|extended.?response/i.test(String(a.assessmentType||''))||String(a.correctAnswer||'').length>140;
  const optionText=s=>String(s||'').replace(/^\s*[A-Z][).:\-]\s*/i,'').trim();
  function matchesAnswer(a,raw){
    const answer=norm(a.correctAnswer),candidate=norm(raw);
    if(!answer||!candidate)return false;
    if(candidate===answer)return true;
    const opts=Array.isArray(a.options)?a.options:[];
    const index=opts.findIndex((o,i)=>norm(optionText(o))===answer||norm(o)===answer||((/^[a-d]$/i.test(String(a.correctAnswer||'').trim()))&&String(a.correctAnswer).trim().toLowerCase()===String.fromCharCode(97+i)));
    if(index<0)return false;
    return candidate===String.fromCharCode(97+index)||candidate===norm(opts[index])||candidate===norm(optionText(opts[index]));
  }
  function inject(){
    if(!/^\/lesson\/[^/]+/.test(location.pathname))return;
    const article=document.querySelector('.lesson-content');
    const block=article?.querySelector('.assessment');
    if(!block||block.dataset.checkInjected)return;
    const id=decodeURIComponent(location.pathname.split('/')[2]||'');
    if(!safeKey(id))return;
    const questions=(window.KV_ASSESSMENTS||[]).filter(a=>a.lessonId===id&&a.correctAnswer);
    if(!questions.length)return;
    block.dataset.checkInjected='1';
    const details=block.querySelector('details'),prompt=block.querySelector('h3'),type=block.querySelector('small'),count=block.querySelector('.count');
    const saved=lessonRecord(read(),id)||{};
    const stableKeys=questions.map(a=>String(a.stableAssessmentId||a.id||a.assessmentId||''));
    const stable=key=>safeKey(key)&&stableKeys.filter(k=>k===key).length===1;
    const signatures=questions.map(compatible);
    const restored=stable(saved.activeAssessmentId)?stableKeys.indexOf(saved.activeAssessmentId):-1;
    let index=restored>=0?restored:0;
    const box=document.createElement('div');box.className='lc-box';box.setAttribute('data-lesson-practice','v2');
    const title=document.createElement('label');title.textContent='CHECK YOUR ANSWER';box.appendChild(title);
    const progress=document.createElement('p');progress.setAttribute('aria-live','polite');box.appendChild(progress);
    const form=document.createElement('form');form.id='lc-form';
    const answer=document.createElement('input');answer.id='lc-answer';answer.setAttribute('aria-label','Your answer');answer.autocomplete='off';answer.maxLength=DRAFT_LIMIT;answer.placeholder='Type your answer';form.appendChild(answer);
    const submit=document.createElement('button');submit.type='submit';submit.className='primary';submit.textContent='Check';form.appendChild(submit);box.appendChild(form);
    const status=document.createElement('p');status.id='lc-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');box.appendChild(status);
    const self=document.createElement('div');self.hidden=true;
    const selfLabel=document.createElement('p');selfLabel.textContent='Compare your response with the model answer. This is self-reflection, not automatic grading.';self.appendChild(selfLabel);
    for(const [value,label] of [['understood','I understand'],['review','I need more practice']]){
      const button=document.createElement('button');button.type='button';button.textContent=label;
      button.addEventListener('click',()=>{
        const data=read(),old=lessonRecord(data,id),key=qid(questions[index],index);
        if(!old||!safeKey(key)||!own(old.questions,key)?.attempts){status.textContent='Unable to save this reflection on this device. Your checked response must be saved first.';return;}
        const entries={...(old.questions||{})};entries[key]={...entries[key],selfRating:value,verifiedCorrect:false};
        data[id]={...old,questions:entries,assessmentId:key,correct:!!old.correct};
        if(!write(data)){status.textContent='Unable to save this reflection on this device. Please try again.';return;}
        status.textContent='Reflection saved locally — not marked as a verified correct answer.';self.hidden=true;
        dispatchEvent(new CustomEvent('kv:lessoncheck',{detail:{lessonId:id,correct:false,selfRated:true,assessmentId:key}}));
      });
      self.appendChild(button);
    }
    box.appendChild(self);
    const nav=document.createElement('div');nav.className='lc-navigation';
    const previous=document.createElement('button');previous.type='button';previous.textContent='Previous';
    const next=document.createElement('button');next.type='button';next.textContent='Next';
    nav.append(previous,next);box.appendChild(nav);
    block.insertBefore(box,details||null);
    function cleanDrafts(old){
      const drafts={};
      stableKeys.forEach((k,i)=>{const d=own(old.drafts,k);if(stable(k)&&validDraft(d,signatures[i]))drafts[k]=d;});
      return drafts;
    }
    function persistResume(saveDraft){
      const key=stableKeys[index];
      const data=read(),old=lessonRecord(data,id);
      if(!old||!stable(key)){status.textContent='Unable to save your place on this device.';return;}
      const drafts=cleanDrafts(old);
      if(saveDraft){if(answer.value)drafts[key]={text:answer.value.slice(0,DRAFT_LIMIT),at:Date.now(),signature:signatures[index]};else delete drafts[key];}
      data[id]={...old,activeAssessmentId:key,drafts};
      if(!write(data))status.textContent='Unable to save your place on this device.';
      else if(status.textContent.startsWith('Unable to save your place'))status.textContent='Your place is saved on this device.';
    }
    answer.addEventListener('input',()=>persistResume(true));
    function render(){
      const q=questions[index],data=read(),stored=lessonRecord(data,id),old=stored||{},prior=own(old.questions,qid(q,index))||{};
      if(prompt)prompt.textContent=question(q);
      if(type)type.textContent=String(q.assessmentType||'practice').replaceAll('_',' ').toUpperCase();
      if(count)count.textContent=String(questions.length)+' canonical assessment records attached to this lesson.';
      if(details){const b=details.querySelector('.answer b'),p=details.querySelector('.answer p');if(b)b.textContent=String(q.correctAnswer);if(p)p.textContent=String(q.explanation||'Review the lesson reasoning.');details.open=false;details.style.display=(assistanceEnabled()||prior.attempts>0)?'':'none';}
      progress.textContent='Question '+(index+1)+' of '+questions.length;
      const drafts=cleanDrafts(old),draft=own(drafts,stableKeys[index]);
      answer.value=draft?draft.text:'';answer.placeholder=Array.isArray(q.options)&&q.options.length?'Type an option letter or answer':'Type your answer';
      answer.setAttribute('aria-label','Answer to question '+(index+1));
      status.textContent=prior.attempts?(prior.verifiedCorrect?'Previously checked correct ✓':'Previous attempt saved; review or try again.'):'Answer this question to see feedback.';
      if(!stored)status.textContent='Unable to read saved practice on this device. Existing data will not be overwritten.';
      else if(old.drafts!==undefined&&JSON.stringify(drafts)!==JSON.stringify(old.drafts)){
        data[id]={...old,drafts};
        if(!write(data))status.textContent='Unable to remove outdated drafts on this device.';
      }
      submit.textContent=openEnded(q)?'Compare answer':'Check';
      self.hidden=true;previous.disabled=index===0;next.disabled=index===questions.length-1;
    }
    form.addEventListener('submit',e=>{
      e.preventDefault();
      const q=questions[index],val=answer.value.trim();if(!val){status.textContent='Please enter an answer first.';return;}
      const isOpen=openEnded(q),correct=!isOpen&&matchesAnswer(q,val);
      const data=read(),old=lessonRecord(data,id),key=qid(q,index);
      if(!old||!safeKey(key)){status.textContent='Unable to save this attempt on this device. Existing data will not be overwritten.';return;}
      const entries={...(old.questions||{})},prior=own(entries,key)||{};
      const attempts=(prior.attempts||0)+1;
      entries[key]={...prior,attempts,verifiedCorrect:correct||!!prior.verifiedCorrect,lastAnswer:val,at:new Date().toISOString()};
      data[id]={...old,questions:entries,assessmentId:key,attempts:(old.attempts||0)+1,correct:!!old.correct||correct,lastAnswer:val,at:new Date().toISOString()};
      const stableKey=stableKeys[index];
      if(stable(stableKey)){const drafts=cleanDrafts(old);delete drafts[stableKey];data[id]={...data[id],activeAssessmentId:stableKey,drafts};}
      const persisted=write(data);
      if(isOpen){status.textContent=persisted?'Model answer available below. Compare it with your response and self-rate.':'Model answer available below. Save your response before self-rating.';self.hidden=!persisted;}
      else status.textContent=correct?'Correct ✓ — nice work.':(attempts>=2?'Not quite — review the guidance below.':'Not quite — try again.');
      if(details&&(correct||isOpen||attempts>=2||assistanceEnabled()))details.style.display='';
      if(!persisted){status.textContent+=' Unable to save this attempt on this device.';return;}
      dispatchEvent(new CustomEvent('kv:lessoncheck',{detail:{lessonId:id,correct,attempts:data[id].attempts,assessmentId:key,mode:isOpen?'self-review':'auto-check'}}));
    });
    previous.addEventListener('click',()=>{if(index>0){index--;render();persistResume(false)}});
    next.addEventListener('click',()=>{if(index<questions.length-1){index++;render();persistResume(false)}});
    render();
  }
  addEventListener('kv:rendered',()=>setTimeout(inject,0));
  addEventListener('kv:assistance',()=>{const block=document.querySelector('.lesson-content .assessment');if(block){const d=block.querySelector('details');if(d&&assistanceEnabled())d.style.display='';}});
  window.KV_LESSON_CHECK_RUNTIME={version:'v2',route:'/lesson/:id',localOnly:true,storageKey:KEY,questionProgression:true};
})();

/* Class 7 Mathematics runtime bootstrap bridge.
   The generic loader is fetched only where Class 7 content can be requested. This preserves
   the global release/performance request budget while keeping Chapters 1+ data-driven. */
(()=>{
  const relevant=()=>/^\/lesson\/math\.cbse7\.ganita-prakash\.(?:p2)?ch\d+\./.test(location.pathname)||['/search','/practice','/practice-arena','/diagnostic'].includes(location.pathname)||new URLSearchParams(location.search).has('release-closure');
  function ensureRuntime(){
    if(!relevant()||window.KV_CLASS7_MATH_RUNTIME||document.querySelector('script[data-class7-math-runtime]'))return;
    const s=document.createElement('script');s.async=false;s.src='/class7-math-runtime-v1.js?v=CBSE7-MATH-RUNTIME-1';s.setAttribute('data-class7-math-runtime','script');document.body.appendChild(s);
  }
  ensureRuntime();addEventListener('popstate',ensureRuntime);addEventListener('kv:rendered',ensureRuntime);
})();

/* Class 7 Social Science runtime bootstrap bridge.
   Same request-budget rule as the Mathematics bridge: the loader is fetched only where Class 7 Social Science can be requested. */
(()=>{
  const relevant=()=>/^\/lesson\/social-science\.cbse7\.exploring-society\./.test(location.pathname)||['/search','/practice','/practice-arena','/diagnostic'].includes(location.pathname)||new URLSearchParams(location.search).has('release-closure');
  function ensureRuntime(){
    if(!relevant()||window.KV_CLASS7_SOCIAL_SCIENCE_RUNTIME||document.querySelector('script[data-class7-social-science-runtime]'))return;
    const s=document.createElement('script');s.async=false;s.src='/class7-social-science-runtime-v1.js?v=CBSE7-SOC-RUNTIME-2';s.setAttribute('data-class7-social-science-runtime','script');document.body.appendChild(s);
  }
  ensureRuntime();addEventListener('popstate',ensureRuntime);addEventListener('kv:rendered',ensureRuntime);
})();
/* Class 8 Social Science runtime bootstrap bridge. Loads the route-deferred runtime on Class 8 Social Science lessons, the Geography/History worlds and search only. */
(()=>{
  const relevant=()=>/^\/lesson\/social-science\.cbse8\.exploring-society\./.test(location.pathname)||['/world/geography','/world/history','/search'].includes(location.pathname);
  function ensureRuntime(){ if(!relevant()||window.KV_CLASS8_SOCIAL_SCIENCE_RUNTIME||document.querySelector('script[data-class8-social-science-runtime]'))return;
    const s=document.createElement('script');s.async=false;s.src='/class8-social-science-runtime-v1.js?v=CBSE8-SOC-RUNTIME-1';s.setAttribute('data-class8-social-science-runtime','script');document.body.appendChild(s); }
  ensureRuntime();addEventListener('popstate',ensureRuntime);addEventListener('kv:rendered',ensureRuntime);
})();
/* Class 8 Mathematics runtime bootstrap bridge.
   Same request-budget rule as the Class 7 bridges: the loader is fetched only on Class 8 Mathematics lesson routes, the Mathematics world and search. */
(()=>{
  const relevant=()=>/^\/lesson\/math\.cbse8\.ganita-prakash\.(?:p2)?ch\d+\./.test(location.pathname)||['/world/mathematics','/search'].includes(location.pathname);
  function ensureRuntime(){
    if(!relevant()||window.KV_CLASS8_MATH_RUNTIME||document.querySelector('script[data-class8-math-runtime]'))return;
    const s=document.createElement('script');s.async=false;s.src='/class8-math-runtime-v1.js?v=CBSE8-MATH-RUNTIME-1';s.setAttribute('data-class8-math-runtime','script');document.body.appendChild(s);
  }
  ensureRuntime();addEventListener('popstate',ensureRuntime);addEventListener('kv:rendered',ensureRuntime);
})();
/* Class 8 Science runtime bootstrap bridge.
   The loader is fetched only on Class 8 Science lesson routes, the Science world and search, so unrelated surfaces keep their request budget. */
(()=>{
  const relevant=()=>/^\/lesson\/science\.cbse8\.curiosity\.ch\d+\./.test(location.pathname)||['/world/science','/search'].includes(location.pathname);
  function ensureRuntime(){
    if(!relevant()||window.KV_CLASS8_SCIENCE_RUNTIME||document.querySelector('script[data-class8-science-runtime]'))return;
    const s=document.createElement('script');s.async=false;s.src='/class8-science-runtime-v1.js?v=CBSE8-SCI-RUNTIME-1';s.setAttribute('data-class8-science-runtime','script');document.body.appendChild(s);
  }
  ensureRuntime();addEventListener('popstate',ensureRuntime);addEventListener('kv:rendered',ensureRuntime);
})();
