/* GradePath Self-Practice Centre: local-first progress, quick-set selection and applied-reasoning starters. */
(function (root) {
  "use strict";

  const VERSION = 1;
  const STORAGE_KEY = "gradepath-practice-centre-v1";
  const QUESTION_LIMIT = 1000;
  const ATTEMPT_LIMIT = 500;

  /* These are original GradePath practice prompts, not licensed or official past questions.
     They remain visibly marked as awaiting teacher review until the content team approves them. */
  const APPLIED_QUESTIONS = [
    { id:"AR-MATH-01", subject:"Mathematics", topic:"Percentages", difficulty:2, stem:"A shop buys a school bag for ₦8,000 and adds 25% to the cost price. What is the selling price?", options:["₦8,250","₦9,000","₦10,000","₦12,000"], answer:2, explanation:"25% of ₦8,000 is ₦2,000. Add the markup to the cost price: ₦8,000 + ₦2,000 = ₦10,000." },
    { id:"AR-MATH-02", subject:"Mathematics", topic:"Ratio and proportion", difficulty:2, stem:"A recipe uses 3 cups of rice for 5 people. At the same rate, how many cups are needed for 20 people?", options:["8 cups","10 cups","12 cups","15 cups"], answer:2, explanation:"Twenty people is four times five people. Multiply the rice by four: 3 × 4 = 12 cups." },
    { id:"AR-MATH-03", subject:"Mathematics", topic:"Rates", difficulty:2, stem:"A delivery rider travels 36 km in 1.5 hours at a steady average speed. How far would the rider travel in 2.5 hours at the same speed?", options:["48 km","54 km","60 km","72 km"], answer:2, explanation:"The speed is 36 ÷ 1.5 = 24 km/h. In 2.5 hours the distance is 24 × 2.5 = 60 km." },
    { id:"AR-MATH-04", subject:"Mathematics", topic:"Statistics", difficulty:3, stem:"A student scores 60, 70 and 80 in three tests. What score is needed in a fourth test to make the mean 75?", options:["80","85","90","95"], answer:2, explanation:"A mean of 75 across four tests requires 4 × 75 = 300 total marks. The first three total 210, so the fourth score must be 300 − 210 = 90." },
    { id:"AR-PHY-01", subject:"Physics", topic:"Current electricity", difficulty:2, stem:"A 12 V battery is connected to a 6 Ω lamp. Assuming the lamp behaves ohmically, what current flows?", options:["0.5 A","2 A","6 A","72 A"], answer:1, explanation:"Ohm’s law gives I = V ÷ R = 12 ÷ 6 = 2 A." },
    { id:"AR-PHY-02", subject:"Physics", topic:"Motion", difficulty:2, stem:"A bus covers 150 km in 3 hours. It then covers another 120 km in 2 hours. What is its average speed for the whole journey?", options:["45 km/h","50 km/h","54 km/h","60 km/h"], answer:2, explanation:"Total distance is 150 + 120 = 270 km. Total time is 3 + 2 = 5 hours. Average speed is 270 ÷ 5 = 54 km/h." },
    { id:"AR-CHEM-01", subject:"Chemistry", topic:"Concentration", difficulty:2, stem:"A student dissolves 5 g of salt to make 100 g of solution. What is the percentage by mass of salt in the solution?", options:["2%","5%","10%","20%"], answer:1, explanation:"Percentage by mass = (mass of solute ÷ mass of solution) × 100 = (5 ÷ 100) × 100 = 5%." },
    { id:"AR-BIO-01", subject:"Biology", topic:"Ecology", difficulty:2, stem:"After heavy pesticide use, the number of insects in a field falls sharply. Which immediate effect is most likely for insect-eating birds in that field?", options:["More food becomes available","Their food supply decreases","They all become producers","The soil stops containing minerals"], answer:1, explanation:"Insect-eating birds depend on insects for food. A sharp fall in insect numbers reduces the food available to those birds." },
    { id:"AR-ENG-01", subject:"Use of English", topic:"Comprehension and inference", difficulty:2, stem:"A report says: “Although the road was shorter, the driver chose the longer route because it was well lit.” What can be inferred about the driver's priority?", options:["Saving fuel at all costs","Choosing the route that felt safer","Avoiding every traffic light","Arriving before sunrise"], answer:1, explanation:"The contrast introduced by “although” shows that the driver accepted a longer journey in favour of better lighting and perceived safety." },
    { id:"AR-ECON-01", subject:"Economics", topic:"Demand", difficulty:2, stem:"The price of a particular brand of bottled water falls while consumers' incomes and other factors remain unchanged. According to the law of demand, what normally happens?", options:["Quantity demanded rises","Quantity demanded falls","Supply becomes zero","Demand must disappear"], answer:0, explanation:"The law of demand states that, other things being equal, a lower price is associated with a higher quantity demanded." },
    { id:"AR-GEO-01", subject:"Geography", topic:"Map scales", difficulty:2, stem:"A map has a scale of 1:50,000. Two places are 4 cm apart on the map. What is their ground distance?", options:["200 m","1 km","2 km","20 km"], answer:2, explanation:"The ground distance is 4 × 50,000 = 200,000 cm. Since 100,000 cm equals 1 km, the distance is 2 km." },
    { id:"AR-ICT-01", subject:"Computer Studies", topic:"Digital safety", difficulty:2, stem:"A student receives an unexpected message asking them to sign in through a shortened link to “keep their school account active”. What is the safest first action?", options:["Open the link and enter the password","Forward the link to classmates","Avoid the link and check through the school's official channel","Reply with the password to confirm ownership"], answer:2, explanation:"Unexpected urgent sign-in links can be phishing attempts. Do not open them or share credentials; verify the request through a known official school channel." },
    { id:"AR-AGRIC-01", subject:"Agricultural Science", topic:"Soil conservation", difficulty:2, stem:"A farmer notices that heavy rain is washing topsoil off a sloping field. Which action would best reduce the surface flow of water?", options:["Remove all vegetation","Plough straight down the slope","Plant cover crops and use contour ridges","Leave the soil bare between seasons"], answer:2, explanation:"Cover crops protect the soil surface, while contour ridges slow runoff across a slope and reduce erosion." },
    { id:"AR-GOV-01", subject:"Government", topic:"Civic participation", difficulty:2, stem:"Residents disagree about where a community borehole should be built. Which process best supports a fair decision?", options:["Let one resident decide privately","Hold an inclusive meeting and compare the needs of each area","Choose the loudest group's proposal","Cancel the project without discussion"], answer:1, explanation:"An inclusive consultation lets affected residents present evidence and compare needs before a transparent decision is made." },
    { id:"AR-BIO-02", subject:"Biology", topic:"Human physiology", difficulty:3, stem:"On a very hot day, a runner sweats heavily during exercise. Which response helps the body lose heat?", options:["Sweat evaporates from the skin","Blood stops circulating near the skin","The body produces less urine only","Muscles stop releasing energy"], answer:0, explanation:"Evaporation of sweat takes heat energy from the skin, helping cool the body. Blood flow to the skin can also increase, but the direct cooling mechanism listed here is evaporation." },
    { id:"AR-CHEM-02", subject:"Chemistry", topic:"Acids and bases", difficulty:2, stem:"A farmer tests an acidic soil sample and applies agricultural lime following an appropriate soil test. What is the main chemical purpose of the lime?", options:["To make the soil more acidic","To neutralise some of the acidity","To remove all water from the soil","To turn every nutrient into gas"], answer:1, explanation:"Agricultural lime contains basic compounds such as calcium carbonate that neutralise soil acidity and can raise soil pH." }
  ].map(item => ({
    ...item, exam:"", type:"objective", reasoningType:"applied",
    review:{ status:"draft" }, source:{ kind:"original" }
  }));

  const MODES = ["set","weak","bookmarks","mistakes","retry"];
  const IDLE = 7 * 86_400_000;           // an untimed session closes after a week without activity
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const safeArray = value => Array.isArray(value) ? value : [];

  function emptyState() {
    return { version:VERSION, attempts:[], bookmarks:[], mistakes:[], session:null, pending:{ bookmarks:{}, reviews:{} }, preferences:{ leaderboardOptIn:false, nickname:"" } };
  }

  function normalizeState(value) {
    if (!value || typeof value !== "object" || value.version !== VERSION) return emptyState();
    const attempts = safeArray(value.attempts).filter(item => item && typeof item.id === "string" && Array.isArray(item.responses))
      .slice(-ATTEMPT_LIMIT).map(item => ({
        id:item.id.slice(0,80), at:Number.isFinite(item.at) ? item.at : Date.now(),
        mode:MODES.includes(item.mode) ? item.mode : "set", synced:item.synced===true, server:item.server===true, skipped:item.skipped===true,
        subject:String(item.subject || "Mixed").slice(0,80), label:String(item.label || "Quick practice").slice(0,120),
        total:clamp(Number(item.total) || item.responses.length,0,100), correct:clamp(Number(item.correct)||0,0,100),
        durationMs:clamp(Number(item.durationMs)||0,0,10_800_000),
        responses:item.responses.slice(0,100).map(response => ({
          questionId:String(response.questionId || "").slice(0,100),
          subject:String(response.subject || item.subject || "General").slice(0,80),
          topic:String(response.topic || "General").slice(0,80),
          given:Number.isInteger(response.given) ? response.given : null,
          correct:response.correct === true, difficulty:clamp(Number(response.difficulty)||2,1,3),
          reasoningType:response.reasoningType === "applied" ? "applied" : "standard"
        }))
      }));
    const seen = new Set();
    const bookmarks = safeArray(value.bookmarks).filter(q => q && typeof q.id === "string" && q.id.length <= 100 && !seen.has(q.id) && (seen.add(q.id), true))
      .slice(0,QUESTION_LIMIT).map(q => ({
        id:q.id, at:Number.isFinite(q.at)?q.at:0, subject:String(q.subject||"").slice(0,80), topic:String(q.topic||"").slice(0,80),
        stem:String(q.stem||"").slice(0,4000), options:safeArray(q.options).map(x=>String(x).slice(0,600)).slice(0,5),
        answer:Number.isInteger(q.answer)?q.answer:-1, explanation:String(q.explanation||"").slice(0,4000),
        difficulty:clamp(Number(q.difficulty)||2,1,3), reasoningType:q.reasoningType==="applied"?"applied":"standard",
        sourceLabel:String(q.sourceLabel||"GradePath original").slice(0,120), reviewLabel:String(q.reviewLabel||"").slice(0,120)
      }));
    const preferences = value.preferences && typeof value.preferences === "object" ? value.preferences : {};
    const missed = new Set();
    const mistakes = safeArray(value.mistakes).filter(m => m && typeof m.id === "string" && m.id.length <= 100 && !missed.has(m.id) && (missed.add(m.id), true))
      .slice(0,QUESTION_LIMIT).map(m => ({ id:m.id, given:Number.isInteger(m.given)?m.given:null, times:clamp(Math.floor(Number(m.times))||1,1,10_000),
        firstAt:Number(m.firstAt)||0, at:Number(m.at)||0, understood:m.understood===true, reviewedAt:Number(m.reviewedAt)||0 }));
    const waiting = source => Object.fromEntries(Object.entries(source && typeof source === "object" ? source : {}).filter(([,on]) => typeof on === "boolean").slice(0,300));
    return { version:VERSION, attempts, bookmarks, mistakes, session:normalizeSession(value.session),
      pending:{ bookmarks:waiting(value.pending?.bookmarks), reviews:waiting(value.pending?.reviews) }, preferences:{
      leaderboardOptIn:preferences.leaderboardOptIn===true,
      nickname:String(preferences.nickname||"").trim().slice(0,24)
    }};
  }

  /* A signed-in student's practice is kept apart from this device's own, because phones and laptops are shared. */
  const keyFor = owner => owner ? STORAGE_KEY + ":" + owner : STORAGE_KEY;

  function load(storage, owner = "") {
    try { return normalizeState(JSON.parse(storage.getItem(keyFor(owner)) || "null")); }
    catch { return emptyState(); }
  }

  /* When the browser's storage is full, older attempts already saved to the account are dropped first. */
  function save(storage, state, owner = "") {
    const next = normalizeState(state);
    const write = value => { try { storage.setItem(keyFor(owner), JSON.stringify(value)); return true; } catch { return false; } };
    if (write(next)) return true;
    const recent = new Set(next.attempts.slice(-50).map(a => a.id));
    return write({ ...next, attempts:next.attempts.filter(a => !a.synced || recent.has(a.id)) });
  }

  function buildSet(questions, { subject="", topic="", count=10, difficulty="mixed", reasoningType="all", seed=1 } = {}) {
    const filtered = safeArray(questions).filter(q =>
      q && q.type === "objective" && q.review?.status !== "retired" &&
      (!subject || q.subject === subject) && (!topic || q.topic === topic) &&
      (difficulty === "mixed" || Number(q.difficulty) === ({easy:1,medium:2,hard:3}[difficulty] || 0)) &&
      (reasoningType === "all" || q.reasoningType === reasoningType)
    );
    let a = (Number(seed) >>> 0) || 1;
    const random = () => { a = (a + 0x6D2B79F5) >>> 0; let t=Math.imul(a ^ (a>>>15),1|a); t=(t+Math.imul(t ^ (t>>>7),61|t)) ^ t; return ((t ^ (t>>>14))>>>0)/4294967296; };
    const pool = filtered.slice();
    for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
    return { questions:pool.slice(0,clamp(Number(count)||10,1,100)), available:filtered.length };
  }

  function grade(questions, answers) {
    const responses = safeArray(questions).map(q => {
      const given = answers && Object.hasOwn(answers,q.id) ? answers[q.id] : null;
      return { questionId:q.id, subject:q.subject||"General", topic:q.topic||"General",
        correct:Number.isInteger(given) && given===q.answer, difficulty:clamp(Number(q.difficulty)||2,1,3),
        reasoningType:q.reasoningType==="applied"?"applied":"standard", given:Number.isInteger(given)?given:null,
        answer:q.answer, explanation:q.explanation||"" };
    });
    const correct = responses.filter(item=>item.correct).length;
    return { total:responses.length, correct, accuracy:responses.length?Math.round(correct/responses.length*100):0, responses };
  }

  function summarize(attempts) {
    const all=safeArray(attempts).flatMap(a=>safeArray(a.responses));
    const correct=all.filter(r=>r.correct).length;
    const subjects=new Set(all.map(r=>r.subject));
    return { attempts:safeArray(attempts).length, questions:all.length, correct,
      accuracy:all.length?Math.round(correct/all.length*100):0, subjects:subjects.size };
  }

  function weakAreas(attempts,{minimum=3,threshold=0.65}={}) {
    const groups=new Map();
    for(const response of safeArray(attempts).flatMap(a=>safeArray(a.responses))){
      const key=String(response.subject||"General")+"|||"+String(response.topic||"General");
      const item=groups.get(key)||{subject:response.subject||"General",topic:response.topic||"General",total:0,correct:0};
      item.total+=1;if(response.correct)item.correct+=1;groups.set(key,item);
    }
    return [...groups.values()].map(item=>({...item,accuracy:Math.round(item.correct/item.total*100)}))
      .filter(item=>item.total>=minimum&&item.accuracy<threshold*100)
      .sort((a,b)=>a.accuracy-b.accuracy||b.total-a.total);
  }

  function recordAttempt(state, attempt) {
    const next=normalizeState(state);
    if(next.attempts.length>=ATTEMPT_LIMIT){const old=next.attempts.findIndex(item=>item.synced);if(old>=0)next.attempts.splice(old,1);}
    if(!attempt||!Array.isArray(attempt.responses)||!attempt.responses.length) return next;
    if(next.attempts.some(item=>item.id===attempt.id)) return next;
    next.attempts.push(attempt);
    return normalizeState(next);
  }

  function questionSnapshot(q, bank) {
    return { id:q.id, subject:q.subject, topic:q.topic, stem:q.stem, options:q.options, answer:q.answer,
      explanation:q.explanation, difficulty:q.difficulty, reasoningType:q.reasoningType==="applied"?"applied":"standard",
      sourceLabel:bank.sourceLabel(q.source), reviewLabel:bank.reviewLabel(q.review) };
  }

  /* ---------- question bank shared by the browser and the server ---------- */

  function bankQuestions(content, Bank) {
    const applied=new Set(APPLIED_QUESTIONS.map(q=>q.id));
    return [...content.questions,...APPLIED_QUESTIONS]
      .map(q=>Bank.normalizeQuestion({...q,passage:content.passages?.[q.passageId]?.text}))
      .filter(q=>q.type==="objective"&&q.review.status!=="retired"&&!Bank.validateQuestion(q).length)
      .map(q=>applied.has(q.id)?{...q,reasoningType:"applied"}:q);
  }

  /* ---------- a practice session ---------- */

  function normalizeSession(value) {
    if(!value||typeof value!=="object"||typeof value.id!=="string"||!value.id) return null;
    const questionIds=[...new Set(safeArray(value.questionIds).filter(id=>typeof id==="string"&&id.length<=100))].slice(0,100);
    if(!questionIds.length||!Number.isFinite(value.startedAt)) return null;
    const answers={};
    for(const id of questionIds) if(value.answers&&Object.hasOwn(value.answers,id)&&Number.isInteger(value.answers[id])&&value.answers[id]>=0) answers[id]=value.answers[id];
    return { id:value.id.slice(0,64), server:value.server===true, mode:MODES.includes(value.mode)?value.mode:"set", label:String(value.label||"Practice").slice(0,120),
      subject:String(value.subject||"").slice(0,80), topic:String(value.topic||"").slice(0,80), questionIds, answers,
      current:clamp(Math.floor(Number(value.current))||0,0,questionIds.length-1), startedAt:value.startedAt,
      endsAt:Number.isFinite(value.endsAt)?value.endsAt:null, updatedAt:Number.isFinite(value.updatedAt)?value.updatedAt:value.startedAt };
  }

  function createSession({ id, mode="set", label="", subject="", topic="", questionIds, seconds=0, at=Date.now(), server=false }) {
    return normalizeSession({ id, mode, label, subject, topic, questionIds, server, answers:{}, current:0, startedAt:at, endsAt:seconds>0?at+seconds*1000:null, updatedAt:at });
  }

  /* "active", "timeup" (mark the saved answers now) or "expired" (close it: it must not resume). */
  function sessionStatus(session, at=Date.now()) {
    if(!session) return "none";
    if(session.endsAt!==null) return at<session.endsAt?"active":"timeup";
    return at-session.updatedAt>IDLE?"expired":"active";
  }

  function answerSession(session, questionId, option, at=Date.now()) {
    if(sessionStatus(session,at)!=="active"||!session.questionIds.includes(questionId)) return session;
    const answers={...session.answers};
    if(option===null) delete answers[questionId]; else if(Number.isInteger(option)&&option>=0) answers[questionId]=option;
    return { ...session, answers, updatedAt:at };
  }
  const moveSession = (session, index, at=Date.now()) => ({ ...session, current:clamp(index,0,session.questionIds.length-1), updatedAt:at });

  function mistakesAfter(mistakes, attempt) {
    const byId=new Map(mistakes.map(m=>[m.id,{...m}]));
    for(const r of attempt.responses) {
      if(r.correct||r.given===null||r.given===undefined) continue;
      const m=byId.get(r.questionId)||{ id:r.questionId, given:r.given, times:0, firstAt:attempt.at, at:0, understood:false, reviewedAt:0 };
      m.times+=1; if(attempt.at>=m.at){m.at=attempt.at;m.given=r.given;} if(attempt.at>m.reviewedAt) m.understood=false;
      byId.set(m.id,m);
    }
    return [...byId.values()].sort((a,b)=>b.at-a.at);
  }

  /* Marks a session once. A second call for the same session changes nothing and returns the first result. */
  function finishSession(state, session, questions, at=Date.now()) {
    const existing=state.attempts.find(item=>item.id===session.id);
    if(existing) return { state:{...state,session:state.session?.id===session.id?null:state.session}, attempt:existing };
    const byId=new Map(questions.map(q=>[q.id,q]));
    const set=session.questionIds.map(id=>byId.get(id)).filter(Boolean);
    if(!set.length) return { state:{...state,session:null}, attempt:null };
    const end=session.endsAt===null?at:Math.min(at,session.endsAt), graded=grade(set,session.answers);
    const attempt={ id:session.id, mode:session.mode, at:end, label:session.label, subject:session.subject||(new Set(set.map(q=>q.subject)).size===1?set[0].subject:"Mixed"), synced:false,
      total:graded.total, correct:graded.correct, durationMs:Math.max(0,end-session.startedAt), responses:graded.responses.map(({answer,explanation,...r})=>r) };
    const next=recordAttempt(state,attempt);
    return { state:{ ...next, mistakes:mistakesAfter(next.mistakes,attempt), session:next.session?.id===session.id?null:next.session }, attempt:next.attempts.find(a=>a.id===attempt.id) };
  }

  /* ---------- bookmarks and the mistake notebook ---------- */

  function setBookmark(state, question, on, at=Date.now()) {
    const bookmarks=state.bookmarks.filter(q=>q.id!==question.id);
    if(on) bookmarks.unshift({...question,at});
    return { ...state, bookmarks, pending:{...state.pending,bookmarks:{...state.pending.bookmarks,[question.id]:on}} };
  }
  function setUnderstood(state, id, understood, at=Date.now()) {
    return { ...state, mistakes:state.mistakes.map(m=>m.id===id?{...m,understood,reviewedAt:understood?at:0}:m), pending:{...state.pending,reviews:{...state.pending.reviews,[id]:understood}} };
  }

  /* ---------- keeping devices in step ---------- */

  function outbox(state) {
    const toList=(map,name)=>Object.entries(map).map(([id,on])=>({id,[name]:on}));
    return { attempts:state.attempts.filter(a=>!a.synced&&!a.skipped&&!a.server).slice(0,50).map(a=>({ id:a.id, mode:a.mode, label:a.label, at:a.at, durationMs:a.durationMs, answers:a.responses.map(r=>[r.questionId,r.given]) })),
      bookmarks:toList(state.pending.bookmarks,"on"), reviews:toList(state.pending.reviews,"understood") };
  }
  const outboxSize = box => box.attempts.length+box.bookmarks.length+box.reviews.length;

  /* The account is the record of truth. Anything changed here while the request was away is kept and sent next time. */
  function mergeServer(state, remote, { sent=null, resolve=()=>null }={}) {
    const skipped=new Set(safeArray(remote.skipped)), local=state.attempts, theirs=new Map(safeArray(remote.attempts).map(a=>[a.id,{...a,synced:true}]));
    const sentIds=new Set(safeArray(sent?.attempts).map(a=>a.id));
    const attempts=[...theirs.values(),...local.filter(a=>!theirs.has(a.id)).map(a=>skipped.has(a.id)?{...a,skipped:true}:sentIds.has(a.id)?{...a,synced:true}:a)].sort((a,b)=>a.at-b.at);
    const left=(map,list,name)=>{const out={...map};for(const item of safeArray(list)) if(out[item.id]===item[name]) delete out[item.id];return out;};
    const pending={ bookmarks:left(state.pending.bookmarks,sent?.bookmarks,"on"), reviews:left(state.pending.reviews,sent?.reviews,"understood") };
    const known=new Map(state.bookmarks.map(q=>[q.id,q]));
    let bookmarks=safeArray(remote.bookmarks).map(b=>({...(resolve(b.id)||known.get(b.id)||{id:b.id}),at:b.at}));
    /* A question only this device has can't be bookmarked on the account, so it stays here. */
    bookmarks=[...bookmarks,...state.bookmarks.filter(q=>!bookmarks.some(b=>b.id===q.id)&&(pending.bookmarks[q.id]===true||!resolve(q.id)))].filter(q=>pending.bookmarks[q.id]!==false);
    const here=new Set(attempts.filter(a=>!a.synced).flatMap(a=>a.responses.map(r=>r.questionId)));
    const remoteMistakes=safeArray(remote.mistakes);
    const mistakes=[...remoteMistakes,...state.mistakes.filter(m=>here.has(m.id)&&!remoteMistakes.some(r=>r.id===m.id))].map(m=>Object.hasOwn(pending.reviews,m.id)?{...m,understood:pending.reviews[m.id]}:m).sort((a,b)=>b.at-a.at);
    return normalizeState({ ...state, attempts, bookmarks, mistakes, pending });
  }

  /* Adds one device's practice to another state (used when a student chooses to add this device's work to an account). */
  function combine(state, other) {
    let next=normalizeState(state);
    for(const a of other.attempts) if(!next.attempts.some(x=>x.id===a.id)) { next=recordAttempt(next,{...a,synced:false,skipped:false}); next={...next,mistakes:mistakesAfter(next.mistakes,a)}; }
    for(const q of other.bookmarks) if(!next.bookmarks.some(x=>x.id===q.id)) next=setBookmark(next,q,true,q.at||Date.now());
    for(const m of other.mistakes) if(m.understood) next=setUnderstood(next,m.id,true,m.reviewedAt||Date.now());
    return next;
  }

  /* ---------- performance ---------- */

  function groupBy(attempts, key) {
    const groups=new Map();
    for(const r of attempts.flatMap(a=>a.responses)) {
      const id=key(r), g=groups.get(id)||{subject:r.subject,topic:r.topic,total:0,correct:0};
      g.total++; if(r.correct) g.correct++; groups.set(id,g);
    }
    return [...groups.values()].map(g=>({...g,accuracy:Math.round(g.correct/g.total*100)}));
  }
  const localDay = at => { const d=new Date(at); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); };

  /* Everything here is counted from finished attempts. A figure without enough answers behind it is null. */
  function performance(attempts, { at=Date.now(), days=14, minimum=5 }={}) {
    const list=[...safeArray(attempts)].sort((a,b)=>a.at-b.at), mean=set=>Math.round(set.reduce((n,a)=>n+a.correct/a.total*100,0)/set.length);
    const subjects=groupBy(list,r=>r.subject).sort((a,b)=>b.total-a.total||a.subject.localeCompare(b.subject));
    const topics=groupBy(list,r=>r.subject+"|||"+r.topic).sort((a,b)=>b.total-a.total||a.topic.localeCompare(b.topic));
    const judged=subjects.filter(s=>s.total>=minimum).sort((a,b)=>b.accuracy-a.accuracy||b.total-a.total);
    const differs=judged.length>1&&judged[0].accuracy!==judged.at(-1).accuracy;
    const half=Math.min(5,Math.floor(list.length/2)), activity=[];
    for(let i=days-1;i>=0;i--) { const d=new Date(at); d.setDate(d.getDate()-i); activity.push({day:localDay(d.getTime()),questions:0,sets:0}); }
    const byDay=new Map(activity.map(d=>[d.day,d]));
    for(const a of list) { const d=byDay.get(localDay(a.at)); if(d) { d.sets++; d.questions+=a.responses.filter(r=>r.given!==null).length; } }
    return { ...summarize(list), answered:list.reduce((n,a)=>n+a.responses.filter(r=>r.given!==null).length,0), average:list.length?mean(list):null, subjectList:subjects, topicList:topics,
      strongest:differs?judged[0]:null, weakest:differs?judged.at(-1):null,
      improvement:half>=2?{ recent:mean(list.slice(-half)), before:mean(list.slice(-2*half,-half)), sets:half }:null, activity, recent:list.slice(-10).reverse() };
  }

  const api={VERSION,MODES,IDLE,bankQuestions,normalizeSession,createSession,sessionStatus,answerSession,moveSession,finishSession,mistakesAfter,setBookmark,setUnderstood,outbox,outboxSize,mergeServer,combine,performance,localDay,keyFor,STORAGE_KEY,APPLIED_QUESTIONS,emptyState,normalizeState,load,save,buildSet,grade,summarize,weakAreas,recordAttempt,questionSnapshot};
  if(typeof module!=="undefined"&&module.exports) module.exports=api;
  else root.GradePathPracticeCore=api;
})(globalThis);
