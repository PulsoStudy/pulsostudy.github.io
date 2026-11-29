import {seedModules,seedQuestions} from './data.js?v=13';
import {buildAdaptiveQuestionSet,buildQuestionSet,calculateMastery,describeQuestionMix,scheduleCard,updateStreak} from './quiz-engine.js?v=17';
import {generatePageBackedQuestions,reconstructPageText,upgradeCustomModule} from './pdf-question-generator.js?v=17';
import {cloudConfig,cloudEnabled} from './cloud-config.js?v=15';
import {authErrorKind,createAccountService,describeAuthError,mergeProgress,normalizeDisplayName} from './auth-service.js?v=20';
import {studyCases} from './study-cases.js?v=17';
import {examPool,makeStudyPlan,scoreExam,selectExamQuestions,selectReviewCases} from './study-engine.js?v=18';
import {createClassroom} from './classroom.js?v=21';
import {generalKnowledge,generalQuestions} from './general-knowledge.js?v=18';
import {activityFromProgress,localStudyDate,mergeStudyActivity,studyWeek} from './study-activity.js?v=20';

const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];
const storeKey='pulso-study-v5';
const themeVersion=3;
const defaults={attempts:[],mistakes:{},moduleStats:{},cardProgress:{},seenQuestions:[],completedModules:[],streak:0,customModules:[],settings:{theme:'forest',contrast:'dark',themeVersion}};
const safeArray=value=>Array.isArray(value)?value:[];
const safeObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
const account=createAccountService(cloudConfig);
const authRequired=true;
let authUser=null,syncStatus='local',syncTimer=null,accountGate='login',authHealth='checking';
let cloudProgressReady=false,cloudSyncQueue=Promise.resolve(),progressRevision=0;

function normalizeState(stored={}){
  const storedSettings=safeObject(stored.settings);
  const settings={...defaults.settings,...storedSettings,themeVersion};
  const attempts=safeArray(stored.attempts).filter(item=>item&&Number.isFinite(Number(item.total)));
  const cardProgress=safeObject(stored.cardProgress);
  if(Number(storedSettings.themeVersion||0)<themeVersion&&settings.theme==='focus')settings.theme='forest';
  return {
    ...defaults,
    ...safeObject(stored),
    attempts,
    mistakes:safeObject(stored.mistakes),
    moduleStats:safeObject(stored.moduleStats),
    cardProgress,
    studyActivity:mergeStudyActivity(stored.studyActivity,activityFromProgress(attempts,cardProgress)),
    reviewUpdatedAt:safeObject(stored.reviewUpdatedAt),
    seenQuestions:[...new Set(safeArray(stored.seenQuestions))],
    completedModules:[...new Set(safeArray(stored.completedModules))],
    processedClassChallenges:[...new Set(safeArray(stored.processedClassChallenges))],
    customModules:safeArray(stored.customModules).filter(module=>module?.id&&module?.title).map(module=>Number(module.generatorVersion)>=4?module:upgradeCustomModule(module)),
    settings
  };
}
function readState(key,legacy=[]){
  try{
    const raw=[key,...legacy].map(item=>localStorage.getItem(item)).find(Boolean);
    return normalizeState(raw?JSON.parse(raw):{});
  }catch{return normalizeState()}
}
const userStoreKey=id=>`pulso-study-user-${id}`;
let state=readState(storeKey,['pulso-study-v4','pulso-study-v3','pulso-study-v2','pulso-study-v1']);
let session={module:'all',difficulty:'all',count:10,mode:'study',questions:[],index:0,score:0,streak:0,maxStreak:0,answers:[],answered:false};
let cardSession={cards:[],index:0,revealed:false};
const cardRatings=[['again','Otra vez'],['hard','Difícil'],['good','Bien'],['easy','Fácil']];
let activePlan=null,examTimer=null;
const pdfFiles=new Map();

const activeStoreKey=()=>authUser?.id?userStoreKey(authUser.id):storeKey;
function setSyncStatus(status){
  syncStatus=status;
  updateAccountChrome();
  $('#syncLive').textContent=status==='synced'?'Progreso sincronizado':status==='error'?'No se pudo sincronizar el progreso':'';
  const card=$('#profileSync');
  if(card){
    card.className=`sync-card ${status}`;
    card.querySelector('[data-sync-icon]').textContent=status==='synced'?'✓':status==='syncing'?'↻':'!';
    card.querySelector('b').textContent=status==='synced'?'Progreso sincronizado':status==='syncing'?'Sincronizando…':'Cambios pendientes';
    card.querySelector('small').textContent=status==='synced'?'Disponible en los demás dispositivos.':status==='syncing'?'Conectando con tu cuenta.':'El respaldo en la nube aún no se ha actualizado.';
    $('#retryProgressSync').hidden=status!=='error';
  }
}
function queueCloudSave(owner){
  if(authUser?.id!==owner||accountGate==='recovery')return Promise.resolve();
  cloudSyncQueue=cloudSyncQueue.then(async()=>{
    if(authUser?.id!==owner||accountGate==='recovery')return;
    try{
      if(!cloudProgressReady){
        // Si no podemos leer la copia remota, nunca la sustituimos con el estado local.
        const remote=await account.loadProgress();
        if(authUser?.id!==owner)return;
        if(remote){
          state=normalizeState(mergeProgress(state,remote));
          localStorage.setItem(userStoreKey(owner),JSON.stringify(state));
          applyTheme();
          updateChrome();
          if($('#dashboard').classList.contains('active'))renderDashboard();
        }
        cloudProgressReady=true;
      }
      const revision=progressRevision;
      const saved=await account.saveProgress(state);
      if(!saved)throw new Error('No se confirmó el guardado de progreso.');
      if(authUser?.id===owner&&progressRevision===revision)setSyncStatus('synced');
    }catch(error){
      console.error(error);
      if(authUser?.id===owner)setSyncStatus('error');
    }
  });
  return cloudSyncQueue;
}
function scheduleCloudSave(){
  clearTimeout(syncTimer);
  if(!authUser||!cloudEnabled||accountGate==='recovery')return;
  const owner=authUser.id;
  setSyncStatus('syncing');
  syncTimer=setTimeout(()=>queueCloudSave(owner),700);
}
const save=()=>{try{localStorage.setItem(activeStoreKey(),JSON.stringify(state));progressRevision++;scheduleCloudSave();return true}catch(error){console.error(error);toast('No queda espacio local. Exporta o elimina algún PDF para continuar.');return false}};
const modules=()=>[generalKnowledge,...state.customModules];
const moduleById=id=>modules().find(module=>module.id===id)||seedModules.find(module=>module.id===id);
const questions=()=>[...generalQuestions,...state.customModules.flatMap(module=>module.questions||[])];
const studyItems=()=>[...questions(),...seedQuestions,...studyCases];
const evidenceBank=()=>questions();
const reviewEvidence=()=>[...evidenceBank(),...studyCases];
const shuffle=items=>{const result=[...items];for(let index=result.length-1;index>0;index--){const other=Math.floor(Math.random()*(index+1));[result[index],result[other]]=[result[other],result[index]]}return result};
const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const lineIcon=name=>`<svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="./pulso-icons.svg?v=21#${name}"></use></svg>`;
const pulsoMark='<span class="product-mark" aria-hidden="true"></span>';
const difficultyLabel=value=>({all:'Adaptativa',easy:'Fácil',medium:'Media',hard:'Difícil',exam:'Examen'}[value]||value);
const modeLabel=mode=>({study:'Estudio',challenge:'Reto',exam:'Simulacro',review:'Casos de repaso',class:'Clase'}[mode]||'Estudio');
const themeNames={focus:'Enfoque',emerald:'Esmeralda',forest:'Bosque',mint:'Menta'};
const classroom=createClassroom({element:$('#classes'),account,topics:seedModules,escape:esc,icon:lineIcon,
  userId:()=>accountGate?null:authUser?.id,
  makeItems:(module,count)=>buildAdaptiveQuestionSet(seedQuestions,count,{module,difficulty:'exam'}),
  onResult:recordClassResult});

function openClasses(){
  show('classes','Clases','Estudia en grupo');
  classroom.open();
}

function applyTheme(){
  const theme=themeNames[state.settings.theme]?state.settings.theme:defaults.settings.theme;
  const contrast=state.settings.contrast==='light'?'light':'dark';
  document.documentElement.dataset.theme=theme;
  document.documentElement.dataset.contrast=contrast;
  const themeColor=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',themeColor);
  $$('[data-theme-choice]').forEach(button=>{const selected=button.dataset.themeChoice===theme;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected))});
  $('#contrastToggle')?.setAttribute('aria-pressed',String(contrast==='light'));
}

function show(name,title,eyebrow='Tu espacio de estudio'){
  if(name!=='quiz'){clearInterval(examTimer);examTimer=null}
  if(name!=='classes')classroom.leave();
  $$('.view').forEach(view=>view.classList.toggle('active',view.id===name));
  $$('nav button').forEach(button=>{const active=button.dataset.go===name;button.classList.toggle('active',active);active?button.setAttribute('aria-current','page'):button.removeAttribute('aria-current')});
  $('#pageTitle').textContent=title;$('#eyebrow').textContent=eyebrow;
  document.title=`${title} · Pulso Study`;
  closeThemePanel();
  window.scrollTo({top:0,behavior:'smooth'});
}
function stats(){const total=state.attempts.reduce((sum,item)=>sum+item.total,0),correct=state.attempts.reduce((sum,item)=>sum+item.correct,0);return{attempts:state.attempts.length,total,accuracy:total?Math.round(correct/total*100):0}}
function markStudyDay(kind){
  state.studyActivity=mergeStudyActivity(state.studyActivity,{[kind]:[localStudyDate()]});
}
function weeklyActivity(){
  const days=studyWeek(state.studyActivity);
  const shortDay=new Intl.DateTimeFormat('es-MX',{weekday:'short'});
  const fullDate=new Intl.DateTimeFormat('es-MX',{weekday:'long',month:'long',day:'numeric'});
  return `<section class="week-activity" aria-labelledby="studyWeekTitle">
    <h2 id="studyWeekTitle">Últimos 7 días</h2>
    <ol class="week-grid">${days.map(item=>{
      const activity=[item.practice?'Práctica':'',item.review?'Repaso':''].filter(Boolean).join(' y ')||'Sin actividad';
      return `<li${item.today?' class="week-today"':''}>
        <span class="sr-only">${fullDate.format(item.date)}${item.today?' (hoy)':''}. ${activity}.</span>
        <span aria-hidden="true">${shortDay.format(item.date).replace(/\.$/,'')}</span>
        <span class="week-marks" aria-hidden="true"><i class="week-practice${item.practice?' marked':''}"></i><i class="week-review${item.review?' marked':''}"></i></span>
      </li>`;
    }).join('')}</ol>
    <div class="week-legend"><span><i class="week-practice marked" aria-hidden="true"></i>Práctica</span><span><i class="week-review marked" aria-hidden="true"></i>Repaso</span></div>
    ${days.some(day=>day.practice||day.review)?'':'<p class="week-empty">Tu actividad aparecerá aquí después de estudiar.</p>'}
  </section>`;
}
function moduleProgress(id){const item=state.moduleStats[id],pool=studyItems().filter(question=>question.module===id),seen=pool.filter(question=>state.seenQuestions.includes(question.id)).length;return calculateMastery({correct:item?.correct||0,total:item?.total||0,seen,target:Math.min(40,pool.length)})}
function isUnlocked(question){return state.seenQuestions.includes(question.id)||state.completedModules.includes(question.module)||Boolean(state.mistakes[question.id])}
function unlockedCards(){return studyItems().filter(question=>studyCases.includes(question)
  ? state.seenQuestions.includes(question.id)||Boolean(state.mistakes[question.id])
  : isUnlocked(question))}
function dueCards(){const now=Date.now();return unlockedCards().filter(q=>!state.cardProgress[q.id]||state.cardProgress[q.id].due<=now).sort((a,b)=>(state.mistakes[b.id]||0)-(state.mistakes[a.id]||0))}
function reviewQueue(){
  const due=dueCards(),mistakes=studyItems().filter(question=>Boolean(state.mistakes[question.id]));
  return [...new Map([...mistakes,...due].map(question=>[question.id,question])).values()].sort((a,b)=>(state.mistakes[b.id]||0)-(state.mistakes[a.id]||0));
}
function learningScore(){const summary=stats(),knownIds=new Set(questions().map(question=>question.id)),seen=state.seenQuestions.filter(id=>knownIds.has(id)).length,target=Math.min(questions().length,modules().length*40),quiz=calculateMastery({correct:state.attempts.reduce((sum,item)=>sum+item.correct,0),total:summary.total,seen,target}),unlocked=unlockedCards(),mature=unlocked.filter(q=>(state.cardProgress[q.id]?.interval||0)>=3).length,cardScore=unlocked.length?mature/unlocked.length*100:0;return Math.round(quiz*.45+cardScore*.55)}
const displayName=()=>normalizeDisplayName(authUser?.user_metadata?.display_name)||authUser?.email?.split('@')[0]||'Cuenta requerida';
const initials=()=>displayName().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join('')||'I';
const homeTitle=()=>authUser?`Hola, ${displayName()}`:'Bienvenido a Pulso';
function updateAccountChrome(){
  const name=displayName(),avatar=initials(),signedIn=Boolean(authUser);
  $('#sidebarAvatar').textContent=avatar;$('#headerAvatar').textContent=avatar;$('#sidebarName').textContent=name;
  $('#sidebarStatus').textContent=signedIn?(syncStatus==='syncing'?'Sincronizando…':syncStatus==='error'?'Sin conexión · guardado local':'Progreso sincronizado'):'Inicia sesión para continuar';
  $('#accountTriggerLabel').textContent=signedIn?name:'Acceder';
  $('#accountTrigger').classList.toggle('signed-in',signedIn);
  $('#accountTrigger').setAttribute('aria-label',signedIn?`Abrir cuenta de ${name}`:'Crear una cuenta o iniciar sesión');
  $('#profileButton').setAttribute('aria-label',signedIn?`Abrir cuenta de ${name}`:'Crear una cuenta o iniciar sesión');
}
function updateChrome(){const knownIds=new Set(studyItems().map(question=>question.id)),mistakes=Object.keys(state.mistakes).filter(id=>knownIds.has(id)).length,due=dueCards().length;$('#mistakeBadge').textContent=mistakes;$('#mistakeBadge').hidden=mistakes===0;$('#dueBadge').textContent=due;$('#dueBadge').hidden=due===0;$('#headerStreak').textContent=state.streak;updateAccountChrome()}
function toast(message){const element=$('#toast');element.textContent=message;element.classList.add('show');setTimeout(()=>element.classList.remove('show'),3200)}

const accountError=describeAuthError;
function paintAuthHealth(){
  const status=$('#authServiceStatus');
  if(!status)return;
  status.hidden=authHealth==='online';
  const offline=authHealth==='offline';
  status.className=`service-status ${authHealth}`;
  status.innerHTML=offline
    ? '<span aria-hidden="true">!</span><div><b>No pudimos verificar la conexión</b><small>Puedes intentar el acceso o comprobar de nuevo.</small></div><button type="button" id="retryAuthService">Comprobar</button>'
    : '<span aria-hidden="true">↻</span><b>Comprobando el servicio de cuentas…</b>';
  if(offline)$('#retryAuthService').onclick=refreshAuthHealth;
}
async function refreshAuthHealth(){
  authHealth='checking';paintAuthHealth();
  const result=await account.checkHealth();
  authHealth=result.ok?'online':'offline';paintAuthHealth();
  return result.ok;
}
function setAppLocked(locked){
  if(locked){classroom.leave();activePlan=null;clearInterval(examTimer)}
  document.body.classList.toggle('account-required',locked);
  document.querySelector('aside').inert=locked;
  $('#workspace').inert=locked;
  document.querySelector('aside').setAttribute('aria-hidden',String(locked));
  $('#workspace').setAttribute('aria-hidden',String(locked));
}
function closeAccount(){
  if(authRequired&&(!authUser||accountGate==='recovery'||accountGate==='signing-out'))return false;
  $('#accountOverlay').hidden=true;
  document.body.classList.remove('modal-open');
  $('#accountTrigger').setAttribute('aria-expanded','false');
  return true;
}
function openAccount(mode='login',notice=null){
  closeThemePanel();
  $('#accountOverlay').hidden=false;document.body.classList.add('modal-open');$('#accountTrigger').setAttribute('aria-expanded','true');
  if(authUser){renderProfileAccount();return}
  accountGate='login';
  setAppLocked(true);
  if(!cloudEnabled){
    accountGate='setup';
    $('#accountDialog').innerHTML=`<div class="account-mark product-mark" aria-hidden="true"></div><span class="tag">ACCESO OBLIGATORIO</span><h2 id="accountTitle">Portal de usuarios preparado</h2><p class="account-lead">Pulso ahora requiere una cuenta para estudiar. El portal está listo; falta conectar el proyecto seguro de autenticación para habilitar el registro público.</p><div class="account-benefits"><span>✓ Cuenta personal con nombre</span><span>✓ Progreso privado y sincronizado</span><span>✓ Recuperación segura de acceso</span></div><div class="activation-note"><b>Activación pendiente</b><span>La biblioteca permanecerá bloqueada hasta conectar el servicio de cuentas.</span></div>`;
    return;
  }
  renderAuthForm(mode,{notice});refreshAuthHealth();
}
function bindAccountClose(){$$('[data-close-account]').forEach(button=>button.onclick=closeAccount)}
const authModes={
  login:{title:'Bienvenido de nuevo',description:'Inicia sesión para acceder a tu biblioteca, historial y flashcards.',action:'Iniciar sesión'},
  register:{title:'Crea tu cuenta',description:'Confirma tu correo para guardar tu progreso y estudiar desde cualquier dispositivo.',action:'Crear cuenta'},
  reset:{title:'Recupera tu acceso',description:'Solicita un enlace para restablecer tu contraseña.',action:'Solicitar enlace'},
  resend:{title:'Confirma tu correo',description:'Solicita otro enlace de confirmación. Revisa también la carpeta de correo no deseado.',action:'Reenviar confirmación'}
};
function renderAuthForm(mode='login',{email='',notice=null}={}){
  const register=mode==='register';
  const hasPassword=register||mode==='login';
  const content=authModes[mode];
  const passwordField=hasPassword?`
    <div class="auth-field">
      <label for="authPassword">Contraseña</label>
      <div class="password-field">
        <input id="authPassword" name="password" type="password" autocomplete="${register?'new-password':'current-password'}" ${register?'minlength="8" aria-describedby="passwordHint"':''} required>
        <button type="button" data-toggle-password aria-pressed="false" aria-label="Mostrar contraseña">Mostrar</button>
      </div>
      ${register?'<small class="password-hint" id="passwordHint">Usa al menos 8 caracteres.</small>':''}
    </div>`:'';
  $('#accountDialog').innerHTML=`
    ${hasPassword?'<div class="auth-visual" aria-hidden="true"></div>':''}
    <div class="auth-entry">
    <div class="account-brand">${pulsoMark}<b>Pulso Study</b></div>
    ${hasPassword?`<div class="auth-switch" role="group" aria-label="Tipo de acceso">
      <button type="button" data-auth-mode="login" aria-pressed="${!register}">Entrar</button>
      <button type="button" data-auth-mode="register" aria-pressed="${register}">Crear una cuenta</button>
    </div>`:''}
    <h2 id="accountTitle" tabindex="-1">${content.title}</h2>
    <p class="account-lead">${content.description}</p>
    <div id="authServiceStatus" role="status" aria-live="polite"></div>
    ${notice?`<p class="form-message ${notice.error?'error':'success'}" role="${notice.error?'alert':'status'}">${esc(notice.text)}</p>`:''}
    <form id="authForm" class="account-form" novalidate>
      ${register?'<label>Nombre visible<input name="name" autocomplete="name" maxlength="48" required></label>':''}
      <label>Correo electrónico<input name="email" type="email" autocomplete="email" value="${esc(email)}" required></label>
      ${passwordField}
      <div class="form-message" id="authMessage" role="alert" hidden></div>
      <button class="secondary wide" type="submit">${content.action}</button>
    </form>
    ${hasPassword?`<details class="auth-help">
      <summary>Ayuda para entrar</summary>
      <div class="account-links"><button type="button" data-auth-mode="reset">Olvidé mi contraseña</button><button type="button" data-auth-mode="resend">Reenviar confirmación</button></div>
    </details>`:'<div class="account-links"><button type="button" data-auth-mode="login">Volver a iniciar sesión</button></div>'}
    </div>`;
  const form=$('#authForm');
  $$('[data-auth-mode]').forEach(button=>button.onclick=()=>{
    if(button.dataset.authMode===mode)return;
    renderAuthForm(button.dataset.authMode,{email:form.elements.email.value.trim()});
  });
  const toggle=$('[data-toggle-password]');
  if(toggle)toggle.onclick=()=>{
    const password=form.elements.password;
    const showing=password.type==='password';
    password.type=showing?'text':'password';
    toggle.textContent=showing?'Ocultar':'Mostrar';
    toggle.setAttribute('aria-label',showing?'Ocultar contraseña':'Mostrar contraseña');
    toggle.setAttribute('aria-pressed',String(showing));
  };
  form.onsubmit=event=>submitAuth(event,mode);
  paintAuthHealth();
  if(notice)$('#accountTitle').focus();
  else form.querySelector('input').focus();
}
async function submitAuth(event,mode){
  event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),message=$('#authMessage'),data=new FormData(form);
  const email=String(data.get('email')||'').trim(),password=String(data.get('password')||''),name=normalizeDisplayName(data.get('name')||'');
  message.hidden=true;
  const fail=(field,text)=>{message.textContent=text;message.hidden=false;field.focus()};
  if(!form.elements.email.validity.valid||!/^\S+@[^@]+\.[^@]+$/.test(email))return fail(form.elements.email,'Escribe un correo electrónico válido.');
  if(mode==='register'&&name.length<2)return fail(form.elements.name,'Escribe un nombre de al menos 2 caracteres.');
  if(mode==='register'&&password.length<8)return fail(form.elements.password,'La contraseña debe tener al menos 8 caracteres.');
  if(mode==='login'&&!password)return fail(form.elements.password,'Escribe tu contraseña.');
  if(button.disabled)return;
  const links=$$('[data-auth-mode]');
  links.forEach(link=>link.disabled=true);
  button.disabled=true;button.textContent='Un momento…';
  try{
    if(mode==='reset'||mode==='resend'){
      if(mode==='reset')await account.sendPasswordReset(email);
      else await account.resendConfirmation(email);
      renderAuthForm('login',{email,notice:{text:'Si el correo es elegible, recibirás un enlace. Revisa tu bandeja y el correo no deseado.'}});
      return;
    }
    const result=mode==='register'?await account.signUp({name,email,password}):await account.signIn({email,password});
    if(mode==='register'&&!result?.access_token){
      renderAuthForm('resend',{email,notice:{text:'Confirma tu correo para entrar. Si el sistema pudo enviarte el enlace, aparecerá en tu bandeja.'}});
      return;
    }
    if(!account.user?.id)throw new Error('Respuesta de autenticación incompleta.');
    accountGate=null;
    await activateAccount();
    closeAccount();
    if(syncStatus==='synced')toast(`Bienvenido, ${displayName()}. Tu progreso está sincronizado.`);
  }catch(error){
    const kind=authErrorKind(error);
    if(kind==='confirmation'){
      renderAuthForm('resend',{email,notice:{text:accountError(error),error:true}});
      return;
    }
    if(kind==='unavailable'){authHealth='offline';paintAuthHealth()}
    message.textContent=accountError(error);
    message.hidden=false;
  }finally{
    links.forEach(link=>link.disabled=false);
    if(button.isConnected){button.disabled=false;button.textContent=authModes[mode].action}
  }
}
function renderPasswordUpdate(){
  accountGate='recovery';setAppLocked(true);$('#accountOverlay').hidden=false;document.body.classList.add('modal-open');
  $('#accountDialog').innerHTML=`<div class="account-brand">${pulsoMark}<div><b>Pulso Study</b><small>Recuperación segura</small></div></div><span class="tag">NUEVA CONTRASEÑA</span><h2 id="accountTitle">Protege nuevamente tu cuenta</h2><p class="account-lead">El enlace fue validado. Elige una contraseña nueva de al menos 8 caracteres para volver a entrar.</p><form id="passwordUpdateForm" class="account-form" novalidate><label>Nueva contraseña<input name="password" type="password" autocomplete="new-password" minlength="8" placeholder="Mínimo 8 caracteres" required></label><label>Confirmar contraseña<input name="confirm" type="password" autocomplete="new-password" minlength="8" placeholder="Repite la contraseña" required></label><div class="form-message" id="passwordMessage" role="alert" hidden></div><button class="secondary wide" type="submit">Guardar contraseña y entrar</button></form><small class="privacy-note">Este paso solo está disponible desde un enlace de recuperación válido.</small>`;
  $('#passwordUpdateForm').onsubmit=submitPasswordUpdate;$('#passwordUpdateForm input').focus();
}
async function submitPasswordUpdate(event){
  event.preventDefault();const form=event.currentTarget,password=form.elements.password.value,confirmPassword=form.elements.confirm.value,message=$('#passwordMessage'),button=form.querySelector('button');
  message.hidden=true;
  if(password.length<8){message.textContent='La contraseña debe tener al menos 8 caracteres.';message.hidden=false;return}
  if(password!==confirmPassword){message.textContent='Las contraseñas no coinciden.';message.hidden=false;return}
  button.disabled=true;button.textContent='Guardando…';
  try{authUser=await account.updatePassword(password);accountGate=null;await activateAccount();closeAccount();toast('Contraseña actualizada. Ya puedes continuar estudiando.')}
  catch(error){console.error(error);message.textContent=accountError(error);message.hidden=false;button.disabled=false;button.textContent='Guardar contraseña y entrar'}
}
async function activateAccount(){
  authUser=account.user;if(!authUser)return;
  cloudProgressReady=false;
  setSyncStatus('syncing');
  const owner=authUser.id;
  const local=readState(userStoreKey(owner));
  const previous=state;
  const legacyOwner=localStorage.getItem('pulso-legacy-owner');
  state=local;
  try{
    const remote=await account.loadProgress();
    const userHasLocal=local.attempts.length||local.seenQuestions.length||local.customModules.length;
    const migrate=!remote&&!userHasLocal&&(!legacyOwner||legacyOwner===owner);
    state=normalizeState(remote?mergeProgress(local,remote):mergeProgress(migrate?previous:local,{}));
    localStorage.setItem(userStoreKey(owner),JSON.stringify(state));
    if(migrate&&!legacyOwner)localStorage.setItem('pulso-legacy-owner',owner);
    cloudProgressReady=true;
    if(remote&&JSON.stringify(normalizeState(remote))===JSON.stringify(state))setSyncStatus('synced');
    else await queueCloudSave(owner);
  }catch(error){
    console.error(error);
    setSyncStatus('error');
  }
  if(syncStatus==='error')toast('Entraste a tu cuenta. La sincronización sigue pendiente.');
  setAppLocked(false);applyTheme();updateChrome();renderDashboard();show('dashboard',homeTitle());
}
function renderProfileAccount(){
  const name=displayName();
  $('#accountDialog').innerHTML=`
    <button class="dialog-close" data-close-account aria-label="Cerrar">×</button>
    <div class="profile-hero">
      <span class="profile-avatar">${esc(initials())}</span>
      <div><span class="tag">MI CUENTA</span><h2 id="accountTitle">${esc(name)}</h2><p>${esc(authUser.email||'')}</p></div>
    </div>
    <div id="profileSync" class="sync-card">
      <span aria-hidden="true" data-sync-icon></span><div><b></b><small></small></div>
    </div>
    <button class="ghost wide" id="retryProgressSync" type="button" hidden>Reintentar sincronización</button>
    <form id="profileForm" class="account-form">
      <label>Nombre visible<input name="name" value="${esc(name)}" maxlength="48" autocomplete="name" required></label>
      <div class="form-message" id="profileMessage" role="alert" hidden></div>
      <button class="secondary wide" type="submit">Guardar nombre</button>
    </form>
    <div class="account-stats">
      <div><strong>${state.attempts.length}</strong><span>sesiones</span></div>
      <div><strong>${state.seenQuestions.length}</strong><span>preguntas vistas</span></div>
      <div><strong>${learningScore()}%</strong><span>dominio</span></div>
    </div>
    <button class="ghost wide danger-button" id="signOut">Cerrar sesión</button>`;
  bindAccountClose();$('#profileForm').onsubmit=updateProfileName;$('#signOut').onclick=signOutAccount;
  $('#retryProgressSync').onclick=scheduleCloudSave;
  setSyncStatus(syncStatus);
}
async function updateProfileName(event){
  event.preventDefault();const input=event.currentTarget.elements.name,message=$('#profileMessage'),button=event.currentTarget.querySelector('button'),name=normalizeDisplayName(input.value);
  if(name.length<2){message.textContent='Escribe un nombre de al menos 2 caracteres.';message.hidden=false;return}
  button.disabled=true;
  try{authUser=await account.updateName(name);updateAccountChrome();renderDashboard();$('#pageTitle').textContent=homeTitle();renderProfileAccount();toast('Nombre actualizado.')}
  catch(error){message.textContent=accountError(error);message.hidden=false;button.disabled=false}
}
async function signOutAccount(){
  const button=$('#signOut');button.disabled=true;button.textContent='Cerrando sesión…';
  clearTimeout(syncTimer);
  accountGate='signing-out';
  setAppLocked(true);
  if(syncStatus!=='synced')await queueCloudSave(authUser.id);
  await account.signOut();
  authUser=null;cloudProgressReady=false;accountGate='login';syncStatus='local';state=normalizeState();
  pdfFiles.clear();
  applyTheme();updateChrome();renderDashboard();show('dashboard',homeTitle());openAccount('login');
  toast('Sesión cerrada.');
}

function moduleCard(module,mode='quiz'){
  const isDeck=mode==='cards';
  const total=(isDeck?studyItems():questions()).filter(q=>q.module===module.id).length;
  const mastery=moduleProgress(module.id);
  const unlocked=isDeck?unlockedCards().filter(q=>q.module===module.id).length:0;
  const progress=isDeck?(total?Math.round(unlocked/total*100):0):mastery;
  const bundled=module===generalKnowledge&&!isDeck;
  const title=esc(module.title);
  return `<article class="module module-card ${bundled?'featured-module':''}">
    ${bundled?`<div class="module-preview" aria-hidden="true">
      <div class="editorial-cover"><span class="cover-title">Cultura<br>general</span><span class="cover-illustration"></span></div>
    </div>`:''}
    <div class="module-content">
      ${bundled?'':`<span class="app-icon module-symbol">${lineIcon(isDeck?'cards':'file')}</span>`}
      <h3>${title}</h3>
      <p>${isDeck?`${unlocked} de ${total} flashcards desbloqueadas`:esc(module.short)}</p>
      <div class="meta"><span>${total} ${isDeck?'tarjetas':'preguntas'}</span><span>${mastery}% de dominio</span></div>
      <div class="progress" role="progressbar" aria-label="${isDeck?'Tarjetas desbloqueadas':'Dominio'}" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><i style="width:${progress}%"></i></div>
      <div class="module-actions">
        <button class="secondary module-practice" type="button" data-${isDeck?'deck':'module'}="${esc(module.id)}" aria-label="${isDeck?'Estudiar':'Practicar'} ${title}">${isDeck?'Estudiar':'Practicar'}</button>
        ${bundled?`<a class="ghost module-pdf" href="${generalKnowledge.materialUrl}" target="_blank" rel="noopener">Leer PDF ${lineIcon('external')}</a>`:''}
        ${!isDeck&&!bundled?`<button class="delete-module" type="button" data-delete-module="${esc(module.id)}">Eliminar PDF</button>`:''}
      </div>
    </div>
  </article>`;
}
function bindModuleCards(){
  $$('[data-module]').forEach(button=>button.onclick=()=>openSetup(button.dataset.module));
  $$('[data-upload]').forEach(button=>button.onclick=()=>$('#fileInput').click());
  $$('[data-delete-module]').forEach(button=>button.onclick=event=>{event.stopPropagation();removeCustomModule(button.dataset.deleteModule)});
}

function renderDashboard(){
  const summary=stats(),recent=state.attempts[0],due=dueCards().length;
  const allModules=modules();
  const nextModule=allModules.find(module=>module.id===recent?.module)||generalKnowledge;
  const nextTip=due?`Tienes ${due} ${due===1?'tarjeta pendiente':'tarjetas pendientes'}. Inclúyelas en tu próxima sesión.`
    : `Sigue con ${nextModule.title} o arma un plan con el tiempo que tengas hoy.`;
  const reviewCount=reviewQueue().length;
  $('#dashboard').innerHTML=`
    <div class="home-hero">
      <div class="home-hero-content">
        <h2>Tu próxima sesión</h2>
        <p>${esc(nextTip)}</p>
        <div class="home-hero-actions">
          <button type="button" class="secondary" data-study-now>Estudiar ahora ${lineIcon('arrow')}</button>
          <button type="button" class="home-hero-link" id="homeNext">${due?'Ver tarjetas pendientes':'Practicar '+esc(nextModule.title)}</button>
        </div>
      </div>
    </div>
    <div class="study-shortcuts" aria-label="Herramientas de estudio">
      <button class="study-shortcut" id="directReview" type="button"><span class="app-icon">${lineIcon('repeat')}</span><span><b>Repaso</b><small>${reviewCount?`${reviewCount} ${reviewCount===1?'concepto pendiente':'conceptos pendientes'}`:'Al día'}</small></span><span class="shortcut-arrow">${lineIcon('arrow')}</span></button>
      <button class="study-shortcut" id="directExam" type="button"><span class="app-icon">${lineIcon('clock')}</span><span><b>Simulacro</b><small>Resultados al entregar</small></span><span class="shortcut-arrow">${lineIcon('arrow')}</span></button>
      <button class="study-shortcut" id="directClasses" type="button"><span class="app-icon">${lineIcon('people')}</span><span><b>Clases</b><small>Entra con un código</small></span><span class="shortcut-arrow">${lineIcon('arrow')}</span></button>
    </div>
    <div class="home-overview">
      <div>
        <div class="section-head"><div><h2>Tu material</h2></div><button type="button" class="text-btn" data-all>Ver biblioteca ${lineIcon('arrow')}</button></div>
        ${moduleCard(generalKnowledge)}
      </div>
      <div>
        <div class="section-head"><div><h2>Tu progreso</h2></div></div>
        <dl class="progress-overview">
          <div><dt>Dominio continuo</dt><dd>${learningScore()}%</dd></div>
          <div><dt>Precisión</dt><dd>${summary.accuracy}%</dd></div>
          <div><dt>Tarjetas desbloqueadas</dt><dd>${unlockedCards().length}</dd></div>
          <div><dt>Sesiones completadas</dt><dd>${summary.attempts}</dd></div>
        </dl>
        ${weeklyActivity()}
      </div>
    </div>`;
  bindModuleCards();
  $('[data-study-now]').onclick=openStudyPlanner;
  $('#homeNext').onclick=due?renderFlashcards:()=>openSetup(nextModule.id);
  $('#directReview').onclick=renderMistakes;
  $('#directExam').onclick=()=>openExamSetup();
  $('#directClasses').onclick=openClasses;
  $('[data-all]').onclick=renderLibrary;
}
function topicOptions(items,allLabel='Todos los temas'){
  return (allLabel?`<option value="all">${allLabel}</option>`:'')+
    items.map(module=>`<option value="${esc(module.id)}">${esc(module.title)}</option>`).join('');
}

function openStudyPlanner(){
  activePlan=null;
  show('studyPlan','Estudiar ahora','Tu sesión de hoy');
  const view=$('#studyPlan');
  view.innerHTML=`
    <form class="setup-card lesson-setup" id="studyPlanForm">
      <h2>Prepara tu sesión</h2>
      <p>El tiempo es aproximado. Puedes responder y leer a tu ritmo.</p>
      <div class="lesson-controls">
        <label for="planMinutes">Tiempo disponible<select id="planMinutes"><option value="5">5 minutos</option><option value="10" selected>10 minutos</option><option value="20">20 minutos</option></select></label>
        <label for="planModule">Tema<select id="planModule">${topicOptions(modules())}</select></label>
      </div>
      <div id="planPreview" class="lesson-summary" aria-live="polite"></div>
      <button class="secondary wide" type="submit">Empezar mi plan</button>
    </form>`;
  const form=$('#studyPlanForm');
  const build=()=>makeStudyPlan({
    minutes:Number($('#planMinutes').value),module:$('#planModule').value,
    questions:questions(),reviewQuestions:studyItems(),cases:reviewEvidence(),due:dueCards(),mistakes:state.mistakes,seen:state.seenQuestions
  });
  const labels={cases:'casos nuevos para tus errores',cards:'flashcards pendientes',fresh:'preguntas sin ver'};
  const update=()=>{
    const plan=build();
    $('#planPreview').innerHTML=plan.steps.length
      ? plan.steps.map(step=>`<span><b>${step.items.length}</b> ${labels[step.kind]}</span>`).join('')
      : 'Estás al día en este tema. Puedes elegir otro o abrir un cuestionario desde la biblioteca.';
    form.querySelector('button').disabled=!plan.steps.length;
  };
  form.onchange=update;
  form.onsubmit=event=>{
    event.preventDefault();
    const plan=build();
    if(!plan.steps.length)return;
    activePlan={...plan,index:0,completed:[]};
    startPlanStep();
  };
  update();
}

function home(){
  activePlan=null;
  renderDashboard();
  show('dashboard',homeTitle());
}

function startPlanStep(){
  const step=activePlan?.steps[activePlan.index];
  if(!step)return;
  if(step.kind==='cards')startCards(step.items,true);
  else beginQuiz(buildQuestionSet(step.items,step.items.length),{
    module:activePlan.module,mode:step.kind==='cases'?'review':'study',inPlan:true
  });
}
function advancePlan(detail){
  if(!activePlan)return;
  activePlan.completed.push(detail);
  activePlan.index+=1;
  if(activePlan.index<activePlan.steps.length){startPlanStep();return}
  const result=activePlan;
  activePlan=null;
  const practiced=result.completed.reduce((sum,step)=>sum+step.items,0);
  const answered=result.completed.reduce((sum,step)=>sum+(step.answered||0),0);
  const correct=result.completed.reduce((sum,step)=>sum+(step.correct||0),0);
  const cards=practiced-answered;
  show('result','Plan completado','Tu sesión de hoy');
  $('#result').innerHTML=`<div class="result-card"><h2>${practiced} ejercicios completados</h2>
    <div class="lesson-summary">${answered?`<span><b>${correct}/${answered}</b> respuestas correctas</span>`:''}
      ${cards?`<span><b>${cards}</b> flashcards repasadas</span>`:''}</div>
    <p>${reviewQueue().length?'Todavía tienes conceptos que puedes reforzar desde Repaso.':'Tus repasos están al día.'}</p>
    <div class="result-actions"><button class="secondary" id="planHome">Volver al inicio</button><button class="ghost" id="planReview">Ver repaso</button></div>
  </div>`;
  $('#planHome').onclick=home;
  $('#planReview').onclick=renderMistakes;
}
function renderLibrary(){
  show('library','Biblioteca','Tu material de estudio');
  const personal=state.customModules;
  $('#library').innerHTML=`<div class="library-layout">
    <div class="section-head"><div><h2>Material inicial</h2></div></div>
    ${moduleCard(generalKnowledge)}
    <div class="section-head library-personal"><div><h2>Mis PDFs</h2></div><button type="button" class="ghost compact-upload" data-upload>${lineIcon('plus')} Añadir PDF</button></div>
    ${personal.length?`<div class="modules">${personal.map(module=>moduleCard(module)).join('')}</div>`
      :'<p class="library-empty">Tus archivos aparecerán aquí cuando añadas un PDF.</p>'}
  </div>`;
  bindModuleCards();
}

function openSetup(id){
  session.module=id;
  session.difficulty='all';
  session.count=10;
  session.mode='study';
  show('setup','Configura tu sesión','Aprende a tu ritmo');
  const module=id==='all'?{title:'Quiz combinado',source:'Todos tus materiales'}:modules().find(item=>item.id===id);
  if(!module){toast('Ese módulo ya no está disponible.');renderLibrary();return}
  const focused=questions().filter(question=>id==='all'||question.module===id);
  const maxCount=Math.min(40,focused.length);
  const choices=[
    ['all','Adaptativa','Combina niveles'],
    ['easy','Fácil','Recuerdo'],
    ['medium','Media','Aplicación'],
    ['hard','Difícil','Análisis'],
    ['exam','Examen','Síntesis']
  ];
  const mixes={
    easy:['fácil','fáciles'],medium:['media','medias'],hard:['difícil','difíciles'],exam:['de examen','de examen']
  };
  session.count=Math.min(10,maxCount);
  $('#setup').innerHTML=`
    <div class="session-builder">
      <div class="builder-options">
        <div class="builder-topic">
          <span class="app-icon">${lineIcon('book')}</span>
          <div><h2>${esc(module.title)}</h2><p>${esc(module.source||'Material local')}</p></div>
        </div>
        <fieldset class="builder-field">
          <legend>Modo</legend>
          <div class="mode-options builder-modes">
            <button type="button" class="mode-option selected" data-mode="study"><b>${lineIcon('book')} Estudio</b><small>Explicación inmediata, sin tiempo</small></button>
            <button type="button" class="mode-option" data-mode="challenge"><b>${lineIcon('trend')} Reto</b><small>Puntos extra por tu racha</small></button>
          </div>
        </fieldset>
        <fieldset class="builder-field">
          <legend>Dificultad</legend>
          <div class="segments builder-levels" id="difficulties">
            ${choices.map(([level,title,help])=>`<button type="button" data-v="${level}"${level==='all'?' class="selected"':''}>${title}<small>${help}</small></button>`).join('')}
          </div>
          <p class="filter-note" id="filterNote"></p>
        </fieldset>
        <div class="builder-field builder-length">
          <div><label for="count">Número de preguntas</label><output id="countValue" for="count">${session.count}</output></div>
          <input id="count" type="range" min="1" max="${Math.max(1,maxCount)}" step="1" value="${Math.max(1,session.count)}" aria-describedby="countLimits"${maxCount?'':' disabled'}>
          <p id="countLimits" class="range-labels"><span>1</span><span>${maxCount} máximo</span></p>
        </div>
      </div>
      <div class="builder-preview">
        <div id="sessionSummary" aria-live="polite"></div>
        <button class="secondary wide" id="start" type="button"${maxCount?'':' disabled'}>Comenzar sesión ${lineIcon('arrow')}</button>
      </div>
    </div>`;
  const updateSummary=()=>{
    const preview=buildAdaptiveQuestionSet(focused,session.count,{module:id,difficulty:session.difficulty,priorityIds:Object.keys(state.mistakes),seenIds:state.seenQuestions},()=>.37);
    const mix=describeQuestionMix(preview);
    const level=choices.find(([value])=>value===session.difficulty)?.[1];
    $('#sessionSummary').innerHTML=`<p class="builder-mode-name">${modeLabel(session.mode)} · ${level}</p>
      <h3>${preview.length} ${preview.length===1?'pregunta':'preguntas'}</h3>
      <p class="builder-mix">${Object.entries(mix).filter(([,count])=>count)
        .map(([kind,count])=>`${count} ${mixes[kind][count===1?0:1]}`).join(' · ')||'Este material aún no tiene preguntas.'}</p>`;
    $('#filterNote').textContent=session.difficulty==='all'
      ? 'Prioriza tus errores y las preguntas sin ver.'
      : preview.length>mix[session.difficulty]
        ? 'Se añadirán preguntas de otros niveles para completar la cantidad elegida.'
        : '';
  };
  $$('#difficulties button').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.classList.contains('selected')));
    button.onclick=()=>{
      $$('#difficulties button').forEach(item=>{item.classList.remove('selected');item.setAttribute('aria-pressed','false')});
      button.classList.add('selected');
      button.setAttribute('aria-pressed','true');
      session.difficulty=button.dataset.v;
      updateSummary();
    };
  });
  $('#count').oninput=event=>{session.count=+event.target.value;$('#countValue').value=event.target.value;updateSummary()};
  $$('[data-mode]').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.classList.contains('selected')));
    button.onclick=()=>{
      $$('[data-mode]').forEach(item=>{item.classList.remove('selected');item.setAttribute('aria-pressed','false')});
      button.classList.add('selected');
      button.setAttribute('aria-pressed','true');
      session.mode=button.dataset.mode;
      updateSummary();
    };
  });
  $('#start').onclick=startQuiz;
  updateSummary();
}
function startQuiz(){
  const available=questions().filter(question=>session.module==='all'||question.module===session.module);if(!available.length){toast('Todavía no hay preguntas disponibles en este tema.');return}
  const requested=Math.max(1,Math.min(40,Number($('#count')?.value)||session.count));session.count=requested;
  const total=Math.min(requested,available.length);if(total<requested)toast(`Este tema contiene ${total} preguntas únicas. No se mezclarán otros temas.`);
  const items=buildAdaptiveQuestionSet(available,total,{module:session.module,difficulty:session.difficulty,priorityIds:Object.keys(state.mistakes),seenIds:state.seenQuestions});
  if(items.length!==total){toast('No fue posible construir la cantidad exacta sin repetir preguntas.');return}
  beginQuiz(items,{module:session.module,mode:session.mode,difficulty:session.difficulty});
}

function openExamSetup(module='all'){
  activePlan=null;
  const bank=evidenceBank();
  show('examSetup','Simulacro de examen','Prueba lo que puedes aplicar');
  $('#examSetup').innerHTML=`
    <form class="setup-card lesson-setup" id="examForm">
      <h2>Configura el simulacro</h2>
      <p>Responde sin pistas. Al entregar verás tu calificación, por qué funciona cada opción y las páginas que la respaldan.</p>
      <div class="lesson-controls">
        <label for="examModule">Tema<select id="examModule">${topicOptions(modules().filter(item=>examPool(bank,item.id).length),'Todos los temas')}</select></label>
        <label for="examCount">Preguntas<input id="examCount" type="number" value="10" min="1" inputmode="numeric" required></label>
      </div>
      <label class="lesson-check"><input id="examTimed" type="checkbox"> Usar cuenta regresiva</label>
      <p id="examAvailability" aria-live="polite"></p>
      <button class="secondary wide" type="submit">Comenzar simulacro</button>
    </form>`;
  const form=$('#examForm'),scope=$('#examModule'),count=$('#examCount');
  if([...scope.options].some(item=>item.value===module))scope.value=module;
  const update=(clamp=false)=>{
    const max=Math.min(40,examPool(bank,scope.value).length);
    count.max=max;
    if(clamp&&Number(count.value)>max)count.value=max;
    const seconds=Math.ceil(Number(count.value)*75/60);
    $('#examAvailability').textContent=`${max} preguntas disponibles con páginas verificables.${$('#examTimed').checked&&seconds?' Tiempo: '+seconds+' min.':''}`;
    form.querySelector('button').disabled=max===0;
  };
  form.oninput=()=>update();
  scope.onchange=()=>update(true);
  update(true);
  form.onsubmit=event=>{
    event.preventDefault();
    const requested=Number(count.value);
    const items=selectExamQuestions(bank,scope.value,requested,state.seenQuestions);
    if(items.length!==requested||!requested){toast('Selecciona una cantidad disponible para ese tema.');return}
    beginQuiz(items,{module:scope.value,mode:'exam',difficulty:'exam',minutes:$('#examTimed').checked?Math.ceil(requested*75/60):0});
  };
}

function beginQuiz(items,{module='all',mode='study',difficulty='all',inPlan=false,minutes=0}={}){
  clearInterval(examTimer);
  if(!inPlan)activePlan=null;
  session={module,mode,difficulty,count:items.length,questions:items,index:0,score:0,streak:0,maxStreak:0,
    answers:[],answered:false,mix:describeQuestionMix(items),inPlan,finished:false,
    selections:[],deadline:minutes?Date.now()+minutes*60_000:0};
  show('quiz',mode==='exam'?'Simulacro en curso':'Sesión en curso',inPlan?`Plan de hoy · ${activePlan.index+1}/${activePlan.steps.length}`:modeLabel(mode));
  renderQuestion();
  if(session.deadline)examTimer=setInterval(paintExamTime,300);
}

function paintExamTime(){
  if(!session.deadline||session.finished)return;
  const remaining=Math.max(0,Math.ceil((session.deadline-Date.now())/1000));
  if($('#examClock'))$('#examClock').textContent=`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`;
  if(!remaining)finishQuiz();
}

function sourceButton(q){
  return q.sourcePages?.length?`<button class="text-btn reference-button" type="button" data-source>Consultar PDF · ${q.sourcePages.length===1?'página':'págs.'} ${q.sourcePages.join(', ')}</button>`:'';
}

function evidenceDetails(q){
  return q.rationales?.length?`<ol class="option-reasons" type="A">${q.options.map((option,i)=>`
    <li class="${i===q.answer?'correct-reason':''}"><b>${esc(option)}</b><p>${esc(q.rationales[i])}</p></li>`).join('')}</ol>`:'';
}

function openSource(q){
  const module=moduleById(q.module);
  if(!q.sourcePages?.length||!module)return;
  const dialog=$('#sourceDialog');
  $('#sourceTitle').textContent=module.source;
  $('#sourcePages').textContent=`Páginas del PDF original: ${q.sourcePages.join(', ')}`;
  $('#sourceEvidence').textContent=q.explanation;
  const links=$('#sourceLinks');
  let url;
  const showLinks=href=>{
    links.replaceChildren(...q.sourcePages.map(page=>{
      const a=document.createElement('a');a.className='text-btn';a.target='_blank';a.rel='noopener';
      a.href=`${href}#page=${page}`;a.textContent=`Abrir página ${page}`;return a;
    }));
  };
  const showFile=file=>{
    if(url)URL.revokeObjectURL(url);
    url=URL.createObjectURL(file);
    showLinks(url);
  };
  links.replaceChildren();
  const input=$('#sourcePdf');
  const bundled=module===generalKnowledge;
  input.hidden=bundled;
  $('#sourceDialog label[for="sourcePdf"]').hidden=bundled;
  if(bundled)showLinks(generalKnowledge.materialUrl);
  const stored=pdfFiles.get(module.id);
  if(stored)showFile(stored);
  input.value='';
  input.onchange=()=>{
    const file=input.files[0];
    if(!file)return;
    if(file.name!==module.source){
      links.textContent=`Selecciona el PDF «${module.source}» para usar estas referencias.`;
      return;
    }
    pdfFiles.set(module.id,file);
    showFile(file);
  };
  dialog.onclose=()=>{input.value='';if(url)setTimeout(()=>URL.revokeObjectURL(url),30_000)};
  dialog.showModal();
}
function renderQuestion(){
  const q=session.questions[session.index];
  const module=moduleById(q.module);
  const level=difficultyLabel(q.difficulty);
  const exam=session.mode==='exam';
  const challenge=session.mode==='challenge';
  const longOptions=q.options.some(option=>option.length>78);
  session.answered=false;
  const quizLength=session.questions.length;
  const last=session.index===quizLength-1;
  $('#quiz').innerHTML=`
    <div class="quiz-shell" data-quiz-mode="${session.mode}">
      <div class="quiz-top quiz-toolbar">
        <button type="button" class="ghost" id="quit" aria-label="Salir del cuestionario">×</button>
        <div class="question-progress">
          <span>Pregunta <b>${session.index+1}</b> de ${quizLength}</span>
          <div class="quiz-progress" role="progressbar" aria-label="Progreso de la sesión" aria-valuemin="1" aria-valuemax="${quizLength}" aria-valuenow="${session.index+1}">
            <i style="width:${(session.index+1)/quizLength*100}%"></i>
          </div>
        </div>
        ${exam?`<div class="quiz-tools">
          ${session.deadline?'<div class="exam-time"><span>Tiempo restante</span><b id="examClock" role="timer"></b></div>':''}
          <button class="ghost" id="submitExam" type="button">${lineIcon('check')} Entregar examen</button></div>`:''}
        ${!exam?`<div class="quiz-tools quiz-tally ${challenge?'':'study-tally'}" aria-label="Puntaje de la sesión">
          <span class="streak-current">${lineIcon('trend')} <b id="streak">${session.streak}</b> racha</span>
          <span><b id="score">${session.score}</b> pts</span></div>`:''}
      </div>
      <div class="question-card">
        <div class="question-context"><span class="topic">${esc(module?.title||'Módulo personal')}</span><span class="question-level">${level}</span></div>
        <h2 id="questionText" tabindex="-1">${esc(q.text)}</h2>
        <div class="answers${longOptions?' answers-long':''}" role="group" aria-labelledby="questionText">
          ${q.options.map((option,index)=>`<button type="button" class="answer" data-answer="${index}" ${exam?'aria-pressed="false"':''}
            aria-labelledby="option-${index}-letter option-${index}-text">
            <b id="option-${index}-letter">${String.fromCharCode(65+index)}</b>
            <span class="answer-copy" id="option-${index}-text">${esc(option)}</span>
            <span class="answer-mark" id="option-${index}-mark" hidden></span>
          </button>`).join('')}
        </div>
        <p class="keyboard-hint">A–D o 1–4 para responder · Enter para continuar</p>
        ${exam?'':`<div class="explain" id="explain" role="status" aria-live="polite"><div class="answer-feedback"><span class="app-icon" id="feedbackIcon" aria-hidden="true">✓</span><div>
          <strong id="feedbackTitle">Explicación</strong><div id="correctAnswer"></div>
          <p>${esc(q.explanation)}</p>${sourceButton(q)}
        </div></div></div>`}
      </div>
      <div class="quiz-dock" id="quizDock" hidden>
        <button class="secondary" type="button" id="next">${last?(exam?'Entregar y ver resultados':'Ver resultados'):'Siguiente pregunta'} ${lineIcon('arrow')}</button>
      </div>
    </div>`;
  $$('[data-answer]').forEach(button=>button.onclick=()=>answerQuestion(Number(button.dataset.answer)));
  if($('[data-source]'))$('[data-source]').onclick=()=>openSource(q);
  $('#next').onclick=nextQuestion;
  $('#quit').onclick=()=>{if(confirm(session.inPlan?'¿Salir del plan? Se conservará el progreso ya registrado.':'¿Salir de esta sesión? El intento actual no se guardará.'))home()};
  if(exam){
    $('#submitExam').onclick=()=>{
      const unanswered=quizLength-session.selections.filter(Number.isInteger).length;
      if(!unanswered||confirm(`Quedan ${unanswered} sin responder. ¿Entregar el simulacro?`))finishQuiz();
    };
    paintExamTime();
  }
  window.scrollTo({top:0,behavior:'instant'});
  $('#questionText')?.focus({preventScroll:true});
}

function showQuizAction(feedback=null){
  const dock=$('#quizDock');
  dock.hidden=false;
  if(feedback)$('#next').focus({preventScroll:true});
  if(feedback&&matchMedia('(max-width: 620px)').matches&&
      feedback.getBoundingClientRect().top+70>dock.getBoundingClientRect().top){
    feedback.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
}

function paintAnswerMark(button,index,label){
  const mark=button.querySelector('.answer-mark');
  mark.textContent=label;
  mark.hidden=!label;
  if(label)button.setAttribute('aria-describedby',`option-${index}-mark`);
  else button.removeAttribute('aria-describedby');
}

function recordOutcome(q,correct){
  state.reviewUpdatedAt[q.id]=Date.now();
  if(!state.seenQuestions.includes(q.id))state.seenQuestions.push(q.id);
  if(correct){
    delete state.mistakes[q.id];
    if(!state.cardProgress[q.id])state.cardProgress[q.id]={...scheduleCard({},'hard'),lastSource:'quiz'};
  }else{
    state.mistakes[q.id]=(state.mistakes[q.id]||0)+1;
    state.cardProgress[q.id]={...scheduleCard(state.cardProgress[q.id],'again'),due:Date.now(),lastSource:'quiz'};
  }
  if(q.reviewOf){
    state.reviewUpdatedAt[q.reviewOf]=Date.now();
    if(correct)delete state.mistakes[q.reviewOf];
    else state.mistakes[q.reviewOf]=(state.mistakes[q.reviewOf]||0)+1;
    state.cardProgress[q.reviewOf]={...scheduleCard(state.cardProgress[q.reviewOf],correct?'good':'again'),lastSource:'quiz'};
  }
}
function scoreAnswer(correct){
  const streak=updateStreak(session.streak,state.streak,correct);
  session.streak=streak.current;
  session.maxStreak=Math.max(session.maxStreak,session.streak);
  state.streak=streak.best;
  if(correct)session.score+=session.mode==='challenge'?100+Math.min(100,Math.max(0,session.streak-1)*15):100;
}
function recordClassResult(result){
  if(!authUser||!result.items?.length||!Array.isArray(result.marks)||!Array.isArray(result.choices)||
    state.processedClassChallenges.includes(result.id))return;
  const verified=new Map(seedQuestions.filter(q=>q.module===result.topic).map(q=>[q.id,q]));
  const missedIds=[];
  let current=0,bestStreak=0,answered=0;
  result.items.forEach((item,index)=>{
    const question=verified.get(item.id),choice=result.choices[index];
    if(!question||question.text!==item.text||!item.options?.every(option=>question.options.includes(option))||
      !Number.isInteger(choice)||choice<0||choice>=item.options.length){current=0;return}
    const correct=item.options[choice]===question.options[question.answer];
    if(correct!==result.marks[index]){current=0;return}
    answered++;
    recordOutcome(question,correct);
    if(!correct)missedIds.push(question.id);
    const streak=updateStreak(current,state.streak,correct);
    current=streak.current;state.streak=streak.best;bestStreak=Math.max(bestStreak,current);
  });
  state.processedClassChallenges.push(result.id);
  if(answered){
    const correct=answered-missedIds.length;
    state.moduleStats[result.topic]??={correct:0,total:0};
    state.moduleStats[result.topic].total+=answered;
    state.moduleStats[result.topic].correct+=correct;
    state.attempts.unshift({id:`class:${result.id}`,date:new Date().toISOString(),module:result.topic,mode:'class',
      difficulty:'exam',answered,correct,total:result.count,score:correct*100,bestStreak,missedIds});
    state.attempts=state.attempts.slice(0,50);
    markStudyDay('practice');
  }
  save();updateChrome();
}
function answerQuestion(selected){
  if(session.finished)return;
  const q=session.questions[session.index];
  const exam=session.mode==='exam';
  if((session.answered&&!exam)||!Number.isInteger(selected)||selected<0||selected>=q.options.length)return;
  session.answered=true;
  if(exam){
    session.selections[session.index]=selected;
    $$('[data-answer]').forEach((button,index)=>{
      button.classList.toggle('exam-selected',index===selected);
      button.setAttribute('aria-pressed',String(index===selected));
      paintAnswerMark(button,index,index===selected?'Marcada':'');
    });
    showQuizAction();
    return;
  }
  const correct=selected===q.answer;
  scoreAnswer(correct);
  session.answers.push({id:q.id,module:q.module,correct,selected});
  recordOutcome(q,correct);
  save();updateChrome();
  $$('[data-answer]').forEach((button,index)=>{
    button.disabled=true;
    if(index===q.answer)button.classList.add('correct');
    if(index===selected&&!correct)button.classList.add('wrong');
    paintAnswerMark(button,index,index===q.answer?'Correcta':index===selected?'Tu respuesta':'');
  });
  $('#score').textContent=session.score;
  $('#streak').textContent=session.streak;
  $('#feedbackIcon').textContent=correct?'✓':'↻';
  $('#feedbackTitle').textContent=correct?'Respuesta correcta':'Revisa la respuesta';
  $('#correctAnswer').innerHTML=correct?'':'<b>Respuesta correcta:</b> '+esc(q.options[q.answer]);
  const feedback=$('#explain');
  feedback.classList.add('show',correct?'feedback-correct':'feedback-incorrect');
  showQuizAction(feedback);
}
function nextQuestion(){
  if(!session.answered||session.finished)return;
  session.index+=1;
  if(session.index<session.questions.length)renderQuestion();
  else finishQuiz();
}
function finishQuiz(){
  if(session.finished)return;
  session.finished=true;
  clearInterval(examTimer);
  const exam=session.mode==='exam';
  if(exam){
    session.answers=scoreExam(session.questions,session.selections);
    session.answers.forEach((answer,index)=>{
      scoreAnswer(answer.correct);
      if(Number.isInteger(answer.selected))recordOutcome(session.questions[index],answer.correct);
    });
  }
  const correct=session.answers.filter(item=>item.correct).length;
  const total=session.questions.length;
  const answered=session.answers.filter(item=>Number.isInteger(item.selected)).length;
  const unmarked=total-answered;
  const errors=answered-correct;
  const percent=Math.round(correct/total*100),byModule={};
  session.answers.forEach(answer=>{
    byModule[answer.module]??={correct:0,total:0};
    byModule[answer.module].correct+=Number(answer.correct);
    byModule[answer.module].total+=1;
  });
  Object.entries(byModule).forEach(([id,value])=>{
    state.moduleStats[id]??={correct:0,total:0};
    state.moduleStats[id].correct+=value.correct;
    state.moduleStats[id].total+=value.total;
    const allIds=questions().filter(q=>q.module===id).map(q=>q.id);
    const seenCount=allIds.filter(qid=>state.seenQuestions.includes(qid)).length;
    if(allIds.length&&session.module===id&&seenCount>=Math.min(40,allIds.length)&&!state.completedModules.includes(id))state.completedModules.push(id);
  });
  const missedIds=session.answers.filter(item=>!item.correct&&Number.isInteger(item.selected)).map(item=>item.id);
  state.attempts.unshift({id:crypto.randomUUID(),date:new Date().toISOString(),module:session.module,mode:session.mode,
    difficulty:session.difficulty,answered,correct,total,score:session.score,bestStreak:session.maxStreak,mix:session.mix,missedIds});
  state.attempts=state.attempts.slice(0,50);
  if(answered)markStudyDay(session.mode==='review'?'review':'practice');
  save();updateChrome();
  if(session.inPlan){advancePlan({items:total,answered:total,correct});return}
  show('result',exam?'Resultado del simulacro':'Sesión completada','Tus resultados');
  const detail=exam?session.questions.map((q,i)=>{
    const answer=session.answers[i];
    const status=answer.correct?'Correcta':Number.isInteger(answer.selected)?'Incorrecta':'Sin responder';
    return `<details class="exam-result-item"><summary>${i+1}. ${esc(q.text)} <b>${status}</b></summary>
      <div><p><b>Tu respuesta:</b> ${esc(q.options[answer.selected]||'Sin responder')}</p>
      ${evidenceDetails(q)}${sourceButton(q).replace('data-source',`data-exam-source="${i}"`)}</div></details>`;
  }).join(''):'';
  const missed=new Set(missedIds);
  const concepts=new Map();
  for(const question of session.questions.filter(q=>missed.has(q.id))){
    const key=`${question.module}:${question.concept||question.id}`;
    if(!concepts.has(key))concepts.set(key,question);
  }
  const reviewPreview=errors?`<details class="result-review-preview">
    <summary>Ver conceptos para reforzar</summary>
    <ul>${[...concepts.values()].map(q=>`<li><b>${esc((q.module===generalKnowledge.id&&q.concept)||moduleById(q.module)?.title||'Módulo personal')}</b><span>${esc(q.text)}</span></li>`).join('')}</ul>
  </details>`:'';
  const totals=[
    ['correct',correct,correct===1?'correcta':'correctas'],['review',errors,'para repasar'],['unmarked',unmarked,'sin responder']
  ];
  const mixLabels={easy:['fácil','fáciles'],medium:['media','medias'],hard:['difícil','difíciles'],exam:['de examen','de examen']};
  const retry=exam?'Nuevo simulacro':session.mode==='review'?'Volver al repaso':'Intentar de nuevo';
  $('#result').innerHTML=`
    <div class="study-result">
      <p class="result-context">${esc(session.module==='all'?'Sesión combinada':moduleById(session.module)?.title||'Módulo personal')} · ${modeLabel(session.mode)}</p>
      <h2>${exam?'Tu calificación':'Así te fue'}</h2>
      <div class="result-overview">
        <div class="result-percent"><strong>${percent}%</strong><span>de aciertos</span></div>
        <div class="result-breakdown">
          <div class="result-meter" role="img" aria-label="${correct} ${correct===1?'acierto':'aciertos'} de ${total} ${total===1?'pregunta':'preguntas'}, ${errors} ${errors===1?'error':'errores'} y ${unmarked} sin responder">
            ${totals.filter(([,count])=>count).map(([key,count])=>`<i class="result-mark ${key}" style="flex:${count}"></i>`).join('')}
          </div>
          <ul class="result-counts">${totals.filter(([key,count])=>key!=='unmarked'||count).map(([key,count,label])=>`<li><i class="result-mark ${key}" aria-hidden="true"></i> ${count} ${label}</li>`).join('')}</ul>
        </div>
      </div>
      ${exam?'':`<p class="result-session-stats">${session.score} puntos · Mejor racha de la sesión ${session.maxStreak}</p>`}
      <div class="study-result-actions">
        ${errors?`<button class="secondary" id="reviewMissed">Repasar ${errors} ${errors===1?'error':'errores'}</button>`:''}
        <button class="${errors||!exam?'ghost':'secondary'}" id="again">${retry}</button>
        <button class="${!errors&&!exam?'secondary':'ghost'}" id="goCards">Ver flashcards</button>
        <button class="ghost" id="home">Ir al inicio</button>
      </div>
      ${reviewPreview}
      ${exam?'':`<div class="session-summary">${Object.entries(session.mix).filter(([,count])=>count).map(([level,count])=>`<span>${count} ${mixLabels[level][count===1?0:1]}</span>`).join('')}</div>`}
    </div>
    ${detail?`<div class="exam-results"><h2>Revisión por pregunta</h2>${detail}</div>`:''}`;
  $('#again').onclick=exam?()=>openExamSetup(session.module):session.mode==='review'?renderMistakes:startQuiz;
  if(missedIds.length)$('#reviewMissed').onclick=()=>openReviewCases(missedIds);
  $('#goCards').onclick=renderFlashcards;
  $('#home').onclick=home;
  const results=session.questions;
  $$('[data-exam-source]').forEach(button=>button.onclick=()=>openSource(results[Number(button.dataset.examSource)]));
}

function openReviewCases(ids){
  const chosen=new Set(ids||Object.keys(state.mistakes));
  const originals=studyItems().filter(q=>chosen.has(q.id));
  const cases=selectReviewCases(originals,reviewEvidence(),state.mistakes,state.seenQuestions);
  if(cases.length){
    beginQuiz(buildQuestionSet(cases,cases.length),{mode:'review',difficulty:'exam'});
    return;
  }
  if(originals.length){
    toast('No hay otro caso verificado para estos conceptos. Puedes reforzarlos con flashcards.');
    startCards(originals);
  }else renderMistakes();
}
function renderFlashcards(){
  show('flashcards','Flashcards','Aprendizaje continuo');
  const unlocked=unlockedCards(),queue=reviewQueue();
  const decks=[...modules(),...seedModules.filter(module=>unlocked.some(q=>q.module===module.id))];
  const title=queue.length?`${queue.length} ${queue.length===1?'tarjeta por repasar':'tarjetas por repasar'}`:unlocked.length?'Estás al día':'Empieza con tu primer quiz';
  const help=queue.length?'Refuerza los conceptos difíciles y las tarjetas que ya toca repasar.'
    :unlocked.length?'Puedes seguir practicando por tema o volver cuando haya tarjetas pendientes.'
    :'Cada sesión de práctica desbloquea tarjetas para reforzar lo aprendido.';
  $('#flashcards').innerHTML=`<div class="flashcards-overview">
      <span class="app-icon">${lineIcon('cards')}</span>
      <div class="flashcards-overview-copy"><h2>${title}</h2><p>${help}</p></div>
      ${queue.length||!unlocked.length?`<button class="secondary" id="smartReview">${queue.length?'Comenzar repaso':'Abrir biblioteca'}</button>`:''}
    </div>
    <div class="section-head"><div><h2>Mazos por tema</h2><p>${unlocked.length} ${unlocked.length===1?'tarjeta desbloqueada':'tarjetas desbloqueadas'}</p></div></div>
    <div class="modules">${decks.map(module=>moduleCard(module,'cards')).join('')}</div>`;
  if($('#smartReview'))$('#smartReview').onclick=queue.length?()=>startCards(queue):renderLibrary;
  $$('[data-deck]').forEach(button=>button.onclick=()=>{
    const cards=unlocked.filter(q=>q.module===button.dataset.deck);
    if(cards.length)startCards(cards);
    else toast('Responde preguntas de este tema para desbloquear sus flashcards.');
  });
}
function startCards(cards,inPlan=false){
  const unique=[...new Map((cards||[]).filter(Boolean).map(card=>[card.id,card])).values()];
  if(!unique.length){toast('No hay tarjetas pendientes en este momento.');return}
  cardSession={cards:shuffle(unique),index:0,revealed:false,inPlan,ratings:[]};
  show('flashcards','Sesión de flashcards',inPlan?`Plan de hoy · ${activePlan.index+1}/${activePlan.steps.length}`:'Repetición espaciada');
  renderCard();
}
function renderCard(){
  const q=cardSession.cards[cardSession.index],module=moduleById(q.module),progress=Math.round((cardSession.index+1)/cardSession.cards.length*100);
  $('#flashcards').innerHTML=`<div class="card-session">
    <div class="quiz-top card-toolbar">
      <button type="button" class="ghost" id="closeCards" aria-label="Cerrar flashcards">×</button>
      <div class="question-progress"><span>Tarjeta <b>${cardSession.index+1}</b> de ${cardSession.cards.length}</span>
        <div class="quiz-progress" role="progressbar" aria-label="Progreso de flashcards" aria-valuemin="1" aria-valuemax="${cardSession.cards.length}" aria-valuenow="${cardSession.index+1}"><i style="width:${progress}%"></i></div>
      </div>
      <span class="card-side" id="cardSide" role="status">Pregunta</span>
    </div>
    <button type="button" class="study-card" id="flipCard" aria-label="Mostrar respuesta" aria-describedby="studyCardQuestion" aria-expanded="false" aria-controls="studyCardAnswer">
      <span class="card-face card-front">
        <span class="card-topic">${esc(module?.title||'Módulo')}</span>
        <strong class="card-prompt" id="studyCardQuestion">${esc(q.text)}</strong>
        <span class="card-reveal">Mostrar respuesta ${lineIcon('repeat')}</span>
      </span>
      <span class="card-face card-back" id="studyCardAnswer" hidden>
        <span class="card-topic">Respuesta</span>
        <strong class="card-prompt" id="studyCardSolution">${esc(q.options[q.answer])}</strong>
        <span class="card-explanation" id="studyCardExplanation">${esc(q.explanation)}</span>
        <span class="card-reveal">Volver a la pregunta</span>
      </span>
    </button>
    ${q.sourcePages?.length?`<div class="card-source" id="cardSource" hidden>${sourceButton(q)}</div>`:''}
    <div class="cards-dock" id="cardsDock">
      <button class="secondary" id="revealDock" type="button">Revelar respuesta ${lineIcon('repeat')}</button>
      <div class="rating" id="rating" hidden>
        <p id="ratingTitle">¿Qué tan bien la recordaste?</p>
        <div role="group" aria-labelledby="ratingTitle">${cardRatings.map(([rate,label],index)=>{
          const {interval}=scheduleCard(state.cardProgress[q.id],rate);
          return `<button type="button" data-rate="${rate}" aria-keyshortcuts="${index+1}">${label}<small>${rate==='again'?'En 1 min':interval===1?'En 1 día':`En ${interval} días`}</small></button>`;
        }).join('')}</div>
      </div>
    </div>
  </div>`;
  const flip=$('#flipCard'),front=$('.card-front'),back=$('#studyCardAnswer');
  const dock=$('#cardsDock'),rating=$('#rating'),reveal=$('#revealDock'),source=$('#cardSource');
  flip.onclick=()=>{
    const visible=cardSession.revealed=!cardSession.revealed;
    front.hidden=visible;
    back.hidden=!visible;
    flip.setAttribute('aria-expanded',String(visible));
    flip.setAttribute('aria-label',visible?'Volver a la pregunta':'Mostrar respuesta');
    flip.setAttribute('aria-describedby',visible?'studyCardSolution studyCardExplanation':'studyCardQuestion');
    $('#cardSide').textContent=visible?'Respuesta':'Pregunta';
    rating.hidden=!visible;
    reveal.hidden=visible;
    if(source)source.hidden=!visible;
    dock.classList.toggle('is-revealed',visible);
    flip.focus({preventScroll:true});
    if(visible&&matchMedia('(max-width: 620px)').matches&&
      flip.getBoundingClientRect().top<$('.card-toolbar').getBoundingClientRect().bottom){
      flip.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }
  };
  reveal.onclick=()=>flip.click();
  if(source)source.querySelector('[data-source]').onclick=()=>openSource(q);
  $('#closeCards').onclick=()=>{if(cardSession.inPlan){if(confirm('¿Salir del plan? Las tarjetas calificadas ya se guardaron.'))home()}else renderFlashcards()};
  $$('[data-rate]').forEach(button=>button.onclick=()=>rateCard(q,button.dataset.rate));
  window.scrollTo({top:0,behavior:'instant'});
  flip.focus({preventScroll:true});
}
function rateCard(q,rating){
  if(!cardSession.revealed||cardSession.cards[cardSession.index]?.id!==q.id)return;
  cardSession.revealed=false;
  state.reviewUpdatedAt[q.id]=Date.now();
  state.cardProgress[q.id]={...scheduleCard(state.cardProgress[q.id],rating),lastSource:'flashcard'};
  if(rating==='good'||rating==='easy')delete state.mistakes[q.id];
  else if(rating==='hard'&&state.mistakes[q.id])state.mistakes[q.id]=Math.max(1,state.mistakes[q.id]-1);
  else if(rating==='again')state.mistakes[q.id]=(state.mistakes[q.id]||0)+1;
  cardSession.ratings.push({card:q,rating});
  markStudyDay('review');
  cardSession.saved=save();cardSession.index++;updateChrome();
  if(cardSession.index<cardSession.cards.length){renderCard();return}
  if(cardSession.inPlan){advancePlan({items:cardSession.cards.length});return}
  renderCardRecap();
}

function renderCardRecap(){
  const ratings=cardSession.ratings;
  const hard=ratings.filter(item=>item.rating==='again'||item.rating==='hard').map(item=>item.card);
  const missed=Object.fromEntries(hard.map(card=>[card.id,1]));
  const seen=[...state.seenQuestions,...ratings.map(item=>item.card.id)];
  const evidence=examPool(reviewEvidence()).filter(q=>q.concept&&['hard','exam'].includes(q.difficulty));
  const cases=selectReviewCases(hard.filter(card=>card.concept),evidence,missed,seen);
  show('result','Repaso completado','Flashcards');
  $('#result').innerHTML=`<div class="study-result card-recap">
    <span class="app-icon">${lineIcon('check')}</span>
    <h2 id="cardRecapTitle" tabindex="-1">${ratings.length} ${ratings.length===1?'tarjeta repasada':'tarjetas repasadas'}</h2>
    <p class="card-recap-note">${cardSession.saved?'Las valoraciones de esta sesión quedaron registradas en tu calendario.':'El navegador no pudo guardar las valoraciones de esta sesión.'}</p>
    <dl class="card-recap-counts"><div><dt>Recordadas</dt><dd>${ratings.length-hard.length}</dd></div><div><dt>Para reforzar</dt><dd>${hard.length}</dd></div></dl>
    ${cases.length?`<p class="card-recap-note">${cases.length===1?'Aplica un concepto que te costó en una pregunta distinta.':`Aplica lo que repasaste en ${cases.length} preguntas distintas.`}</p>`:''}
    <div class="study-result-actions">
      ${cases.length?`<button type="button" class="secondary" id="applyCards">${cases.length===1?'Resolver un caso nuevo':`Resolver ${cases.length} casos nuevos`}</button>`:''}
      ${hard.length?`<button type="button" class="${cases.length?'ghost':'secondary'}" id="repeatCards">${hard.length===1?'Repetir la tarjeta difícil':`Repetir ${hard.length} tarjetas difíciles`}</button>`:''}
      <button type="button" class="${hard.length?'ghost':'secondary'}" id="cardRecapBack">Volver a flashcards</button>
    </div>
  </div>`;
  $('#cardRecapBack').onclick=renderFlashcards;
  if(hard.length)$('#repeatCards').onclick=()=>startCards(hard);
  if(cases.length)$('#applyCards').onclick=()=>{
    const topics=new Set(cases.map(q=>q.module));
    beginQuiz(buildQuestionSet(cases,cases.length),{module:topics.size===1?cases[0].module:'all',mode:'review',difficulty:'exam'});
  };
  $('#cardRecapTitle').focus({preventScroll:true});
}

function renderMistakes(){
  show('mistakes','Repaso combinado','Quiz + flashcards');
  const queue=reviewQueue(),dueIds=new Set(dueCards().map(question=>question.id)),errorCount=studyItems().filter(q=>state.mistakes[q.id]>0).length;
  const cases=selectReviewCases(studyItems(),reviewEvidence(),state.mistakes,state.seenQuestions);
  const groups=new Map();
  for(const question of queue){
    if(!groups.has(question.module))groups.set(question.module,[]);
    groups.get(question.module).push(question);
  }
  $('#mistakes').innerHTML=queue.length?`
    <div class="section-head review-intro"><div><h2>Plan de refuerzo</h2><p>${errorCount} ${errorCount===1?'error activo':'errores activos'} · ${dueIds.size} ${dueIds.size===1?'tarjeta pendiente':'tarjetas pendientes'} · ${cases.length} ${cases.length===1?'caso nuevo':'casos nuevos'}</p></div>
      <div class="lesson-actions">${cases.length?'<button class="secondary" id="reviewCases">Practicar casos nuevos</button>':''}<button class="${cases.length?'ghost':'secondary'}" id="reviewAll">Repasar con tarjetas</button></div>
    </div>
    ${[...groups].map(([id,items])=>`<section class="journal-group">
      <h2>${esc(moduleById(id)?.title||'Módulo personal')}</h2>
      <ul class="journal-list">${items.map(q=>{
        const count=state.mistakes[q.id]||0;
        return `<li class="journal-row">
          <span class="app-icon ${count?'journal-review-icon':''}">${lineIcon(count?'repeat':'cards')}</span>
          <div class="journal-copy"><h3>${esc(q.text)}</h3><p>${difficultyLabel(q.difficulty)}</p></div>
          <span class="journal-status ${count?'needs-review':''}">${count?`${count} ${count===1?'error':'errores'}`:'Repaso programado'}</span>
        </li>`;
      }).join('')}</ul>
    </section>`).join('')}`:
    `<div class="empty editorial-empty"><span class="app-icon">${lineIcon('check')}</span><h2>Todo al día</h2><p>Cuando haya errores o tarjetas pendientes, podrás repasarlos aquí.</p></div>`;
  if(cases.length)$('#reviewCases').onclick=()=>openReviewCases();
  if(queue.length)$('#reviewAll').onclick=()=>startCards(queue);
}
function renderHistory(){
  show('history','Historial','Tu recorrido de aprendizaje');
  const summary=stats(),average=summary.attempts?Math.round(state.attempts.reduce((sum,item)=>sum+(item.total?item.correct/item.total*100:0),0)/summary.attempts):0,totalPoints=state.attempts.reduce((sum,item)=>sum+(Number(item.score)||0),0);
  const byDay=new Map();
  for(const attempt of state.attempts){
    const day=localStudyDate(attempt.date);
    if(!byDay.has(day))byDay.set(day,[]);
    byDay.get(day).push(attempt);
  }
  const dayLabel=new Intl.DateTimeFormat('es-MX',{dateStyle:'full'});
  const timeLabel=new Intl.DateTimeFormat('es-MX',{timeStyle:'short'});
  const today=localStudyDate();
  $('#history').innerHTML=state.attempts.length?`
    <div class="history-summary journal-summary"><div><span>Promedio por sesión</span><strong>${average}%</strong></div><div><span>Preguntas respondidas</span><strong>${summary.total}</strong></div><div><span>Puntos acumulados</span><strong>${totalPoints}</strong></div></div>
    <div class="section-head"><div><h2>Sesiones recientes</h2><p>${authUser?'Las 50 más recientes están vinculadas a tu cuenta':'Las 50 más recientes se guardan en este dispositivo'}</p></div></div>
    <div class="history-timeline">${[...byDay].map(([day,attempts])=>`<section class="journal-group">
      <h2>${day?`<time datetime="${day}">${day===today?'Hoy · ':''}${dayLabel.format(new Date(day+'T12:00:00'))}</time>`:'Fecha sin registro'}</h2>
      <ol class="journal-list">${attempts.map(attempt=>{
        const module=attempt.module==='all'?'Quiz combinado':moduleById(attempt.module)?.title||'Módulo eliminado';
        const date=new Date(attempt.date);
        const strong=attempt.total>0&&attempt.correct/attempt.total>=.8;
        return `<li class="journal-row">
          <span class="app-icon">${lineIcon(strong?'check':'book')}</span>
          <div class="journal-copy"><h3>${esc(module)}</h3><p>
            ${day&&Number.isFinite(date.getTime())?`<time datetime="${date.toISOString()}">${timeLabel.format(date)}</time> · `:''}${modeLabel(attempt.mode)} · ${difficultyLabel(attempt.difficulty)} · Racha ${attempt.bestStreak||0}</p></div>
          <div class="journal-score ${strong?'strong':''}"><strong>${attempt.correct}/${attempt.total}</strong><small>${Number(attempt.score)||0} pts</small></div>
        </li>`;
      }).join('')}</ol>
    </section>`).join('')}</div>`:
    `<div class="empty editorial-empty"><span class="app-icon">${lineIcon('clock')}</span><h2>Aquí aparecerá tu historial</h2><p>Completa una sesión para comenzar a medir tu avance.</p></div>`;
}

async function upload(files){
  if(document.body.dataset.busy==='true'||!authUser?.id||accountGate)return;
  const owner=authUser.id;
  const stillActive=()=>authUser?.id===owner&&!accountGate;
  document.body.dataset.busy='true';
  let pdfjs;
  try{pdfjs=await import('./pdf.mjs')}catch{
    delete document.body.dataset.busy;toast('No se pudo cargar el lector de PDF. Recarga la página e inténtalo de nuevo.');return;
  }
  pdfjs.GlobalWorkerOptions.workerSrc='./pdf.worker.mjs';
  for(const file of files){
    if(!stillActive())break;
    const fingerprint=`${file.name}:${file.size}:${file.lastModified}`;
    if(state.customModules.some(module=>module.fingerprint===fingerprint)){toast(`${file.name} ya está en tu biblioteca.`);continue}
    let doc;
    try{
      toast(`Procesando ${file.name} de forma local…`);
      doc=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;
      const pageTexts=[];
      for(let pageNumber=1;pageNumber<=Math.min(doc.numPages,80);pageNumber++){
        if(!stillActive())break;
        const page=await doc.getPage(pageNumber),content=await page.getTextContent();
        pageTexts.push(reconstructPageText(content.items));
      }
      if(!stillActive())break;
      const title=file.name.replace(/\.pdf$/i,''),id='pdf-'+crypto.randomUUID();
      const generated=generatePageBackedQuestions({moduleId:id,pageTexts});
      if(!generated.length){toast(`El archivo ${file.name} no tiene suficientes fragmentos distintos para crear cuatro opciones por pregunta. Si es un escaneo, prueba con OCR.`);continue}
      const newModule={id,title,short:`${doc.numPages} páginas · ${generated.length} preguntas disponibles`,icon:'📄',color:'#18c37e',questions:generated,generatorVersion:5,source:file.name,fingerprint};
      state.customModules.push(newModule);
      if(!save()){state.customModules=state.customModules.filter(module=>module.id!==id);continue}
      pdfFiles.set(id,file);
      toast(`Módulo añadido: ${generated.length} preguntas respaldadas por el PDF.`);
    }catch(error){
      console.error(error);
      toast(`No se pudo leer ${file.name}. Verifica que sea un PDF válido y sin contraseña.`);
    }finally{
      try{await doc?.destroy?.()}catch{}
    }
  }
  delete document.body.dataset.busy;
  if(stillActive())renderLibrary();
}

function removeCustomModule(id){
  const module=state.customModules.find(item=>item.id===id);
  if(!module||!confirm(`¿Eliminar “${module.title}” y su progreso? Esta acción no afecta el PDF original.`))return;
  const ids=new Set((module.questions||[]).map(question=>question.id));
  state.customModules=state.customModules.filter(item=>item.id!==id);
  pdfFiles.delete(id);
  state.seenQuestions=state.seenQuestions.filter(questionId=>!ids.has(questionId));
  state.completedModules=state.completedModules.filter(moduleId=>moduleId!==id);
  delete state.moduleStats[id];
  for(const questionId of ids){delete state.mistakes[questionId];delete state.cardProgress[questionId]}
  save();updateChrome();renderLibrary();toast('Módulo y progreso eliminados.');
}

function openThemePanel(){
  $('#themePanel').hidden=false;
  $('#themeToggle').setAttribute('aria-expanded','true');
  applyTheme();
  $('[data-theme-choice].selected')?.focus();
}
function closeThemePanel(){
  if(!$('#themePanel'))return;
  $('#themePanel').hidden=true;
  $('#themeToggle')?.setAttribute('aria-expanded','false');
}

$('#fileInput').onchange=async event=>{const files=[...event.target.files];event.target.value='';if(files.length)await upload(files)};
$('#themeToggle').onclick=()=>$('#themePanel').hidden?openThemePanel():closeThemePanel();
$('#closeTheme').onclick=()=>{closeThemePanel();$('#themeToggle').focus()};
$('#accountTrigger').onclick=()=>openAccount();
$('#profileButton').onclick=()=>openAccount();
$$('[data-theme-choice]').forEach(button=>button.onclick=()=>{state.settings.theme=button.dataset.themeChoice;state.settings.themeVersion=themeVersion;applyTheme();save();toast(`Tema ${themeNames[state.settings.theme]} activado.`)});
$('#contrastToggle').onclick=()=>{state.settings.contrast=state.settings.contrast==='light'?'dark':'light';applyTheme();save()};

document.addEventListener('click',event=>{if(!$('#themePanel').hidden&&!$('#themePanel').contains(event.target)&&!$('#themeToggle').contains(event.target))closeThemePanel()});
$('#accountOverlay').onclick=event=>{if(event.target===$('#accountOverlay'))closeAccount()};
document.addEventListener('keydown',event=>{
  if($('#sourceDialog').open)return;
  if(event.key==='Escape'&&!$('#accountOverlay').hidden){if(authUser){closeAccount();$('#accountTrigger').focus()}return}
  if(event.key==='Escape'&&!$('#themePanel').hidden){closeThemePanel();$('#themeToggle').focus();return}
  if(['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName)||event.target.isContentEditable||event.altKey||event.metaKey||event.ctrlKey)return;
  const keys={a:0,'1':0,b:1,'2':1,c:2,'3':2,d:3,'4':3};
  if($('#quiz').classList.contains('active')){
    if((!session.answered||session.mode==='exam')&&keys[event.key.toLowerCase()]!==undefined){event.preventDefault();$(`[data-answer="${keys[event.key.toLowerCase()]}"]`)?.click()}
    else if(session.answered&&event.key==='Enter'&&!event.target.closest?.('button,a,summary')){event.preventDefault();$('#next')?.click()}
    return;
  }
  if($('#flashcards').classList.contains('active')&&$('.card-session')){
    if(!cardSession.revealed&&[' ','Enter'].includes(event.key)&&!event.target.closest('button,a,summary')){
      event.preventDefault();$('#flipCard')?.click()
    }
    else if(cardSession.revealed&&['1','2','3','4'].includes(event.key)){event.preventDefault();$$('[data-rate]')[Number(event.key)-1]?.click()}
  }
});
$$('[data-go]').forEach(button=>button.onclick=()=>{
  const name=button.dataset.go;
  if($('#quiz').classList.contains('active')&&!confirm('¿Salir de esta sesión? El intento actual no se guardará.'))return;
  if($('#flashcards').classList.contains('active')&&$('.card-session')&&!confirm('¿Cerrar este repaso de flashcards? El calendario ya guardó las tarjetas calificadas.'))return;
  activePlan=null;
  if(name==='dashboard'){renderDashboard();show('dashboard',homeTitle())}
  if(name==='library')renderLibrary();
  if(name==='flashcards')renderFlashcards();
  if(name==='mistakes')renderMistakes();
  if(name==='history')renderHistory();
  if(name==='classes')openClasses();
});
window.addEventListener('online',()=>{if(authUser&&syncStatus==='error')scheduleCloudSave()});

async function bootstrap(){
  setAppLocked(true);applyTheme();save();updateChrome();renderDashboard();
  if(!cloudEnabled){openAccount('login');return}
  let notice=null;
  try{
    const callback=await account.consumeUrlSession();
    if(callback?.user){
      if(callback.type==='recovery'){authUser=callback.user;renderPasswordUpdate();return}
      accountGate=null;await activateAccount();return;
    }
  }catch(error){
    notice={text:accountError(error),error:true};
    if(authErrorKind(error)!=='link'){openAccount('login',notice);return}
  }
  try{
    const restored=await account.restoreSession();
    if(restored?.user){
      if(restored.recoveryPending){authUser=restored.user;renderPasswordUpdate();return}
      accountGate=null;await activateAccount();return;
    }
  }catch(error){
    notice={text:accountError(error),error:true};
  }
  openAccount('login',notice);
}
bootstrap();
