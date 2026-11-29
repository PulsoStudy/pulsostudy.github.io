const MAX_QUESTIONS = 40;
const levels = ['easy', 'medium', 'hard', 'exam'];
const levelOrder = {
  easy: ['easy', 'medium', 'hard', 'exam'],
  medium: ['medium', 'hard', 'exam', 'easy'],
  hard: ['hard', 'exam', 'medium', 'easy'],
  exam: ['exam', 'hard', 'medium', 'easy']
};

function shuffled(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function asSet(value) {
  return value instanceof Set ? value : new Set(Array.isArray(value) ? value : []);
}

function uniqueQuestions(pool) {
  const byId = [...new Map(pool.filter(Boolean).map(question => [question.id, question])).values()];
  const seenTexts = new Set();
  return byId.filter(question => {
    const text = String(question.text || '').trim().toLocaleLowerCase('es');
    if (!text || seenTexts.has(text)) return false;
    seenTexts.add(text);
    return true;
  });
}

function prioritize(items, priorityIds, seenIds, random) {
  const urgent = [];
  const newMaterial = [];
  const practiced = [];
  for (const item of items) {
    if (priorityIds.has(item.id)) urgent.push(item);
    else if (!seenIds.has(item.id)) newMaterial.push(item);
    else practiced.push(item);
  }
  return [
    ...shuffled(urgent, random),
    ...shuffled(newMaterial, random),
    ...shuffled(practiced, random)
  ];
}

function interleave(groups) {
  const queues = groups.map(group => [...group]);
  const result = [];
  while (queues.some(queue => queue.length)) {
    for (const queue of queues) {
      if (queue.length) result.push(queue.shift());
    }
  }
  return result;
}

function adaptiveOrder(scoped, priorityIds, seenIds, random) {
  const buckets = [[], [], []];
  for (const question of scoped) {
    if (priorityIds.has(question.id)) buckets[0].push(question);
    else if (!seenIds.has(question.id)) buckets[1].push(question);
    else buckets[2].push(question);
  }
  return buckets.flatMap(bucket => interleave(
    levels.map(level => shuffled(bucket.filter(question => question.difficulty === level), random))
  ));
}

function reshuffleOptions(question, random) {
  const choices = shuffled(
    question.options.map((option, originalIndex) => ({ option, originalIndex })),
    random
  );
  return {
    ...question,
    options: choices.map(choice => choice.option),
    ...(question.rationales ? {rationales:choices.map(choice => question.rationales[choice.originalIndex])} : {}),
    answer: choices.findIndex(choice => choice.originalIndex === question.answer)
  };
}

export function buildAdaptiveQuestionSet(
  pool,
  count,
  { module = 'all', difficulty = 'all', priorityIds = [], seenIds = [] } = {},
  random = Math.random
) {
  if (!Array.isArray(pool) || !pool.length || count < 1) return [];
  const priority = asSet(priorityIds);
  const seen = asSet(seenIds);
  const unique = uniqueQuestions(pool);
  const scoped = module === 'all' ? unique : unique.filter(question => question.module === module);
  const requested = Math.min(Math.max(1, Number(count) || 1), MAX_QUESTIONS, scoped.length);

  const ordered = difficulty === 'all'
    ? adaptiveOrder(scoped, priority, seen, random)
    : (levelOrder[difficulty] || levelOrder.medium).flatMap(level =>
        prioritize(scoped.filter(question => question.difficulty === level), priority, seen, random)
      );

  return ordered.slice(0, requested).map(question => reshuffleOptions(question, random));
}

export const buildQuestionSet = (pool, count, random = Math.random) =>
  buildAdaptiveQuestionSet(pool, count, {}, random);

export function describeQuestionMix(questions) {
  return levels.reduce((mix, level) => {
    mix[level] = questions.filter(question => question.difficulty === level).length;
    return mix;
  }, {});
}

export function updateStreak(current, best, correct) {
  const next = correct ? Math.max(0, current) + 1 : 0;
  return { current: next, best: Math.max(Math.max(0, best), next) };
}

export function calculateMastery({ correct = 0, total = 0, seen = 0, target = 40 } = {}) {
  if (total <= 0 || target <= 0) return 0;
  const accuracy = Math.max(0, Math.min(1, correct / total));
  const coverage = Math.max(0, Math.min(1, seen / target));
  return Math.round(accuracy * coverage * 100);
}

export function scheduleCard(previous = {}, rating, now = Date.now()) {
  const oldInterval = Number(previous.interval) || 0;
  let interval;
  if (rating === 'again') interval = 1 / 1440;
  else if (rating === 'hard') interval = Math.max(1, Math.round(oldInterval * 1.5) || 1);
  else if (rating === 'good') interval = Math.max(3, Math.round(oldInterval * 2.3) || 3);
  else interval = Math.max(7, Math.round(oldInterval * 3) || 7);

  return {
    interval,
    repetitions: rating === 'again' ? 0 : (Number(previous.repetitions) || 0) + 1,
    lapses: (Number(previous.lapses) || 0) + (rating === 'again' ? 1 : 0),
    due: now + interval * 86400000,
    lastRating: rating,
    reviewedAt: now
  };
}
