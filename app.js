import {seedModules,seedQuestions} from './data.js?v=13';
import {buildAdaptiveQuestionSet,calculateMastery,describeQuestionMix,scheduleCard,updateStreak} from './quiz-engine.js?v=13';
import {collectStudyStatements,generatePdfQuestions,reconstructPageText,upgradeCustomModule} from './pdf-question-generator.js?v=13';
import {cloudConfig,cloudEnabled} from './cloud-config.js?v=13';
import {createAccountService,mergeProgress,normalizeDisplayName} from './auth-service.js?v=13';

const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];
const storeKey='pulso-study-v5';
const defaults={attempts:[],mistakes:{},moduleStats:{},cardProgress:{},seenQuestions:[],completedModules:[],streak:0,customModules:[],settings:{theme:'focus',contrast:'dark',themeVersion:2}};
const safeArray=value=>Array.isArray(value)?value:[];
const safeObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
const account=createAccountService(cloudConfig);
const authRequired=true;
let authUser=null,syncStatus='local',syncTimer=null,accountGate='login';

function normalizeState(stored={}){
  const storedSettings=safeObject(stored.settings);
  const settings={...defaults.settings,...storedSettings,themeVersion:2};
  if(!storedSettings.themeVersion&&settings.theme==='emerald')settings.theme='focus';
  return {
    ...defaults,
    ...safeObject(stored),
    attempts:safeArray(stored.attempts).filter(item=>item&&Number.isFinite(Number(item.total))),
    mistakes:safeObject(stored.mistakes),
    moduleStats:safeObject(stored.moduleStats),
    cardProgress:safeObject(stored.cardProgress),
    seenQuestions:[...new Set(safeArray(stored.seenQuestions))],
    completedModules:[...new Set(safeArray(stored.completedModules))],
    customModules:safeArray(stored.customModules).filter(module=>module?.id&&module?.title).map(module=>module.generatorVersion===4?module:upgradeCustomModule(module)),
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

const activeStoreKey=()=>authUser?.id?userStoreKey(authUser.id):storeKey;
function setSyncStatus(status){syncStatus=status;updateAccountChrome();if($('#syncLive'))$('#syncLive').textContent=status==='synced'?'Progreso sincronizado':status==='error'?'No se pudo sincronizar el progreso':''}
function scheduleCloudSave(){
  clearTimeout(syncTimer);
  if(!authUser||!cloudEnabled)return;
  const owner=authUser.id,snapshot=JSON.parse(JSON.stringify(state));
  setSyncStatus('syncing');
  syncTimer=setTimeout(async()=>{
    if(authUser?.id!==owner)return;
    try{await account.saveProgress(snapshot);if(authUser?.id===owner)setSyncStatus('synced')}
    catch(error){console.error(error);if(authUser?.id===owner)setSyncStatus('error')}
  },700);
}
const save=()=>{try{localStorage.setItem(activeStoreKey(),JSON.stringify(state));scheduleCloudSave();return true}catch(error){console.error(error);toast('No queda espacio local. Exporta o elimina algún PDF para continuar.');return false}};
const modules=()=>[...seedModules,...state.customModules];
const questions=()=>[...seedQuestions,...state.customModules.flatMap(module=>module.questions||[])];
const shuffle=items=>{const result=[...items];for(let index=result.length-1;index>0;index--){const other=Math.floor(Math.random()*(index+1));[result[index],result[other]]=[result[other],result[index]]}return result};
const esc=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const safeColor=value=>/^#[0-9a-f]{6}$/i.test(String(value))?value:'#2dd4bf';
const difficultyLabel=value=>({all:'Adaptativa',easy:'Fácil',medium:'Media',hard:'Difícil',exam:'Examen'}[value]||value);
const difficultySkill=value=>({easy:'Recuerdo guiado',medium:'Aplicación',hard:'Análisis multiconcepto',exam:'Casos y síntesis'}[value]||'Práctica adaptativa');
const themeNames={focus:'Enfoque',emerald:'Esmeralda',forest:'Bosque',mint:'Menta'};

function applyTheme(){
  const theme=themeNames[state.settings.theme]?state.settings.theme:'focus';
  const contrast=state.settings.contrast==='light'?'light':'dark';
  document.documentElement.dataset.theme=theme;
  document.documentElement.dataset.contrast=contrast;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',contrast==='light'?'#f4fbfa':'#081820');
  $$('[data-theme-choice]').forEach(button=>{const selected=button.dataset.themeChoice===theme;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected))});
  $('#contrastToggle')?.setAttribute('aria-pressed',String(contrast==='light'));
}

function show(name,title,eyebrow='Tu espacio de estudio'){
  $$('.view').forEach(view=>view.classList.toggle('active',view.id===name));
  $$('nav button').forEach(button=>{const active=button.dataset.go===name;button.classList.toggle('active',active);active?button.setAttribute('aria-current','page'):button.removeAttribute('aria-current')});
  $('#pageTitle').textContent=title;$('#eyebrow').textContent=eyebrow;
  document.title=`${title} · Pulso Study`;
  closeThemePanel();
  window.scrollTo({top:0,behavior:'smooth'});
}
function stats(){const total=state.attempts.reduce((sum,item)=>sum+item.total,0),correct=state.attempts.reduce((sum,item)=>sum+item.correct,0);return{attempts:state.attempts.length,total,accuracy:total?Math.round(correct/total*100):0}}
function moduleProgress(id){const item=state.moduleStats[id],pool=questions().filter(question=>question.module===id),seen=pool.filter(question=>state.seenQuestions.includes(question.id)).length;return calculateMastery({correct:item?.correct||0,total:item?.total||0,seen,target:Math.min(40,pool.length)})}
function isUnlocked(question){return state.seenQuestions.includes(question.id)||state.completedModules.includes(question.module)||Boolean(state.mistakes[question.id])}
function unlockedCards(){return questions().filter(isUnlocked)}
function dueCards(){const now=Date.now();return unlockedCards().filter(q=>!state.cardProgress[q.id]||state.cardProgress[q.id].due<=now).sort((a,b)=>(state.mistakes[b.id]||0)-(state.mistakes[a.id]||0))}
function reviewQueue(){
  const due=dueCards(),mistakes=Object.keys(state.mistakes).map(id=>questions().find(question=>question.id===id)).filter(Boolean);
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
function updateChrome(){const knownIds=new Set(questions().map(question=>question.id)),mistakes=Object.keys(state.mistakes).filter(id=>knownIds.has(id)).length,due=dueCards().length;$('#mistakeBadge').textContent=mistakes;$('#mistakeBadge').hidden=mistakes===0;$('#dueBadge').textContent=due;$('#dueBadge').hidden=due===0;$('#headerStreak').textContent=state.streak;updateAccountChrome()}
function toast(message){const element=$('#toast');element.textContent=message;element.classList.add('show');setTimeout(()=>element.classList.remove('show'),3200)}

function accountError(error){
  const message=String(error?.message||'').toLowerCase();
  if(message.includes('invalid login'))return 'Correo o contraseña incorrectos.';
  if(message.includes('already registered')||message.includes('already been registered'))return 'Este correo ya tiene una cuenta.';
  if(message.includes('password'))return 'La contraseña debe tener al menos 8 caracteres.';
  if(message.includes('email'))return 'Escribe un correo electrónico válido.';
  if(message.includes('fetch')||message.includes('network'))return 'No se pudo conectar. Revisa tu internet e inténtalo de nuevo.';
  return error?.message&&error.message!=='CLOUD_NOT_CONFIGURED'?error.message:'El servicio de cuentas todavía no está conectado.';
}
function setAppLocked(locked){
  document.body.classList.toggle('account-required',locked);
  document.querySelector('aside').inert=locked;
  $('#workspace').inert=locked;
  document.querySelector('aside').setAttribute('aria-hidden',String(locked));
  $('#workspace').setAttribute('aria-hidden',String(locked));
}
function closeAccount(){
  if(authRequired&&(!authUser||accountGate==='recovery'))return false;
  $('#accountOverlay').hidden=true;
  document.body.classList.remove('modal-open');
  $('#accountTrigger').setAttribute('aria-expanded','false');
  return true;
}
function openAccount(mode='login'){
  closeThemePanel();
  $('#accountOverlay').hidden=false;document.body.classList.add('modal-open');$('#accountTrigger').setAttribute('aria-expanded','true');
  if(authUser){renderProfileAccount();return}
  accountGate='login';
  setAppLocked(true);
  if(!cloudEnabled){
    accountGate='setup';
    $('#accountDialog').innerHTML=`<div class="account-mark" aria-hidden="true">PS</div><span class="tag">ACCESO OBLIGATORIO</span><h2 id="accountTitle">Portal de usuarios preparado</h2><p class="account-lead">Pulso ahora requiere una cuenta para estudiar. El portal está listo; falta conectar el proyecto seguro de autenticación para habilitar el registro público.</p><div class="account-benefits"><span>✓ Cuenta personal con nombre</span><span>✓ Progreso privado y sincronizado</span><span>✓ Recuperación segura de acceso</span></div><div class="activation-note"><b>Activación pendiente</b><span>La biblioteca permanecerá bloqueada hasta conectar el servicio de cuentas.</span></div>`;
    return;
  }
  renderAuthForm(mode);
}
function bindAccountClose(){$$('[data-close-account]').forEach(button=>button.onclick=closeAccount)}
function renderAuthForm(mode='login',message=''){
  const register=mode==='register',reset=mode==='reset';
  $('#accountDialog').innerHTML=`<div class="account-brand"><span>PS</span><div><b>Pulso Study</b><small>Tu aprendizaje, siempre contigo</small></div></div><span class="tag">PORTAL DE USUARIOS</span><h2 id="accountTitle">${reset?'Recupera tu acceso':register?'Crea tu cuenta':'Bienvenido de nuevo'}</h2><p class="account-lead">${reset?'Te enviaremos un enlace seguro a tu correo.':register?'Crea tu perfil para comenzar a estudiar y continuar desde cualquier dispositivo.':'Inicia sesión para entrar a tu biblioteca, historial y flashcards.'}</p>${message?`<div class="form-message success">${esc(message)}</div>`:''}<form id="authForm" class="account-form" novalidate>${register?'<label>Nombre visible<input name="name" autocomplete="name" maxlength="48" placeholder="Tu nombre" required></label>':''}<label>Correo electrónico<input name="email" type="email" autocomplete="email" placeholder="nombre@correo.com" required></label>${reset?'':`<label>Contraseña<input name="password" type="password" autocomplete="${register?'new-password':'current-password'}" minlength="8" placeholder="Mínimo 8 caracteres" required></label>`}<div class="form-message" id="authMessage" role="alert" hidden></div><button class="secondary wide" type="submit">${reset?'Enviar enlace':register?'Crear cuenta y entrar':'Iniciar sesión'}</button></form><div class="account-links">${reset?'<button data-auth-mode="login">Volver a iniciar sesión</button>':register?'<button data-auth-mode="login">Ya tengo una cuenta</button>':'<button data-auth-mode="register">Crear una cuenta</button><button data-auth-mode="reset">Olvidé mi contraseña</button>'}</div><small class="privacy-note">Debes tener una cuenta para utilizar Pulso. Tu contraseña la gestiona el servicio de autenticación y nunca se guarda en el estado de estudio.</small>`;
  $$('[data-auth-mode]').forEach(button=>button.onclick=()=>renderAuthForm(button.dataset.authMode));
  $('#authForm').onsubmit=event=>submitAuth(event,mode);
  $('#authForm input')?.focus();
}
async function submitAuth(event,mode){
  event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),message=$('#authMessage'),data=new FormData(form);
  const email=String(data.get('email')||'').trim(),password=String(data.get('password')||''),name=normalizeDisplayName(data.get('name')||'');
  message.hidden=true;
  if(!/^\S+@\S+\.\S+$/.test(email)){message.textContent='Escribe un correo electrónico válido.';message.hidden=false;return}
  if(mode==='register'&&name.length<2){message.textContent='Escribe un nombre de al menos 2 caracteres.';message.hidden=false;return}
  if(mode!=='reset'&&password.length<8){message.textContent='La contraseña debe tener al menos 8 caracteres.';message.hidden=false;return}
  button.disabled=true;button.textContent='Un momento…';
  try{
    if(mode==='reset'){await account.sendPasswordReset(email);renderAuthForm('login','Revisa tu correo para restablecer la contraseña.');return}
    const result=mode==='register'?await account.signUp({name,email,password}):await account.signIn({email,password});
    if(!result?.access_token){renderAuthForm('login','Cuenta creada. Revisa tu correo para confirmarla y después inicia sesión.');return}
    accountGate=null;await activateAccount();setAppLocked(false);closeAccount();toast(`Bienvenido, ${displayName()}. Tu progreso está sincronizado.`);
  }catch(error){console.error(error);message.textContent=accountError(error);message.hidden=false}
  finally{if(button?.isConnected){button.disabled=false;button.textContent=mode==='register'?'Crear cuenta':'Iniciar sesión'}}
}
function renderPasswordUpdate(){
  accountGate='recovery';setAppLocked(true);$('#accountOverlay').hidden=false;document.body.classList.add('modal-open');
  $('#accountDialog').innerHTML=`<div class="account-brand"><span>PS</span><div><b>Pulso Study</b><small>Recuperación segura</small></div></div><span class="tag">NUEVA CONTRASEÑA</span><h2 id="accountTitle">Protege nuevamente tu cuenta</h2><p class="account-lead">El enlace fue validado. Elige una contraseña nueva de al menos 8 caracteres para volver a entrar.</p><form id="passwordUpdateForm" class="account-form" novalidate><label>Nueva contraseña<input name="password" type="password" autocomplete="new-password" minlength="8" placeholder="Mínimo 8 caracteres" required></label><label>Confirmar contraseña<input name="confirm" type="password" autocomplete="new-password" minlength="8" placeholder="Repite la contraseña" required></label><div class="form-message" id="passwordMessage" role="alert" hidden></div><button class="secondary wide" type="submit">Guardar contraseña y entrar</button></form><small class="privacy-note">Este paso solo está disponible desde un enlace de recuperación válido.</small>`;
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
  setSyncStatus('syncing');
  const local=readState(userStoreKey(authUser.id));
  try{
    const remote=await account.loadProgress();
    const userHasLocal=local.attempts.length||local.seenQuestions.length||local.customModules.length;
    state=normalizeState(remote?mergeProgress(local,remote):mergeProgress(userHasLocal?local:state,{}));
    localStorage.setItem(userStoreKey(authUser.id),JSON.stringify(state));
    if(!remote)await account.saveProgress(state);
    setSyncStatus('synced');
  }catch(error){console.error(error);state=local;setSyncStatus('error');toast('Entraste a tu cuenta, pero la sincronización está temporalmente sin conexión.')}
  setAppLocked(false);applyTheme();updateChrome();renderDashboard();show('dashboard',homeTitle());
}
function renderProfileAccount(){
  const name=displayName(),status=syncStatus==='syncing'?'Sincronizando cambios…':syncStatus==='error'?'Guardado local; se reintentará al volver la conexión.':'Todo tu progreso está sincronizado.';
  $('#accountDialog').innerHTML=`<button class="dialog-close" data-close-account aria-label="Cerrar">×</button><div class="profile-hero"><span class="profile-avatar">${esc(initials())}</span><div><span class="tag">MI CUENTA</span><h2 id="accountTitle">${esc(name)}</h2><p>${esc(authUser.email||'')}</p></div></div><div class="sync-card ${syncStatus}"><span aria-hidden="true">${syncStatus==='error'?'!':syncStatus==='syncing'?'↻':'✓'}</span><div><b>${syncStatus==='error'?'Sin conexión':syncStatus==='syncing'?'Sincronizando':'Progreso protegido'}</b><small>${esc(status)}</small></div></div><form id="profileForm" class="account-form"><label>Nombre visible<input name="name" value="${esc(name)}" maxlength="48" autocomplete="name" required></label><div class="form-message" id="profileMessage" role="alert" hidden></div><button class="secondary wide" type="submit">Guardar nombre</button></form><div class="account-stats"><div><strong>${state.attempts.length}</strong><span>sesiones</span></div><div><strong>${state.seenQuestions.length}</strong><span>preguntas vistas</span></div><div><strong>${learningScore()}%</strong><span>dominio</span></div></div><button class="ghost wide danger-button" id="signOut">Cerrar sesión</button>`;
  bindAccountClose();$('#profileForm').onsubmit=updateProfileName;$('#signOut').onclick=signOutAccount;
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
  try{if(syncStatus!=='synced')await account.saveProgress(state)}catch{}
  await account.signOut();authUser=null;accountGate='login';syncStatus='local';state=normalizeState();applyTheme();updateChrome();renderDashboard();show('dashboard',homeTitle());openAccount('login');toast('Sesión cerrada. Inicia sesión para volver a entrar.');
}

function moduleCard(module,mode='quiz'){
  const total=questions().filter(q=>q.module===module.id).length,progress=moduleProgress(module.id),unlocked=unlockedCards().filter(q=>q.module===module.id).length,color=safeColor(module.color),custom=state.customModules.some(item=>item.id===module.id);
  const actions=custom&&mode==='quiz'?`<div class="module-actions"><button class="delete-module" data-delete-module="${module.id}">Eliminar PDF</button></div>`:'';
  return `<article class="module ${actions?'has-actions':''}"><div class="icon" style="background:${color}22">${module.icon}</div><h3>${esc(module.title)}</h3><p>${mode==='cards'?`${unlocked} de ${total} flashcards desbloqueadas`:esc(module.short)}</p><div class="meta"><span>${total} preguntas</span><span>${progress}% dominio</span></div><div class="progress"><i style="width:${mode==='cards'?(total?unlocked/total*100:0):progress}%;background:${color}"></i></div><div class="module-source"><span aria-hidden="true">⌁</span><span>${esc(module.source||'Material de estudio')}</span></div><button class="open" data-${mode==='cards'?'deck':'module'}="${module.id}" aria-label="${mode==='cards'?'Estudiar':'Abrir'} ${esc(module.title)}"></button>${actions}</article>`;
}
function bindModuleCards(){
  $$('[data-module]').forEach(button=>button.onclick=()=>openSetup(button.dataset.module));
  $$('[data-upload]').forEach(button=>button.onclick=()=>$('#fileInput').click());
  $$('[data-delete-module]').forEach(button=>button.onclick=event=>{event.stopPropagation();removeCustomModule(button.dataset.deleteModule)});
}

function renderDashboard(){
  const summary=stats(),recent=state.attempts[0],due=dueCards().length,queue=reviewQueue(),allModules=modules();
  const weakest=[...allModules].sort((a,b)=>moduleProgress(a.id)-moduleProgress(b.id))[0];
  const unseen=questions().filter(question=>!state.seenQuestions.includes(question.id)).length;
  const mastered=allModules.filter(module=>moduleProgress(module.id)>=80).length;
  const recommendation=queue.length
    ? {icon:'↻',title:`Refuerza ${queue.length} conceptos`,copy:'Incluye errores de cuestionarios y tarjetas que ya vencieron.',label:'Iniciar repaso',action:()=>startCards(queue)}
    : {icon:'◎',title:weakest?`Continúa con ${weakest.title}`:'Comienza tu ruta',copy:'La siguiente sesión priorizará contenido nuevo sin repetir preguntas.',label:'Estudiar ahora',action:()=>openSetup(weakest?.id||'all')};
  $('#dashboard').innerHTML=`<div class="hero"><div class="copy"><span class="tag">✦ APRENDIZAJE CONTINUO</span><h2>${queue.length?`${queue.length} conceptos listos para reforzar`:'Aprende con un plan que se adapta a ti'}</h2><p>${queue.length?'Pulso combina tus errores y la memoria de flashcards para decidir qué conviene estudiar hoy.':`Explora ${questions().length} preguntas únicas, explicaciones y flashcards que se desbloquean al avanzar.`}</p><button class="primary" data-recommend>${queue.length?'Repasar ahora':'Comenzar quiz'} →</button></div><div class="hero-art" aria-hidden="true">🌿</div></div><div class="stats"><div class="stat"><span class="label">Dominio continuo</span><strong>${learningScore()}%</strong><small>Quiz + memoria</small></div><div class="stat"><span class="label">Precisión</span><strong>${summary.accuracy}%</strong><small>${summary.total} respuestas</small></div><div class="stat"><span class="label">Flashcards</span><strong>${unlockedCards().length}/${questions().length}</strong><small>${due} pendientes</small></div><div class="stat"><span class="label">Sesiones</span><strong>${summary.attempts}</strong><small>${recent?'Última: '+recent.score+' pts':'Sin intentos aún'}</small></div></div><div class="daily-plan"><div class="plan-card"><span aria-hidden="true">${recommendation.icon}</span><div><h3>Tu siguiente mejor paso</h3><p>${esc(recommendation.title)}. ${esc(recommendation.copy)}</p></div><button class="secondary" id="dailyAction">${recommendation.label}</button></div><div class="insight-list"><div><span>Contenido por descubrir</span><b>${unseen}</b></div><div><span>Temas con dominio ≥80%</span><b>${mastered}/${allModules.length}</b></div><div><span>Repasos pendientes</span><b>${queue.length}</b></div></div></div><div class="section-head"><div><h2>Tus módulos</h2><p>El dominio combina precisión y cobertura real del tema</p></div><button class="text-btn" data-all>Ver biblioteca →</button></div><div class="modules">${allModules.slice(0,3).map(module=>moduleCard(module)).join('')}</div>`;
  bindModuleCards();
  $('[data-recommend]').onclick=recommendation.action;
  $('#dailyAction').onclick=recommendation.action;
  $('[data-all]').onclick=renderLibrary;
}
function renderLibrary(){show('library','Biblioteca','Todo tu material');$('#library').innerHTML=`<div class="section-head"><div><h2>Módulos de estudio</h2><p>${modules().length} módulos · ${questions().length} preguntas únicas · cada tema mantiene su propio progreso</p></div></div><div class="modules">${modules().map(module=>moduleCard(module)).join('')}<button class="upload-card" data-upload><div><span style="font-size:35px" aria-hidden="true">＋</span><b>Añadir PDF</b><span>Se procesa en este dispositivo · 60 preguntas · no se sube</span></div></button></div>`;bindModuleCards()}

function openSetup(id){
  session.module=id;
  session.difficulty='all';
  session.count=10;
  session.mode='study';
  show('setup','Configura tu sesión','Aprende a tu ritmo');
  const module=id==='all'?{title:'Quiz combinado',icon:'⚡',short:'Hasta 40 preguntas únicas de todos los módulos',source:'Todos tus materiales'}:modules().find(item=>item.id===id);
  if(!module){toast('Ese módulo ya no está disponible.');renderLibrary();return}
  const focused=questions().filter(question=>id==='all'||question.module===id);
  const maxCount=Math.min(40,focused.length);
  const counts={all:focused.length,easy:focused.filter(q=>q.difficulty==='easy').length,medium:focused.filter(q=>q.difficulty==='medium').length,hard:focused.filter(q=>q.difficulty==='hard').length,exam:focused.filter(q=>q.difficulty==='exam').length};
  session.count=Math.min(10,maxCount);
  $('#setup').innerHTML=`<div class="setup-grid"><div class="setup-card"><span class="tag">${id==='all'?'TODOS LOS TEMAS':'TEMA SELECCIONADO'}</span><h2>${esc(module.title)}</h2><p>${esc(module.short)}</p><div class="control"><label id="difficultyLabel">Nivel cognitivo</label><div class="segments" id="difficulties" aria-labelledby="difficultyLabel"><button data-v="all" class="selected">Adaptativa<small>${counts.all} · Mixta</small></button><button data-v="easy">Fácil<small>${counts.easy} · Recuerdo</small></button><button data-v="medium">Media<small>${counts.medium} · Aplicación</small></button><button data-v="hard">Difícil<small>${counts.hard} · Análisis</small></button><button data-v="exam">Examen<small>${counts.exam} · Síntesis</small></button></div><p class="filter-note" id="filterNote">La sesión prioriza errores y contenido nuevo, sin repetir preguntas ni mezclar temas.</p><div class="session-summary" id="sessionSummary" aria-live="polite"></div></div><div class="control"><label for="count">Número exacto de preguntas</label><div class="count"><input id="count" type="range" min="1" max="${maxCount}" step="1" value="${session.count}"><output aria-live="polite">${session.count}</output></div><div class="range-labels"><span>1</span><span>${maxCount} máximo</span></div></div><div class="control"><label>Modo</label><div class="mode-options"><button class="mode-option selected" data-mode="study"><b>📖 Estudio</b><small>Sin tiempo, explicación inmediata</small></button><button class="mode-option" data-mode="challenge"><b>⚡ Reto</b><small>Puntos extra por respuestas consecutivas</small></button></div></div><button class="secondary wide" id="start">Comenzar sesión →</button></div><div class="panel"><div class="preview-icon">${module.icon}</div><h3>Sesión confiable</h3><ul><li>Entrega exactamente la cantidad solicitada, hasta 40</li><li>El nivel visible siempre corresponde a la pregunta real</li><li>Difícil y Examen priorizan análisis, secuencias y casos</li><li>Un tema seleccionado nunca se mezcla con otro</li><li>Las opciones cambian de posición en cada intento</li><li>Fuente: ${esc(module.source||'material local')}</li></ul></div></div>`;
  const updateSummary=()=>{
    const preview=buildAdaptiveQuestionSet(focused,session.count,{module:id,difficulty:session.difficulty,priorityIds:Object.keys(state.mistakes),seenIds:state.seenQuestions},()=>.37);
    const mix=describeQuestionMix(preview);
    $('#sessionSummary').innerHTML=`<span>${preview.length} preguntas exactas</span><span>${mix.easy} fáciles</span><span>${mix.medium} medias</span><span>${mix.hard} difíciles</span><span>${mix.exam} examen</span>`;
  };
  $$('#difficulties button').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.classList.contains('selected')));
    button.onclick=()=>{
      $$('#difficulties button').forEach(item=>{item.classList.remove('selected');item.setAttribute('aria-pressed','false')});
      button.classList.add('selected');
      button.setAttribute('aria-pressed','true');
      session.difficulty=button.dataset.v;
      $('#filterNote').textContent=button.dataset.v==='all'
        ? 'Adaptativa equilibra niveles y coloca primero errores o conceptos aún no vistos.'
        : `Se prioriza ${difficultyLabel(button.dataset.v)} (${difficultySkill(button.dataset.v)}). Si solicitas más preguntas de las disponibles, se completa con los niveles más cercanos y cada tarjeta muestra su nivel real.`;
      updateSummary();
    };
  });
  $('#count').oninput=event=>{session.count=+event.target.value;event.target.nextElementSibling.value=event.target.value;updateSummary()};
  $$('[data-mode]').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.classList.contains('selected')));
    button.onclick=()=>{
      $$('[data-mode]').forEach(item=>{item.classList.remove('selected');item.setAttribute('aria-pressed','false')});
      button.classList.add('selected');
      button.setAttribute('aria-pressed','true');
      session.mode=button.dataset.mode;
    };
  });
  $('#start').onclick=startQuiz;
  updateSummary();
}
function startQuiz(){
  const available=questions().filter(question=>session.module==='all'||question.module===session.module);if(!available.length){toast('Todavía no hay preguntas disponibles en este tema.');return}
  const requested=Math.max(1,Math.min(40,Number($('#count')?.value)||session.count));session.count=requested;
  const total=Math.min(requested,available.length);if(total<requested)toast(`Este tema contiene ${total} preguntas únicas. No se mezclarán otros temas.`);
  session.questions=buildAdaptiveQuestionSet(available,total,{module:session.module,difficulty:session.difficulty,priorityIds:Object.keys(state.mistakes),seenIds:state.seenQuestions});
  if(session.questions.length!==total){toast('No fue posible construir la cantidad exacta sin repetir preguntas.');return}
  session.mix=describeQuestionMix(session.questions);
  Object.assign(session,{index:0,score:0,streak:0,maxStreak:0,answers:[],answered:false});show('quiz','Sesión en curso',session.mode==='study'?'Modo estudio':'Modo reto');renderQuestion();
}
function renderQuestion(){
  const q=session.questions[session.index],module=modules().find(item=>item.id===q.module),level=difficultyLabel(q.difficulty),skill=q.skill||difficultySkill(q.difficulty);session.answered=false;
  $('#quiz').innerHTML=`<div class="quiz-shell"><div class="quiz-top"><button class="ghost" id="quit" aria-label="Salir del quiz">×</button><div class="quiz-progress" role="progressbar" aria-label="Progreso de la sesión" aria-valuemin="1" aria-valuemax="${session.questions.length}" aria-valuenow="${session.index+1}"><i style="width:${(session.index+1)/session.questions.length*100}%"></i></div><span>${session.index+1} / ${session.questions.length}</span></div><div class="score-row" aria-live="polite"><span class="score-chip">⭐ <b id="score">${session.score}</b> puntos</span><span class="score-chip">🔥 <b id="streak">${session.streak}</b> racha</span><span class="score-chip difficulty-chip">${level}</span><span class="score-chip skill-chip">${esc(skill)}</span></div><div class="question-card"><div class="question-context"><span class="topic">${esc(module?.title||'Módulo personal')} · ${level}</span><span class="source-chip" title="${esc(module?.source||'Material local')}">Fuente: ${esc(module?.source||'Material local')}</span></div><h2 id="questionText">${esc(q.text)}</h2><div class="answers" role="group" aria-labelledby="questionText">${q.options.map((option,index)=>`<button class="answer" data-answer="${index}" aria-label="Opción ${String.fromCharCode(65+index)}: ${esc(option)}"><b>${String.fromCharCode(65+index)}</b><span>${esc(option)}</span></button>`).join('')}</div><p class="keyboard-hint">Teclas A–D o 1–4 para responder · Enter para continuar</p><div class="explain" id="explain" role="status" aria-live="polite"><div class="answer-feedback"><span aria-hidden="true">💡</span><div><strong id="feedbackTitle">Explicación</strong><div id="correctAnswer"></div><p>${esc(q.explanation)}</p></div></div></div><div class="next-row"><button class="secondary" id="next" hidden>${session.index===session.questions.length-1?'Ver resultados':'Siguiente →'}</button></div></div></div>`;
  $$('[data-answer]').forEach(button=>button.onclick=()=>answerQuestion(+button.dataset.answer));$('#next').onclick=nextQuestion;$('#quit').onclick=()=>{if(confirm('¿Salir de esta sesión? El intento no se guardará.')){renderDashboard();show('dashboard',homeTitle())}};
}
function answerQuestion(selected){
  if(session.answered)return;session.answered=true;const q=session.questions[session.index],correct=selected===q.answer,streak=updateStreak(session.streak,state.streak,correct);session.streak=streak.current;session.maxStreak=Math.max(session.maxStreak,session.streak);state.streak=streak.best;session.score+=correct?(session.mode==='challenge'?100+Math.min(100,Math.max(0,session.streak-1)*15):100):0;
  session.answers.push({id:q.id,module:q.module,correct,selected});if(!state.seenQuestions.includes(q.id))state.seenQuestions.push(q.id);
  if(correct){delete state.mistakes[q.id];if(!state.cardProgress[q.id])state.cardProgress[q.id]={...scheduleCard({},'hard'),lastSource:'quiz'}}else{state.mistakes[q.id]=(state.mistakes[q.id]||0)+1;state.cardProgress[q.id]={interval:0,repetitions:0,due:Date.now(),lastRating:'again',lastSource:'quiz'}}
  save();updateChrome();$$('[data-answer]').forEach((button,index)=>{button.disabled=true;if(index===q.answer)button.classList.add('correct');if(index===selected&&!correct)button.classList.add('wrong')});$('#score').textContent=session.score;$('#streak').textContent=session.streak;$('#feedbackTitle').textContent=correct?'Correcto · razonamiento':'Ajusta el razonamiento';$('#correctAnswer').innerHTML=correct?'':'<b>Respuesta correcta:</b> '+esc(q.options[q.answer]);$('#explain').classList.add('show');$('#next').hidden=false;$('#next').focus();
}
function nextQuestion(){session.index++;session.index<session.questions.length?renderQuestion():finishQuiz()}
function finishQuiz(){
  const correct=session.answers.filter(item=>item.correct).length,total=session.questions.length,percent=Math.round(correct/total*100),byModule={};
  session.answers.forEach(answer=>{byModule[answer.module]??={correct:0,total:0};byModule[answer.module].correct+=answer.correct;byModule[answer.module].total++});
  Object.entries(byModule).forEach(([id,value])=>{state.moduleStats[id]??={correct:0,total:0};state.moduleStats[id].correct+=value.correct;state.moduleStats[id].total+=value.total;const allIds=questions().filter(q=>q.module===id).map(q=>q.id),seenCount=allIds.filter(qid=>state.seenQuestions.includes(qid)).length;if(session.module===id&&seenCount>=Math.min(40,allIds.length)&&!state.completedModules.includes(id))state.completedModules.push(id)});
  const missedIds=session.answers.filter(item=>!item.correct).map(item=>item.id);
  state.attempts.unshift({id:Date.now(),date:new Date().toISOString(),module:session.module,mode:session.mode,difficulty:session.difficulty,correct,total,score:session.score,bestStreak:session.maxStreak,mix:session.mix,missedIds});state.attempts=state.attempts.slice(0,50);save();updateChrome();show('result','Sesión completada','Tus resultados');
  const mix=session.mix||describeQuestionMix(session.questions);
  $('#result').innerHTML=`<div class="result-card"><span class="tag">${percent>=80?'¡EXCELENTE TRABAJO!':percent>=60?'BUEN AVANCE':'SIGUE PRACTICANDO'}</span><h2>${percent>=80?'Tu dominio sigue creciendo 🌿':'Cada intento te hace avanzar'}</h2><div class="result-ring" style="--pct:${percent}%"><strong>${percent}%</strong></div><p>Acertaste <b>${correct} de ${total}</b>, obtuviste <b>${session.score} puntos</b> y tu mejor racha fue de <b>${session.maxStreak}</b>.</p><div class="session-summary"><span>${mix.easy} fáciles</span><span>${mix.medium} medias</span><span>${mix.hard} difíciles</span><span>${mix.exam} examen</span></div><div class="result-actions"><button class="secondary" id="again">Intentar de nuevo</button>${missedIds.length?'<button class="ghost" id="reviewMissed">Repasar errores</button>':''}<button class="ghost" id="goCards">Ver flashcards</button><button class="ghost" id="home">Ir al inicio</button></div></div>`;
  $('#again').onclick=startQuiz;
  if(missedIds.length)$('#reviewMissed').onclick=()=>startCards(missedIds.map(id=>questions().find(question=>question.id===id)).filter(Boolean));
  $('#goCards').onclick=renderFlashcards;
  $('#home').onclick=()=>{renderDashboard();show('dashboard',homeTitle())};
}

function renderFlashcards(){
  show('flashcards','Flashcards','Aprendizaje continuo');const unlocked=unlockedCards(),queue=reviewQueue();
  $('#flashcards').innerHTML=`<div class="learning-hero"><div><span class="tag">REPASO INTELIGENTE</span><h2>${unlocked.length?(queue.length?`${queue.length} tarjetas listas para hoy`:'Repaso diario completado'):'Tus flashcards se desbloquean al estudiar'}</h2><p>Los quizzes y las flashcards comparten el mismo calendario. No existe límite de tarjetas: el sistema crece con cada módulo y prioriza lo que más te cuesta.</p><button class="primary" id="smartReview" ${queue.length?'':'disabled'}>${queue.length?'Comenzar repaso':unlocked.length?'Vuelve después':'Haz un quiz primero'}</button></div><div class="learning-score"><strong>${learningScore()}%</strong><span>memoria consolidada</span></div></div><div class="section-head"><div><h2>Mazos por tema</h2><p>${unlocked.length} de ${questions().length} tarjetas desbloqueadas · sin límite diario</p></div></div><div class="modules">${modules().map(module=>moduleCard(module,'cards')).join('')}</div>`;
  if(queue.length)$('#smartReview').onclick=()=>startCards(queue);$$('[data-deck]').forEach(button=>button.onclick=()=>{const cards=unlocked.filter(q=>q.module===button.dataset.deck);cards.length?startCards(cards):toast('Responde preguntas de este tema para desbloquear sus flashcards.')});
}
function startCards(cards){const unique=[...new Map((cards||[]).filter(Boolean).map(card=>[card.id,card])).values()];if(!unique.length){toast('No hay tarjetas pendientes en este momento.');return}cardSession={cards:shuffle(unique),index:0,revealed:false};show('flashcards','Sesión de flashcards','Repetición espaciada');renderCard()}
function renderCard(){
  const q=cardSession.cards[cardSession.index],module=modules().find(item=>item.id===q.module),progress=Math.round((cardSession.index+1)/cardSession.cards.length*100);
  $('#flashcards').innerHTML=`<div class="card-session"><div class="quiz-top"><button class="ghost" id="closeCards" aria-label="Cerrar flashcards">×</button><div class="quiz-progress" role="progressbar" aria-label="Progreso de flashcards" aria-valuemin="1" aria-valuemax="${cardSession.cards.length}" aria-valuenow="${cardSession.index+1}"><i style="width:${progress}%"></i></div><span>${cardSession.index+1} / ${cardSession.cards.length}</span></div><button class="study-card" id="flipCard" aria-label="Voltear tarjeta" aria-pressed="false"><div class="card-face card-front"><span>${esc(module?.title||'Módulo')}</span><h2>${esc(q.text)}</h2><small>Toca o presiona Espacio para ver la respuesta</small></div><div class="card-face card-back"><span>RESPUESTA</span><h2>${esc(q.options[q.answer])}</h2><p>${esc(q.explanation)}</p></div></button><div class="rating" id="rating" hidden><p>¿Qué tan bien la recordaste? · usa 1–4</p><div><button data-rate="again">Otra vez<small>1 min</small></button><button data-rate="hard">Difícil<small>1 día</small></button><button data-rate="good">Bien<small>3+ días</small></button><button data-rate="easy">Fácil<small>7+ días</small></button></div></div></div>`;
  $('#flipCard').onclick=()=>{cardSession.revealed=!cardSession.revealed;$('#flipCard').classList.toggle('flipped',cardSession.revealed);$('#flipCard').setAttribute('aria-pressed',String(cardSession.revealed));$('#rating').hidden=!cardSession.revealed};$('#closeCards').onclick=renderFlashcards;$$('[data-rate]').forEach(button=>button.onclick=()=>rateCard(q,button.dataset.rate));
}
function rateCard(q,rating){
  state.cardProgress[q.id]={...scheduleCard(state.cardProgress[q.id],rating),lastSource:'flashcard'};
  if(rating==='good'||rating==='easy')delete state.mistakes[q.id];
  else if(rating==='hard'&&state.mistakes[q.id])state.mistakes[q.id]=Math.max(1,state.mistakes[q.id]-1);
  else if(rating==='again')state.mistakes[q.id]=(state.mistakes[q.id]||0)+1;
  save();cardSession.index++;updateChrome();if(cardSession.index>=cardSession.cards.length){toast('Repaso completado. Calendario y errores actualizados.');renderFlashcards()}else renderCard()
}

function renderMistakes(){
  show('mistakes','Repaso combinado','Quiz + flashcards');
  const queue=reviewQueue(),dueIds=new Set(dueCards().map(question=>question.id)),errorCount=Object.keys(state.mistakes).filter(id=>questions().some(question=>question.id===id)).length;
  $('#mistakes').innerHTML=queue.length?`<div class="section-head"><div><h2>Plan de refuerzo</h2><p>${errorCount} errores activos · ${dueIds.size} tarjetas vencidas · ${queue.length} conceptos únicos</p></div><button class="secondary" id="reviewAll">Repasar ahora</button></div><div class="list">${queue.map(q=>{const count=state.mistakes[q.id]||0,module=modules().find(item=>item.id===q.module);return `<div class="list-item"><span style="font-size:24px" aria-hidden="true">${count?'↻':'◇'}</span><div class="grow"><h3>${esc(q.text)}</h3><p>${esc(module?.title||'Módulo personal')} · ${difficultyLabel(q.difficulty)}</p></div><span class="pill">${count?`${count} ${count===1?'error':'errores'}`:'Repaso programado'}</span></div>`}).join('')}</div>`:`<div class="empty"><span class="big">🎯</span><h2>Todo al día</h2><p>No existen errores activos ni flashcards vencidas.</p></div>`;
  if(queue.length)$('#reviewAll').onclick=()=>startCards(queue);
}
function renderHistory(){
  show('history','Historial','Tu recorrido de aprendizaje');
  const summary=stats(),average=summary.attempts?Math.round(state.attempts.reduce((sum,item)=>sum+(item.total?item.correct/item.total*100:0),0)/summary.attempts):0,totalPoints=state.attempts.reduce((sum,item)=>sum+(Number(item.score)||0),0);
  $('#history').innerHTML=state.attempts.length?`<div class="history-summary"><div><span>Promedio por sesión</span><strong>${average}%</strong></div><div><span>Preguntas respondidas</span><strong>${summary.total}</strong></div><div><span>Puntos acumulados</span><strong>${totalPoints}</strong></div></div><div class="section-head"><div><h2>Sesiones recientes</h2><p>${authUser?'Las 50 más recientes están vinculadas a tu cuenta':'Las 50 más recientes se guardan en este dispositivo'}</p></div></div><div class="list">${state.attempts.map(attempt=>{const module=attempt.module==='all'?'Quiz combinado':modules().find(item=>item.id===attempt.module)?.title||'Módulo eliminado';return `<div class="list-item"><span style="font-size:25px" aria-hidden="true">${attempt.correct/attempt.total>=.8?'🏆':'📚'}</span><div class="grow"><h3>${esc(module)}</h3><p>${new Date(attempt.date).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'})} · ${attempt.mode==='study'?'Estudio':'Reto'} · ${difficultyLabel(attempt.difficulty)} · 🔥 ${attempt.bestStreak||0}</p></div><span class="pill">${attempt.correct}/${attempt.total}</span><b>${attempt.score} pts</b></div>`}).join('')}</div>`:`<div class="empty"><span class="big">◷</span><h2>Aquí aparecerá tu historial</h2><p>Completa una sesión para comenzar a medir tu avance.</p></div>`;
}

async function upload(files){
  document.body.dataset.busy='true';
  const pdfjs=await import('./pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc='./pdf.worker.mjs';
  for(const file of files){
    const fingerprint=`${file.name}:${file.size}:${file.lastModified}`;
    if(state.customModules.some(module=>module.fingerprint===fingerprint)){toast(`${file.name} ya está en tu biblioteca.`);continue}
    let doc;
    try{
      toast(`Procesando ${file.name} de forma local…`);
      doc=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;
      const pageTexts=[];
      for(let pageNumber=1;pageNumber<=Math.min(doc.numPages,80);pageNumber++){
        const page=await doc.getPage(pageNumber),content=await page.getTextContent();
        pageTexts.push(reconstructPageText(content.items));
      }
      const title=file.name.replace(/\.pdf$/i,''),id='pdf-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),studyStatements=collectStudyStatements(pageTexts),generated=generatePdfQuestions({moduleId:id,title,source:studyStatements,count:60});
      if(studyStatements.join(' ').length<120||!generated.length){toast(`No se encontró texto suficiente en ${file.name}. Si es un escaneo, conviértelo primero con OCR.`);continue}
      const newModule={id,title,short:`${doc.numPages} páginas · 60 preguntas locales`,icon:'📄',color:'#18c37e',questions:generated,studyStatements,generatorVersion:4,source:file.name,fingerprint};
      state.customModules.push(newModule);
      if(!save()){state.customModules=state.customModules.filter(module=>module.id!==id);continue}
      toast(`Módulo añadido: 60 preguntas y flashcards listas para desbloquear.`);
    }catch(error){
      console.error(error);
      toast(`No se pudo leer ${file.name}. Verifica que sea un PDF válido y sin contraseña.`);
    }finally{
      try{await doc?.destroy?.()}catch{}
    }
  }
  delete document.body.dataset.busy;
  renderLibrary();
}

function removeCustomModule(id){
  const module=state.customModules.find(item=>item.id===id);
  if(!module||!confirm(`¿Eliminar “${module.title}” y su progreso? Esta acción no afecta el PDF original.`))return;
  const ids=new Set((module.questions||[]).map(question=>question.id));
  state.customModules=state.customModules.filter(item=>item.id!==id);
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
$$('[data-theme-choice]').forEach(button=>button.onclick=()=>{state.settings.theme=button.dataset.themeChoice;state.settings.themeVersion=2;applyTheme();save();toast(`Tema ${themeNames[state.settings.theme]} activado.`)});
$('#contrastToggle').onclick=()=>{state.settings.contrast=state.settings.contrast==='light'?'dark':'light';applyTheme();save()};

document.addEventListener('click',event=>{if(!$('#themePanel').hidden&&!$('#themePanel').contains(event.target)&&!$('#themeToggle').contains(event.target))closeThemePanel()});
$('#accountOverlay').onclick=event=>{if(event.target===$('#accountOverlay'))closeAccount()};
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!$('#accountOverlay').hidden){if(authUser){closeAccount();$('#accountTrigger').focus()}return}
  if(event.key==='Escape'&&!$('#themePanel').hidden){closeThemePanel();$('#themeToggle').focus();return}
  if(['INPUT','TEXTAREA'].includes(event.target.tagName))return;
  const keys={a:0,'1':0,b:1,'2':1,c:2,'3':2,d:3,'4':3};
  if($('#quiz').classList.contains('active')){
    if(!session.answered&&keys[event.key.toLowerCase()]!==undefined){event.preventDefault();$(`[data-answer="${keys[event.key.toLowerCase()]}"]`)?.click()}
    else if(session.answered&&event.key==='Enter'){event.preventDefault();$('#next')?.click()}
    return;
  }
  if($('#flashcards').classList.contains('active')&&$('.card-session')){
    if(!cardSession.revealed&&[' ','Enter'].includes(event.key)){event.preventDefault();$('#flipCard')?.click()}
    else if(cardSession.revealed&&['1','2','3','4'].includes(event.key)){event.preventDefault();$$('[data-rate]')[Number(event.key)-1]?.click()}
  }
});
$$('[data-go]').forEach(button=>button.onclick=()=>{
  const name=button.dataset.go;
  if($('#quiz').classList.contains('active')&&!confirm('¿Salir de esta sesión? El intento actual no se guardará.'))return;
  if($('#flashcards').classList.contains('active')&&$('.card-session')&&!confirm('¿Cerrar este repaso de flashcards? El calendario ya guardó las tarjetas calificadas.'))return;
  if(name==='dashboard'){renderDashboard();show('dashboard',homeTitle())}
  if(name==='library')renderLibrary();
  if(name==='flashcards')renderFlashcards();
  if(name==='mistakes')renderMistakes();
  if(name==='history')renderHistory()
});
window.addEventListener('online',()=>{if(authUser&&syncStatus==='error')scheduleCloudSave()});

async function bootstrap(){
  setAppLocked(true);applyTheme();save();updateChrome();renderDashboard();
  if(!cloudEnabled){openAccount('login');return}
  setSyncStatus('syncing');
  try{
    const callback=await account.consumeUrlSession();
    if(callback?.user){authUser=callback.user;if(callback.type==='recovery'){renderPasswordUpdate();return}accountGate=null;await activateAccount();return}
  }catch(error){console.error(error);toast('El enlace de acceso ya no es válido. Solicita uno nuevo.')}
  const restored=await account.restoreSession();
  if(restored?.user){accountGate=null;await activateAccount()}
  else{syncStatus='local';updateAccountChrome();openAccount('login')}
}
bootstrap();
