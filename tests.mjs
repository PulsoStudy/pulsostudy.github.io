import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {seedModules,seedQuestions} from './data.js';
import {advancedOverrides} from './advanced-questions.js';
import {buildAdaptiveQuestionSet,buildQuestionSet,calculateMastery,describeQuestionMix,scheduleCard,updateStreak} from './quiz-engine.js';
import {generatePageBackedQuestions,generatePdfQuestions,reconstructPageText,upgradeCustomModule} from './pdf-question-generator.js';
import {authErrorKind,createAccountService,describeAuthError,mergeProgress,normalizeDisplayName} from './auth-service.js';
import {studyCases} from './study-cases.js';
import {examPool,makeStudyPlan,scoreExam,selectExamQuestions,selectReviewCases} from './study-engine.js';
import {generalChapters,generalKnowledge,generalQuestions} from './general-knowledge.js';
import {activityFromProgress,mergeStudyActivity,studyWeek} from './study-activity.js';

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

assert.equal(studyCases.length,18);
assert.equal(new Set(studyCases.map(item=>item.text)).size,18);
for(const module of seedModules){
  const pool=examPool(studyCases,module.id);
  const exam=selectExamQuestions([...studyCases,{...pool[0],id:'copia'}],module.id,40,[pool[0].id],()=>.25);
  assert.equal(exam.length,6);
  assert.equal(exam.at(-1).id,pool[0].id);
  for(const item of exam){
    const original=pool.find(q=>q.id===item.id);
    assert.deepEqual(item.sourcePages,original.sourcePages);
    assert.equal(item.options[item.answer],original.options[original.answer]);
    assert.ok(item.options.every((option,i)=>item.rationales[i]===original.rationales[original.options.indexOf(option)]));
  }
  assert.deepEqual(scoreExam(exam,[exam[0].answer]).map(item=>item.correct),[true,false,false,false,false,false]);
}
const original=studyCases.find(item=>studyCases.some(other=>item.id!==other.id&&item.module===other.module&&item.concept===other.concept));
const alternatives=selectReviewCases(studyCases,studyCases,{[original.id]:3},[original.id]);
assert.equal(alternatives.length,1);
assert.equal(alternatives[0].reviewOf,original.id);
assert.notEqual(alternatives[0].text,original.text);
assert.equal(alternatives[0].module,original.module);
const plan=makeStudyPlan({minutes:5,module:original.module,questions:seedQuestions,reviewQuestions:[original],
  cases:studyCases,due:[original,...seedQuestions.slice(0,6)],mistakes:{[original.id]:2},seen:[original.id]});
assert.equal(plan.steps[0].kind,'cases');
assert.ok(plan.estimate<=300);
const planItems=plan.steps.flatMap(step=>step.items);
assert.ok(planItems.every(item=>item.module===original.module));
assert.equal(new Set(planItems.map(item=>item.id)).size,planItems.length);
const extracts=[
  'El agua de lluvia se desplaza por la ladera, abre surcos y transporta sedimentos hasta el fondo.',
  'El suelo arcilloso se expande al humedecerse y disminuye de volumen cuando se seca lentamente.',
  'Las raíces de las plantas estabilizan el suelo y modifican el flujo superficial durante la tormenta.',
  'Los depósitos arenosos permiten que el agua se infiltre entre los granos con relativa facilidad.',
  'La escorrentía cambia con la pendiente y con la proporción de superficie cubierta por vegetación.',
  'Las muestras se obtienen en ubicaciones separadas y cada una se identifica con su código de campo.',
  'El equipo registra la temperatura junto con la humedad para comparar resultados de diferentes jornadas.',
  'Un control de medición permite reconocer cuándo una diferencia procede del instrumento utilizado.'
];
const pageBank=generatePageBackedQuestions({moduleId:'page-bank',pageTexts:extracts,random:()=>.25});
assert.equal(pageBank.length,8);
assert.deepEqual([...new Set(pageBank.map(q=>q.difficulty))],['easy','medium','hard','exam']);
assert.ok(pageBank.every(q=>q.rationales.length===4&&new Set(q.options).size===4&&
  q.sourcePages.every(page=>q.explanation.includes(extracts[page-1]))));
assert.equal(generatePageBackedQuestions({moduleId:'corto',pageTexts:extracts.slice(0,2)}).length,0);
console.log('✓ Casos nuevos, plan por tiempo, simulacro sin repetir y evidencia paginada validados');

assert.equal(generalChapters.length,8);
assert.equal(generalQuestions.length,48);
assert.equal(new Set(generalQuestions.map(item=>item.id)).size,48);
assert.equal(new Set(generalQuestions.map(item=>item.text)).size,48);
assert.ok(generalQuestions.every(q=>q.module===generalKnowledge.id&&q.sourcePages[0]>=1&&q.sourcePages[0]<=8
  &&new Set(q.options).size===4&&q.rationales[q.answer]===q.explanation));
const generalExam=selectExamQuestions([...seedQuestions,...generalQuestions],generalKnowledge.id,40,[],()=>.3);
assert.equal(generalExam.length,40);
assert.ok(generalExam.every(q=>q.module===generalKnowledge.id));
assert.ok(generalExam.slice(0,24).every(q=>q.difficulty==='exam'||q.difficulty==='hard'));
assert.equal((await readFile(new URL(generalKnowledge.materialUrl,import.meta.url))).subarray(0,5).toString(),'%PDF-');
console.log('✓ Cultura general tiene un PDF válido y sesiones de 40 preguntas con prioridad avanzada');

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
assert.match(indexHtml,/data-theme="forest"/);
assert.match(indexHtml,/app\.js\?v=24/);
assert.match(indexHtml,/editorial-fonts\.css\?v=21/);
assert.match(appSource,/class="history-timeline"/);
assert.equal((indexHtml.match(/data-theme-choice=/g)||[]).length,4);
assert.match(indexHtml,/id="accountOverlay"/);
assert.match(appSource,/const authRequired=true/);
assert.match(appSource,/\.inert=locked/);
assert.doesNotMatch(appSource,/Continuar como invitado/);
assert.match(appSource,/priorityIds:Object\.keys\(state\.mistakes\)/);
assert.match(appSource,/difficultyLabel\(q\.difficulty\)/);
assert.match(appSource,/generatorVersion:5/);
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
assert.ok(contrastRatio('#f1f5ee','#142820')>=7);
assert.ok(contrastRatio('#acbfb4','#142820')>=4.5);
assert.ok(contrastRatio('#6edbb0','#0b251a')>=4.5);
assert.ok(contrastRatio('#1b704f','#f2f7f0')>=4.5);
const editorialFonts=await readFile(new URL('./editorial-fonts.css',import.meta.url),'utf8');
assert.match(editorialFonts,/font-family: 'Source Serif 4'/);
assert.match(editorialFonts,/font-family: 'Inter'/);
console.log('✓ Tema Bosque configurable, contraste AA/AAA, migración local y deduplicación de PDFs presentes');

const weeklySource=activityFromProgress([
  {date:'2026-11-25',mode:'study',total:12},
  {date:'2026-11-26',mode:'review',total:3},
  {date:'2026-11-27',mode:'exam',total:20,answered:0}
],{
  legacy:{lastSource:'flashcard',reviewedAt:new Date(2026,10,25,17).getTime()},
  quizOnly:{lastSource:'quiz',reviewedAt:new Date(2026,10,28,20).getTime()}
});
const week=studyWeek(mergeStudyActivity(weeklySource,{practice:['2026-11-25','2026-11-29','invalid']}),new Date(2026,10,29,17));
assert.equal(week.length,7);
assert.equal(week.at(-1).today,true);
assert.deepEqual(week.filter(day=>day.practice).map(day=>day.day),['2026-11-25','2026-11-29']);
assert.deepEqual(week.filter(day=>day.review).map(day=>day.day),['2026-11-25','2026-11-26']);
assert.deepEqual(mergeProgress({studyActivity:{practice:['2026-11-24']}},{studyActivity:{review:['2026-11-25']}}).studyActivity,
  {practice:['2026-11-24'],review:['2026-11-25']});
console.log('✓ Actividad semanal real, sin duplicados y compatible con el progreso anterior');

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
assert.match(authSource,/resendConfirmation/);
assert.match(authSource,/\/auth\/v1\/health/);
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
assert.equal((await service.checkHealth()).ok,true);
await service.resendConfirmation('ana@example.test');
assert.match(requests[0].url,/grant_type=password/);
assert.match(requests[1].url,/user_progress/);
assert.equal(JSON.parse(requests[1].options.body).user_id,'user-1');
assert.equal(requests[1].options.headers.Authorization,'Bearer access');
assert.match(requests[2].url,/\/auth\/v1\/health/);
assert.match(requests[3].url,/\/auth\/v1\/resend/);
assert.equal(JSON.parse(requests[3].options.body).type,'signup');
assert.equal(describeAuthError({code:'email_not_confirmed'}),'Tu correo todavía no está confirmado. Revisa tu bandeja o solicita un enlace nuevo.');
assert.equal(describeAuthError({code:'invalid_credentials'}),'El correo o la contraseña no coinciden.');
assert.match(describeAuthError({code:'over_email_send_rate_limit',status:429}),/límite de solicitudes/);
const unavailable=createAccountService({supabaseUrl:'https://project.example.test',supabaseAnonKey:'public-key-'.padEnd(60,'x')},storage,async()=>{throw new TypeError('Failed to fetch')});
assert.equal((await unavailable.checkHealth()).status,'unreachable');
assert.match(describeAuthError({code:'AUTH_SERVICE_UNREACHABLE'}),/no está disponible/);
assert.equal(authErrorKind({message:'Email not confirmed'}),'confirmation');
assert.equal(authErrorKind({code:'email_address_not_authorized'}),'mail');
assert.equal(authErrorKind({code:'email_exists'}),'existing');
assert.equal(authErrorKind({code:'otp_expired'}),'link');
assert.equal(authErrorKind({status:521}),'unavailable');
assert.doesNotMatch(describeAuthError({message:'<html>Internal server detail</html>'}),/html|Internal/);
assert.equal(requests[2].options.headers.Authorization,undefined);
assert.equal(requests[2].options.headers['Content-Type'],undefined);
assert.equal(requests[2].options.cache,'no-store');

const serviceConfig={supabaseUrl:'https://project.example.test',supabaseAnonKey:'public-key-'.padEnd(60,'x'),siteUrl:'https://pulsostudy.github.io/'};
const savedSession=memory.get('pulso-auth-session-v1');
const temporaryFailure=createAccountService(serviceConfig,storage,async()=>new Response('<h1>Service unavailable</h1>',{status:503}));
await assert.rejects(temporaryFailure.restoreSession(),error=>authErrorKind(error)==='unavailable');
assert.equal(memory.get('pulso-auth-session-v1'),savedSession);
await assert.rejects(service.consumeUrlSession('#error=access_denied&error_code=otp_expired'),error=>authErrorKind(error)==='link');
assert.equal(memory.get('pulso-auth-session-v1'),savedSession);

const validatedUser={id:'user-1',email:'ana@example.test'};
const recovery=createAccountService(serviceConfig,storage,async(url,options)=>{
  if(url.includes('/user')&&options.headers.Authorization==='Bearer invalid'){
    return new Response(JSON.stringify({code:'bad_jwt'}),{status:401});
  }
  return new Response(JSON.stringify(validatedUser));
});
await assert.rejects(recovery.consumeUrlSession('#access_token=invalid&type=recovery'),error=>authErrorKind(error)==='link');
assert.equal(memory.get('pulso-auth-session-v1'),savedSession);
const recovered=await recovery.consumeUrlSession('#access_token=access&type=recovery');
assert.equal(recovered.type,'recovery');
assert.equal((await recovery.restoreSession()).recoveryPending,true);
await recovery.updatePassword('safe-new-password');
assert.equal(recovery.session.recoveryPending,false);
console.log('✓ Inicio, sincronización, estado del servicio, reenvío y errores de cuenta están cubiertos');

// Un buzón y un servidor simulados permiten probar el ciclo sin enviar correos reales.
const inbox=[];
const progressRows=new Map();
const trial={id:'student-1',email:'study@example.test',user_metadata:{display_name:'Prueba Pulso'}};
const respondedIn=(payload,status=200)=>new Response(JSON.stringify(payload),{status});
const localBox=()=>{
  const records=new Map();
  return {getItem:key=>records.get(key)||null,setItem:(key,value)=>records.set(key,value),removeItem:key=>records.delete(key)};
};
let confirmed=false;
const testBackend=async(address,options)=>{
  const url=new URL(address);
  const body=options.body?JSON.parse(options.body):null;
  if(url.pathname==='/auth/v1/signup'||url.pathname==='/auth/v1/resend'){
    assert.equal(url.searchParams.get('redirect_to'),serviceConfig.siteUrl);
    assert.equal(body.email,trial.email);
    inbox.push({type:'signup',address:body.email});
    return respondedIn(trial);
  }
  if(url.pathname==='/auth/v1/token'){
    if(!confirmed)return respondedIn({code:'email_not_confirmed',msg:'Email not confirmed'},400);
    return respondedIn({access_token:'trial-token',user:trial});
  }
  assert.equal(options.headers.Authorization,'Bearer trial-token');
  if(url.pathname==='/auth/v1/user'){
    confirmed=true;
    return respondedIn(trial);
  }
  if(url.pathname==='/auth/v1/logout')return respondedIn({});
  assert.equal(url.pathname,'/rest/v1/user_progress');
  if(options.method==='POST'){
    assert.equal(body.user_id,trial.id);
    progressRows.set(body.user_id,body.state);
    return respondedIn([body]);
  }
  assert.equal(url.searchParams.get('user_id'),`eq.${trial.id}`);
  return respondedIn([{state:progressRows.get(trial.id)}]);
};
const phone=createAccountService(serviceConfig,localBox(),testBackend);
const credentials={name:'Prueba Pulso',email:'STUDY@EXAMPLE.TEST',password:'test-only-password'};
await phone.signUp(credentials);
assert.equal(phone.user,null);
await assert.rejects(phone.signIn(credentials),error=>authErrorKind(error)==='confirmation');
await phone.resendConfirmation(trial.email);
assert.equal(inbox.length,2);
assert.deepEqual(await phone.consumeUrlSession('#access_token=trial-token&type=signup'),{user:trial,type:'signup'});
await phone.saveProgress({seenQuestions:['b1'],attempts:[{id:'trial-quiz',total:1,correct:1}]});
await phone.signOut();
assert.equal(phone.session,null);
const laptop=createAccountService(serviceConfig,localBox(),testBackend);
await laptop.signIn(credentials);
assert.deepEqual((await laptop.loadProgress()).seenQuestions,['b1']);
console.log('✓ Registro, confirmación, acceso y progreso en otro dispositivo verificados con un buzón simulado');
