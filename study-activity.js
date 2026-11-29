const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function localStudyDate(value = new Date()) {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && datePattern.test(value)) return value;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function mergeStudyActivity(...records) {
  const combine = kind => [...new Set(records.flatMap(record =>
    Array.isArray(record?.[kind]) ? record[kind] : []
  ).filter(day => typeof day === 'string' && datePattern.test(day)))].sort().slice(-45);
  return {practice: combine('practice'), review: combine('review')};
}

export function activityFromProgress(attempts, cardProgress) {
  const practice = [];
  const review = [];
  for (const attempt of attempts) {
    if (!(Number(attempt.total) > 0) || attempt.answered === 0) continue;
    (attempt.mode === 'review' ? review : practice).push(localStudyDate(attempt.date));
  }
  for (const card of Object.values(cardProgress)) {
    if (card?.lastSource === 'flashcard') review.push(localStudyDate(card.reviewedAt));
  }
  return {practice, review};
}

export function studyWeek(activity, now = new Date()) {
  const practice = new Set(activity.practice);
  const review = new Set(activity.review);
  return Array.from({length: 7}, (_, index) => {
    // Local calendar arithmetic also gives seven distinct days on daylight-saving transitions.
    const date = new Date(now);
    date.setDate(date.getDate() - (6 - index));
    const day = localStudyDate(date);
    return {date, day, practice: practice.has(day), review: review.has(day), today: index === 6};
  });
}
