import {buildAdaptiveQuestionSet,buildQuestionSet} from './quiz-engine.js?v=17';
import {identifyConcept} from './study-cases.js?v=17';

const studyLengths = new Set([5,10,20]);
const scope = (pool, module) => pool.filter(question => module === 'all' || question.module === module);
const sameSource = (a,b) => a.sourcePages?.some(page => b.sourcePages?.includes(page));
const promptKey = question => question.text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');

export function selectReviewCases(questions, cases, mistakeCounts, seen, limit = 40) {
  if (limit <= 0) return [];
  const used = new Set(seen);
  const usedPrompts = new Set(questions.filter(q=>used.has(q.id)).map(promptKey));
  const errors = questions.filter(question => mistakeCounts[question.id] > 0)
    .sort((a,b) => mistakeCounts[b.id]-mistakeCounts[a.id]);
  const selected = [];
  for (const original of errors) {
    const concept = identifyConcept(original);
    const alternative = cases.find(candidate => candidate.module === original.module &&
      candidate.id !== original.id && !used.has(candidate.id) && !usedPrompts.has(promptKey(candidate)) &&
      (concept ? identifyConcept(candidate) === concept : sameSource(original,candidate)));
    if (!alternative) continue;
    used.add(alternative.id);
    usedPrompts.add(promptKey(alternative));
    selected.push({...alternative,reviewOf:original.id});
    if (selected.length >= limit) break;
  }
  return selected;
}

export function examPool(cases, module = 'all') {
  const prompts = new Set(), ids = new Set();
  return scope(cases,module).filter(question => {
    if (!question.sourcePages?.length || question.rationales?.length !== 4) return false;
    const key = promptKey(question);
    if (prompts.has(key) || ids.has(question.id)) return false;
    prompts.add(key);
    ids.add(question.id);
    return true;
  });
}

export function selectExamQuestions(cases,module,count,seen = [],random = Math.random) {
  const viewed = new Set(seen);
  const eligible = examPool(cases,module);
  const exam = {difficulty:'exam'};
  const fresh = buildAdaptiveQuestionSet(eligible.filter(q => !viewed.has(q.id)),count,exam,random);
  const practiced = buildAdaptiveQuestionSet(eligible.filter(q => viewed.has(q.id)),count-fresh.length,exam,random);
  return [...fresh,...practiced].slice(0,Math.min(40,count));
}

export function makeStudyPlan({minutes,module='all',questions,reviewQuestions=questions,cases,due,mistakes,seen}) {
  const duration = studyLengths.has(minutes) ? minutes : 10;
  let availableSeconds = duration * 60;
  const viewed = new Set(seen);
  const pool = scope(questions,module);
  const possibleCases = selectReviewCases(scope(reviewQuestions,module),scope(cases,module),mistakes,seen);
  const caseCount = Math.min(possibleCases.length,Math.max(1,Math.floor(availableSeconds*.4/60)));
  const review = possibleCases.slice(0,caseCount);
  availableSeconds -= review.length * 60;

  const caseIds = new Set(review.flatMap(q => [q.id,q.reviewOf]));
  const casePrompts = new Set(review.map(promptKey));
  const freshPool = pool.filter(q => !viewed.has(q.id) && !caseIds.has(q.id) && !casePrompts.has(promptKey(q)));
  const cardBudget = freshPool.length ? Math.floor(availableSeconds*.55) : availableSeconds;
  const cards = scope(due,module).filter(q => !caseIds.has(q.id) && !casePrompts.has(promptKey(q))).slice(0,Math.floor(cardBudget/25));
  availableSeconds -= cards.length * 25;

  const cardPrompts = new Set(cards.map(promptKey));
  const fresh = buildQuestionSet(freshPool.filter(q=>!cardPrompts.has(promptKey(q))),Math.floor(availableSeconds/45));
  availableSeconds -= fresh.length * 45;
  const steps = [
    {kind:'cases',items:review,seconds:review.length*60},
    {kind:'cards',items:cards,seconds:cards.length*25},
    {kind:'fresh',items:fresh,seconds:fresh.length*45}
  ].filter(step => step.items.length);
  return {minutes:duration,module,steps,estimate:duration*60-availableSeconds};
}

export function scoreExam(questions, selections) {
  return questions.map((question,index) => {
    const selected = selections[index];
    return {id:question.id,module:question.module,selected,correct:selected===question.answer};
  });
}
