const stopWords = new Set([
  'para', 'como', 'entre', 'desde', 'hasta', 'sobre', 'este', 'esta', 'estos', 'estas',
  'también', 'porque', 'cuando', 'donde', 'según', 'puede', 'pueden', 'tiene', 'tienen',
  'del', 'las', 'los', 'una', 'unos', 'unas', 'que', 'con', 'por', 'sin', 'sus', 'son'
]);

const clean = value => String(value || '')
  .replace(/\s+/g, ' ')
  .replace(/^[•·–—-]+\s*/, '')
  .trim();

const unique = items => [
  ...new Map(items.filter(Boolean).map(item => [clean(item).toLocaleLowerCase('es'), clean(item)])).values()
];

export function reconstructPageText(items = []) {
  const rows = [];
  for (const item of items) {
    const text = clean(item?.str);
    if (!text) continue;
    const x = Number(item?.transform?.[4] || 0);
    const y = Number(item?.transform?.[5] || 0);
    let row = rows.find(candidate => Math.abs(candidate.y - y) < 2);
    if (!row) {
      row = { y, cells: [] };
      rows.push(row);
    }
    row.cells.push({ x, text });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map(row => row.cells.sort((a, b) => a.x - b.x).map(cell => cell.text).join(' '))
    .join('\n');
}

function wordChunks(text, size = 24) {
  const words = clean(text).split(' ').filter(Boolean);
  const chunks = [];
  for (let index = 0; index < words.length; index += size) {
    chunks.push(words.slice(index, index + size).join(' '));
  }
  return chunks.filter(chunk => chunk.length >= 30);
}

export function collectStudyStatements(source) {
  const fragments = (Array.isArray(source) ? source : [source]).map(clean).filter(Boolean);
  const joined = fragments.join('\n');
  const sentenceUnits = joined
    .split(/(?<=[.!?])\s+|[\n;•]+/)
    .map(clean)
    .flatMap(unit => unit.length > 260 ? wordChunks(unit) : [unit])
    .filter(unit => unit.length >= 30 && unit.length <= 260);
  const chunkUnits = wordChunks(fragments.join(' '));
  const candidates = unique([...sentenceUnits, ...chunkUnits]);
  if (candidates.length) return candidates.slice(0, 180);
  const fallback = clean(joined);
  return fallback ? [fallback.slice(0, 260)] : [];
}

function shuffled(items, random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function negate(statement) {
  const rules = [
    [/\bson\b/i, 'no son'],
    [/\bes\b/i, 'no es'],
    [/\bpueden\b/i, 'no pueden'],
    [/\bpuede\b/i, 'no puede'],
    [/\btiene\b/i, 'no tiene'],
    [/\bforman\b/i, 'no forman']
  ];
  for (const [pattern, replacement] of rules) {
    if (pattern.test(statement)) return statement.replace(pattern, replacement);
  }
  return `No se sostiene que ${statement.charAt(0).toLocaleLowerCase('es')}${statement.slice(1)}`;
}

function contentWords(statement) {
  return unique(
    clean(statement)
      .split(/[^\p{L}\p{N}%]+/u)
      .filter(word => word.length >= 5 && !stopWords.has(word.toLocaleLowerCase('es')))
  );
}

function maskWord(statement, word) {
  const escaped = word.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
  return statement.replace(new RegExp(`\\b${escaped}\\b`, 'i'), '_____');
}

function optionSet(correct, candidates, random) {
  const fallbacks = [
    negate(correct),
    `Relación inversa a “${correct}”`,
    `Conclusión distinta de “${correct}”`
  ];
  const options = unique([correct, ...candidates, ...fallbacks]).slice(0, 4);
  while (options.length < 4) options.push(`Alternativa conceptual ${options.length + 1}`);
  const randomized = shuffled(options, random);
  return { options: randomized, answer: randomized.indexOf(correct) };
}

function completion(statement, variant = 0) {
  const words = statement.split(' ');
  const ratio = [.42, .5, .58, .64][variant % 4];
  const cut = Math.max(4, Math.min(words.length - 2, Math.floor(words.length * ratio)));
  return { start: words.slice(0, cut).join(' '), end: words.slice(cut).join(' ') };
}

function evidenceQuestion(statement, statements, index, random) {
  const words = contentWords(statement);
  const correct = words[index % Math.max(1, words.length)] || statement.split(' ').find(word => word.length > 4) || statement;
  const distractors = unique([
    ...words.filter(word => word !== correct),
    ...statements.flatMap(contentWords)
  ]).filter(word => word.toLocaleLowerCase('es') !== correct.toLocaleLowerCase('es'));
  const choice = optionSet(correct, distractors, random);
  return {
    text: `Recuerdo ${index + 1}. Completa el fragmento del documento: «${maskWord(statement, correct)}»`,
    ...choice,
    skill: 'Recuperación de concepto'
  };
}

function applicationQuestion(statement, statements, index, random) {
  const parts = completion(statement, index);
  const distractors = statements
    .filter(candidate => candidate !== statement)
    .map((candidate, offset) => completion(candidate, index + offset + 1).end)
    .filter(Boolean);
  const choice = optionSet(parts.end, distractors, random);
  return {
    text: `Aplicación ${index + 1}. ¿Qué continuación conserva exactamente la idea del archivo?\n«${parts.start}…»`,
    ...choice,
    skill: 'Aplicación contextual'
  };
}

function analysisQuestion(statement, second, index, random) {
  const correct = 'I y II están respaldadas y pertenecen al mismo material.';
  const choice = optionSet(correct, [
    'Solo I está respaldada; II contradice el material.',
    'Solo II está respaldada; I añade información ajena.',
    'Ninguna está respaldada por el material.'
  ], random);
  return {
    text: `Análisis ${index + 1}. Evalúa ambas proposiciones sin agregar información externa:\nI) ${statement}\nII) ${second}`,
    ...choice,
    skill: 'Análisis de evidencia'
  };
}

function synthesisQuestion(statement, second, index, random) {
  const correct = `El material sostiene que ${statement} Además, establece que ${second}`;
  const choice = optionSet(correct, [
    `El material sostiene que ${negate(statement)} Además, establece que ${second}`,
    `El material sostiene que ${statement} Además, establece que ${negate(second)}`,
    `El material rechaza ambas relaciones: ${negate(statement)} y ${negate(second)}`
  ], random);
  return {
    text: `Síntesis de examen ${index + 1}. ¿Qué conclusión integra fielmente los dos fragmentos presentados?\nI) ${statement}\nII) ${second}`,
    ...choice,
    skill: 'Síntesis sin inferencias'
  };
}

export function generatePdfQuestions({ moduleId, title, source, count = 60, random = Math.random }) {
  const statements = collectStudyStatements(source);
  const total = Math.min(60, Math.max(1, Number(count) || 60));
  if (!statements.length) return [];

  return Array.from({ length: total }, (_, index) => {
    const statement = statements[index % statements.length];
    const second = statements[(index * 3 + 7) % statements.length];
    const difficulty = index < 10 ? 'easy' : index < 20 ? 'medium' : index < 40 ? 'hard' : 'exam';
    const generated = difficulty === 'easy'
      ? evidenceQuestion(statement, statements, index, random)
      : difficulty === 'medium'
        ? applicationQuestion(statement, statements, index, random)
        : difficulty === 'hard'
          ? analysisQuestion(statement, second, index, random)
          : synthesisQuestion(statement, second, index, random);

    return {
      id: `${moduleId}-${index}`,
      module: moduleId,
      difficulty,
      text: `${generated.text}\nTema: ${title}`,
      options: generated.options,
      answer: generated.answer,
      explanation: `La respuesta se construyó únicamente con este contenido extraído del PDF: ${statement}${second !== statement ? ` Además: ${second}` : ''}`,
      sourceText: statement,
      skill: generated.skill
    };
  });
}

export function upgradeCustomModule(module) {
  const source = (
    module.studyStatements?.length
      ? module.studyStatements
      : (module.questions || []).map(question =>
          question.sourceText ||
          question.explanation?.replace(/^Texto extraído localmente:\s*/, '') ||
          question.options?.[question.answer]
        )
  ).filter(Boolean);

  if (!source.length) return module;
  return {
    ...module,
    generatorVersion: 4,
    studyStatements: collectStudyStatements(source),
    questions: generatePdfQuestions({ moduleId: module.id, title: module.title, source, count: 60 })
  };
}
