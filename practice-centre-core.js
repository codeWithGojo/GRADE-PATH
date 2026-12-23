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

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const safeArray = value => Array.isArray(value) ? value : [];

  function emptyState() {
    return { version:VERSION, attempts:[], bookmarks:[], preferences:{ leaderboardOptIn:false, nickname:"" } };
  }

  function normalizeState(value) {
    if (!value || typeof value !== "object" || value.version !== VERSION) return emptyState();
    const attempts = safeArray(value.attempts).filter(item => item && typeof item.id === "string" && Array.isArray(item.responses))
      .slice(-ATTEMPT_LIMIT).map(item => ({
        id:item.id.slice(0,80), at:Number.isFinite(item.at) ? item.at : Date.now(),
        subject:String(item.subject || "Mixed").slice(0,80), label:String(item.label || "Quick practice").slice(0,80),
        total:clamp(Number(item.total) || item.responses.length,0,100), correct:clamp(Number(item.correct)||0,0,100),
        durationMs:clamp(Number(item.durationMs)||0,0,10_800_000),
        responses:item.responses.slice(0,100).map(response => ({
          questionId:String(response.questionId || "").slice(0,100),
          subject:String(response.subject || item.subject || "General").slice(0,80),
          topic:String(response.topic || "General").slice(0,80),
          correct:response.correct === true, difficulty:clamp(Number(response.difficulty)||2,1,3),
          reasoningType:response.reasoningType === "applied" ? "applied" : "standard"
        }))
      }));
    const seen = new Set();
    const bookmarks = safeArray(value.bookmarks).filter(q => q && typeof q.id === "string" && q.id.length <= 100 && !seen.has(q.id) && (seen.add(q.id), true))
      .slice(0,QUESTION_LIMIT).map(q => ({
        id:q.id, subject:String(q.subject||"").slice(0,80), topic:String(q.topic||"").slice(0,80),
        stem:String(q.stem||"").slice(0,4000), options:safeArray(q.options).map(x=>String(x).slice(0,600)).slice(0,5),
        answer:Number.isInteger(q.answer)?q.answer:-1, explanation:String(q.explanation||"").slice(0,4000),
        difficulty:clamp(Number(q.difficulty)||2,1,3), reasoningType:q.reasoningType==="applied"?"applied":"standard",
        sourceLabel:String(q.sourceLabel||"GradePath original").slice(0,120), reviewLabel:String(q.reviewLabel||"").slice(0,120)
      }));
    const preferences = value.preferences && typeof value.preferences === "object" ? value.preferences : {};
    return { version:VERSION, attempts, bookmarks, preferences:{
      leaderboardOptIn:preferences.leaderboardOptIn===true,
      nickname:String(preferences.nickname||"").trim().slice(0,24)
    }};
  }

  function load(storage) {
    try { return normalizeState(JSON.parse(storage.getItem(STORAGE_KEY) || "null")); }
    catch { return emptyState(); }
  }

  function save(storage, state) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(normalizeState(state))); return true; }
    catch { return false; }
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

  const api={VERSION,STORAGE_KEY,APPLIED_QUESTIONS,emptyState,normalizeState,load,save,buildSet,grade,summarize,weakAreas,recordAttempt,questionSnapshot};
  if(typeof module!=="undefined"&&module.exports) module.exports=api;
  else root.GradePathPracticeCore=api;
})(globalThis);
