import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {seedModules,seedQuestions} from './data.js';
import {advancedOverrides} from './advanced-questions.js';
import {buildAdaptiveQuestionSet,buildQuestionSet,calculateMastery,describeQuestionMix,scheduleCard,updateStreak} from './quiz-engine.js';
import {generatePdfQuestions,reconstructPageText,upgradeCustomModule} from './pdf-question-generator.js';
import {createAccountService,mergeProgress,normalizeDisplayName} from './auth-service.js';

assert.equal(seedModules.length,3);
assert.equal(seedQuestions.length,180);
assert.equal(Object.keys(advancedOverrides).length,60);
for(const question of seedQuestions){
  assert.ok(seedModules.some(module=>module.id===question.module),question.id);
  assert.equal(question.options.length,4,question.id);
  assert.ok(question.answer>=0&&question.answer<4,question.id);
  assert.ok(question.explanation.length>15,question.id);
}
assert.equal(new Set(seedQuestions.map(question=>question.id)).size,seedQuestions.length);
assert.equal(new Set(seedQuestions.map(question=>question.text)).size,seedQuestions.length);
console.log('✓ 180 preguntas únicas y 60 retos avanzados validados');

for(const module of seedModules){
  const pool=seedQuestions.filter(question=>question.module===module.id);
  assert.equal(pool.length,60,module.id);
  assert.deepEqual(['easy','medium','hard','exam'].map(level=>pool.filter(question=>question.difficulty===level).length),[10,10,20,20]);
  const full=buildQuestionSet(pool,40,()=>.42);
  assert.equal(full.length,40);
  assert.equal(new Set(full.map(question=>question.id)).size,40);
  assert.ok(full.every(question=>question.module===module.id));
  const original=new Map(pool.map(question=>[question.id,question.options[question.answer]]));
  assert.ok(full.every(question=>question.options[question.answer]===original.get(question.id)));
}
console.log('✓ Cada tema conserva aislamiento, respuestas correctas y sesiones exactas de 40');

const cardio=seedQuestions.filter(question=>question.module==='cardio');
const easy20=buildAdaptiveQuestionSet(cardio,20,{module:'cardio',difficulty:'easy'},()=>.42);
const medium20=buildAdaptiveQuestionSet(cardio,20,{module:'cardio',difficulty:'medium'},()=>.42);
const hard20=buildAdaptiveQuestionSet(cardio,20,{module:'cardio',difficulty:'hard'},()=>.42);
const exam20=buildAdaptiveQuestionSet(cardio,20,{module:'cardio',difficulty:'exam'},()=>.42);
assert.ok(easy20.slice(0,10).every(question=>question.difficulty==='easy'));
assert.ok(easy20.slice(10).every(question=>question.difficulty==='medium'));
assert.ok(medium20.slice(0,10).every(question=>question.difficulty==='medium'));
assert.ok(medium20.slice(10).every(question=>question.difficulty==='hard'));
assert.ok(hard20.every(question=>question.difficulty==='hard'));
assert.ok(exam20.every(question=>question.difficulty==='exam'));
assert.equal(hard20.filter(question=>easy20.some(easy=>easy.id===question.id)).length,0);
const hard40=buildAdaptiveQuestionSet(cardio,40,{module:'cardio',difficulty:'hard'},()=>.42);
const exam40=buildAdaptiveQuestionSet(cardio,40,{module:'cardio',difficulty:'exam'},()=>.42);
const medium40=buildAdaptiveQuestionSet(cardio,40,{module:'cardio',difficulty:'medium'},()=>.42);
assert.deepEqual([...new Set(hard40.map(question=>question.difficulty))],['hard','exam']);
assert.deepEqual([...new Set(exam40.map(question=>question.difficulty))],['exam','hard']);
assert.ok(medium40.every(question=>question.difficulty!=='easy'));

const adaptiveEight=buildAdaptiveQuestionSet(cardio,8,{module:'cardio',difficulty:'all'},()=>.42);
assert.deepEqual(describeQuestionMix(adaptiveEight),{easy:2,medium:2,hard:2,exam:2});
const hardPriority=cardio.filter(question=>question.difficulty==='hard')[7];
const priorityFirst=buildAdaptiveQuestionSet(cardio,5,{module:'cardio',difficulty:'hard',priorityIds:[hardPriority.id],seenIds:cardio.map(question=>question.id)},()=>.42);
assert.equal(priorityFirst[0].id,hardPriority.id);
console.log('✓ Fácil, Media, Difícil y Examen tienen bancos cognitivos separados hasta 40 preguntas');

const advanced=seedQuestions.filter(question=>['hard','exam'].includes(question.difficulty));
assert.ok(advanced.filter(question=>question.skill).length>=120);
assert.ok(advanced.some(question=>/hipoxia|eritropoyetina/i.test(question.text)));
assert.ok(advanced.some(question=>/simultáneamente|evalúa|ordena/i.test(question.text)));
console.log('✓ Los niveles altos incluyen secuencias, integración, diagnóstico diferencial y casos clínicos');

assert.equal(buildQuestionSet(seedQuestions.slice(0,7),20,()=>.42).length,7);
assert.equal(buildAdaptiveQuestionSet(seedQuestions,40,{module:'signos',difficulty:'hard'},()=>.42).length,40);
assert.equal(buildAdaptiveQuestionSet([...seedQuestions,seedQuestions[0]],99).length,40);
console.log('✓ El límite sigue siendo 40 y nunca introduce preguntas repetidas');

const now=1700000000000;
assert.equal(scheduleCard({},'again',now).due,now+60000);
assert.equal(scheduleCard({},'good',now).interval,3);
assert.equal(scheduleCard({interval:7,repetitions:2},'easy',now).interval,21);
const generated=generatePdfQuestions({moduleId:'pdf-test',title:'Archivo breve',source:['La salud integra factores biológicos, psicológicos y sociales que se relacionan entre sí.'],count:60,random:()=>.25});
assert.equal(generated.length,60);
assert.deepEqual(['easy','medium','hard','exam'].map(level=>generated.filter(question=>question.difficulty===level).length),[10,10,20,20]);
assert.equal(new Set(generated.map(question=>question.id)).size,60);
assert.equal(new Set(generated.map(question=>question.text)).size,60);
assert.ok(generated.every(question=>question.options.length===4&&question.answer>=0));
assert.ok(generated.every(question=>new Set(question.options).size===4));
assert.ok(generated.every(question=>!question.options.some(option=>/Opción no respaldada/i.test(option))));
assert.equal(upgradeCustomModule({id:'old',title:'Anterior',questions:generated.slice(0,9)}).questions.length,60);
assert.equal(upgradeCustomModule({id:'old',title:'Anterior',questions:generated.slice(0,9)}).generatorVersion,4);
assert.equal(reconstructPageText([{str:'izquierda',transform:[1,0,0,1,10,100]},{str:'derecha',transform:[1,0,0,1,80,100]},{str:'segunda línea',transform:[1,0,0,1,10,80]}]),'izquierda derecha\nsegunda línea');
console.log('✓ Flashcards, repetición espaciada y PDFs cortos conservan su comportamiento');

let streak={current:0,best:0};
for(const correct of [true,true,true,false,true,true,false])streak=updateStreak(streak.current,streak.best,correct);
assert.deepEqual(streak,{current:0,best:3});
assert.deepEqual(updateStreak(2,5,true),{current:3,best:5});
console.log('✓ La racha actual y la mejor racha siguen calculándose correctamente');

assert.equal(calculateMastery({correct:1,total:1,seen:1,target:40}),3);
assert.equal(calculateMastery({correct:32,total:40,seen:40,target:40}),80);
assert.equal(calculateMastery({correct:40,total:40,seen:20,target:40}),50);
console.log('✓ El dominio combina precisión y cobertura; una sola respuesta ya no muestra 100%');

const [indexHtml,appSource,themeCss]=await Promise.all([
  readFile(new URL('./index.html',import.meta.url),'utf8'),
  readFile(new URL('./app.js',import.meta.url),'utf8'),
  readFile(new URL('./enhancements.css',import.meta.url),'utf8')
]);
assert.match(indexHtml,/data-theme="focus"/);
assert.match(indexHtml,/app\.js\?v=13/);
assert.equal((indexHtml.match(/data-theme-choice=/g)||[]).length,4);
assert.match(indexHtml,/id="accountOverlay"/);
assert.match(appSource,/const authRequired=true/);
assert.match(appSource,/\.inert=locked/);
assert.doesNotMatch(appSource,/Continuar como invitado/);
assert.match(appSource,/priorityIds:Object\.keys\(state\.mistakes\)/);
assert.match(appSource,/difficultyLabel\(q\.difficulty\)/);
assert.match(appSource,/generatorVersion:4/);
assert.match(appSource,/fingerprint/);
assert.match(themeCss,/data-theme="focus"/);
assert.match(themeCss,/--accent:\s*#2dd4bf/);
assert.match(themeCss,/--accent-on:\s*#062f2e/);
assert.match(themeCss,/data-contrast="light"/);
const relativeLuminance=hex=>{
  const channels=[1,3,5].map(index=>Number.parseInt(hex.slice(index,index+2),16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
  return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
};
const contrastRatio=(first,second)=>{
  const values=[relativeLuminance(first),relativeLuminance(second)].sort((a,b)=>b-a);
  return (values[0]+.05)/(values[1]+.05);
};
assert.ok(contrastRatio('#f2fbff','#081820')>=7);
assert.ok(contrastRatio('#9fb8c2','#081820')>=4.5);
assert.ok(contrastRatio('#2dd4bf','#062f2e')>=4.5);
console.log('✓ Tema Enfoque configurable, contraste AA/AAA, migración local y deduplicación de PDFs presentes');

const merged=mergeProgress(
  {attempts:[{id:1,date:'2026-01-01',total:10}],seenQuestions:['a'],completedModules:[],mistakes:{a:1},customModules:[],settings:{theme:'mint'}},
  {attempts:[{id:2,date:'2026-02-01',total:20},{id:1,date:'2026-01-01',total:10}],seenQuestions:['a','b'],completedModules:['cardio'],mistakes:{a:3},customModules:[],settings:{contrast:'light'}}
);
assert.deepEqual(merged.attempts.map(item=>item.id),[2,1]);
assert.deepEqual(merged.seenQuestions,['a','b']);
assert.equal(merged.mistakes.a,3);
assert.equal(merged.settings.theme,'mint');
assert.equal(merged.settings.contrast,'light');
assert.equal(normalizeDisplayName('  Ana   López  '),'Ana López');
const [authSource,schemaSource,configSource]=await Promise.all([
  readFile(new URL('./auth-service.js',import.meta.url),'utf8'),
  readFile(new URL('./supabase-schema.sql',import.meta.url),'utf8'),
  readFile(new URL('./cloud-config.js',import.meta.url),'utf8')
]);
assert.match(authSource,/\/auth\/v1\/signup/);
assert.match(authSource,/user_progress/);
assert.match(authSource,/consumeUrlSession/);
assert.match(authSource,/updatePassword/);
assert.match(schemaSource,/enable row level security/i);
assert.match(schemaSource,/auth\.uid\(\) = user_id/);
assert.match(configSource,/supabaseAnonKey/);
assert.match(configSource,/https:\/\/pulsostudy\.github\.io\//);
assert.match(appSource,/renderPasswordUpdate/);
console.log('✓ Cuentas, nombres, sesiones y progreso aislado están preparados con seguridad RLS');

const memory=new Map();
const storage={getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,value),removeItem:key=>memory.delete(key)};
const requests=[];
const mockFetch=async(url,options)=>{
  requests.push({url,options});
  const body=url.includes('/token')
    ? {access_token:'access',refresh_token:'refresh',expires_at:9999999999,user:{id:'user-1',email:'ana@example.test',user_metadata:{display_name:'Ana'}}}
    : url.includes('/user_progress')&&options.method==='POST'
      ? [{user_id:'user-1'}]
      : [];
  return {ok:true,status:200,text:async()=>JSON.stringify(body)};
};
const service=createAccountService({supabaseUrl:'https://project.example.test',supabaseAnonKey:'public-key-'.padEnd(60,'x')},storage,mockFetch);
await service.signIn({email:'ANA@EXAMPLE.TEST',password:'correct-password'});
assert.equal(service.user.id,'user-1');
await service.saveProgress({attempts:[]});
assert.match(requests[0].url,/grant_type=password/);
assert.match(requests[1].url,/user_progress/);
assert.equal(JSON.parse(requests[1].options.body).user_id,'user-1');
assert.equal(requests[1].options.headers.Authorization,'Bearer access');
console.log('✓ Inicio de sesión y sincronización usan la sesión del usuario correcto');
