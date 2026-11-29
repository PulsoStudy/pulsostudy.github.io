const knownMessages = new Set([
  'Escribe de 3 a 80 caracteres', 'Ya tienes 20 clases', 'El código no es válido',
  'No existe una clase con ese código', 'La clase llegó a su capacidad',
  'Ya hay un reto abierto', 'El reto ya cerró', 'La entrega no coincide con las preguntas'
]);

export function createClassroom({element, account, userId, topics, makeItems, onResult, escape, icon = () => ''}) {
  let revision = 0, roomId = null, timer, busy = false, draft = null;
  const topicTitle = id => topics.find(topic => topic.id === id)?.title || 'Tema de estudio';
  const query = selector => element.querySelector(selector);

  function leave() {
    revision++;
    roomId = null;
    busy = false;
    draft = null;
    clearTimeout(timer);
    element.removeAttribute('aria-busy');
  }

  function message(error) {
    if (error.code === 'PGRST202' || error.status === 404) return 'El servicio de clases todavía no está habilitado en esta instalación.';
    if (error.status === 401 || error.message === 'SESSION_REQUIRED') return 'Tu sesión terminó. Abre tu cuenta y vuelve a iniciar sesión.';
    if (error.code === '42501' || error.status === 403) return 'Tu cuenta no tiene acceso a esta clase o a esta acción.';
    if (knownMessages.has(error.message)) return error.message;
    return 'No se pudo conectar con las clases. Vuelve a intentarlo.';
  }

  async function run(task) {
    if (busy) return;
    const version = revision, owner = userId();
    const current = () => version === revision && owner && userId() === owner;
    busy = true;
    clearTimeout(timer);
    element.setAttribute('aria-busy', 'true');
    try {
      const result = await task(current);
      return current() ? result : undefined;
    } catch (error) {
      if (current() && query('[data-class-status]')) {
        query('[data-class-status]').textContent = message(error);
      }
    } finally {
      if (current()) {
        busy = false;
        element.removeAttribute('aria-busy');
      }
    }
  }

  function header(content) {
    element.innerHTML = `<div class="class-shell">${content}<p class="class-status" data-class-status role="status"></p></div>`;
  }

  function submitForm(selector, action) {
    query(selector).onsubmit = event => {
      event.preventDefault();
      if (busy) return;
      const values = new FormData(event.currentTarget);
      const buttons = [...event.currentTarget.querySelectorAll('button')];
      buttons.forEach(button => {button.disabled = true});
      run(action.bind(null,values)).finally(() => buttons.forEach(button => {button.disabled = false}));
    };
  }

  function open() {
    leave();
    header(`<div class="class-panel class-overview">
      <div class="class-heading"><span class="app-icon">${icon('people')}</span><h2>Mis clases</h2>
        <button type="button" class="ghost" data-class-refresh>Actualizar</button></div>
      <div data-class-list role="status">Cargando clases…</div>
    </div>
      <div class="class-actions class-hub">
        <form class="class-panel" data-class-join><h2>Unirme a una clase</h2>
          <label>Código de clase <input name="code" maxlength="24" autocomplete="off" autocapitalize="characters" required></label>
          <button class="secondary">Unirme</button>
        </form>
        <form class="class-panel" data-class-create><h2>Crear una clase</h2>
          <label>Nombre de la clase <input name="title" minlength="3" maxlength="80" required></label>
          <button class="ghost">Crear clase</button>
        </form>
      </div>`);
    query('[data-class-refresh]').onclick = open;
    submitForm('[data-class-create]', async (values,current) => {
      const id = await account.classRpc('create',{p_title:values.get('title')});
      if (current()) showRoom(id);
    });
    submitForm('[data-class-join]', async (values,current) => {
      const id = await account.classRpc('join',{p_code:values.get('code')});
      if (current()) showRoom(id);
    });
    run(async current => {
      const rooms = await account.classRpc('list');
      if (!current()) return;
      query('[data-class-list]').innerHTML = rooms.length
        ? `<ul class="class-list">${rooms.map(room =>
          `<li><button type="button" class="class-room-link" data-class-room="${escape(room.id)}">
            <span class="app-icon">${icon('people')}</span><b>${escape(room.title)}</b><small>${room.host?'Anfitrión':'Estudiante'}</small>${icon('arrow')}
          </button></li>`).join('')}</ul>`
        : '<p>Todavía no tienes clases. Crea una o usa el código que te compartieron.</p>';
      element.querySelectorAll('[data-class-room]').forEach(button => {
        button.onclick = () => showRoom(button.dataset.classRoom);
      });
    }).then(() => {
      const list = query('[data-class-list]');
      if (list?.textContent === 'Cargando clases…') list.textContent = 'Aquí aparecerán tus clases.';
    });
  }

  function showRoom(id) {
    leave();
    roomId = id;
    header('<button type="button" class="ghost" data-class-back>Volver a mis clases</button><button type="button" class="ghost" data-class-refresh>Actualizar</button>');
    query('[data-class-back]').onclick = open;
    query('[data-class-refresh]').onclick = () => loadRoom();
    loadRoom();
  }

  function schedule(action, delay) {
    clearTimeout(timer);
    timer = setTimeout(action,delay);
  }

  async function loadRoom() {
    if (!roomId) return;
    const before = revision;
    const loaded = await run(async current => {
      const snapshot = await account.classRpc('snapshot',{p_room:roomId});
      if (!current()) return;
      if (snapshot.challenge?.submitted) onResult(snapshot.challenge);
      renderRoom(snapshot);
      return true;
    });
    if (!loaded && revision === before && draft) schedule(loadRoom,4000);
  }

  function hostTools(snapshot) {
    const challenge = snapshot.challenge;
    const group = challenge?.group;
    return `<div class="class-panel">
      <h3>Código de invitación</h3>
      <p>Compártelo con los estudiantes de tu grupo.</p>
      <div class="class-toolbar"><code>${escape(snapshot.code)}</code><button type="button" class="ghost" data-copy-code>Copiar código</button></div>
    </div>
    ${challenge ? `<div class="class-panel">
      <h3>${challenge.open?'Reto abierto':'Último reto cerrado'}</h3>
      <p>${escape(topicTitle(challenge.topic))} · ${challenge.count} preguntas · ${challenge.responses} entregas</p>
      ${challenge.open?'<p data-class-clock></p><button type="button" class="ghost" data-class-close>Cerrar reto</button>':''}
      ${group?.length?`<details><summary>Resultados del grupo</summary><ol class="class-group">${group.map(item => `<li>${escape(item.text)} <b>${item.correct} de ${challenge.responses} acertaron</b></li>`).join('')}</ol></details>`
        : '<p>El resumen por pregunta aparece al cerrar el reto, si hay al menos tres entregas.</p>'}
    </div>` : ''}
    ${challenge?.open?'':`<form class="class-panel" data-class-start><h3>Iniciar un reto en vivo</h3>
      <div class="lesson-settings">
        <label>Tema <select name="topic">${topics.map(topic => `<option value="${escape(topic.id)}">${escape(topic.title)}</option>`).join('')}</select></label>
        <label>Preguntas <input type="number" name="count" value="10" min="1" max="40" required></label>
        <label>Minutos <input type="number" name="minutes" value="10" min="3" max="60" required></label>
      </div><button class="primary">Abrir reto</button>
    </form>`}`;
  }

  function studentTools(challenge) {
    if (!challenge) return '<div class="class-panel"><p>Los retos que abra el anfitrión aparecerán aquí.</p></div>';
    if (challenge.submitted) return `<div class="class-panel"><h3>Reto entregado</h3><p>Acertaste <b>${challenge.score} de ${challenge.count}</b>.</p><p>Tus errores se agregaron a tu repaso personal.</p></div>`;
    if (!challenge.open) return '<div class="class-panel"><h3>El reto cerró</h3><p>Vuelve cuando el anfitrión abra el siguiente.</p></div>';
    if (!draft || draft.id !== challenge.id) draft = {id:challenge.id,index:0,choices:[]};
    const question = challenge.items[draft.index];
    return `<div class="class-panel"><h3>${escape(topicTitle(challenge.topic))}</h3>
      <p data-class-clock></p><p>Pregunta ${draft.index+1} de ${challenge.count} · ${draft.choices.filter(Number.isInteger).length} contestadas</p>
      <fieldset class="class-question"><legend>${escape(question.text)}</legend>
        ${question.options.map((option,index)=>`<label><input type="radio" name="class-answer" value="${index}" ${draft.choices[draft.index]===index?'checked':''}> ${escape(option)}</label>`).join('')}
      </fieldset>
      <div class="class-toolbar">
        <button type="button" class="ghost" data-class-previous ${draft.index===0?'disabled':''}>Anterior</button>
        <button type="button" class="ghost" data-class-next ${draft.index+1===challenge.count?'disabled':''}>Siguiente</button>
        <button type="button" class="primary" data-class-submit>Entregar reto</button>
      </div>
      <p>Tu resultado es personal. El anfitrión ve los resultados agregados del grupo.</p>
    </div>`;
  }

  function renderRoom(snapshot) {
    const challenge = snapshot.challenge;
    header(`<div class="class-toolbar">
      <button type="button" class="ghost" data-class-back>Volver a mis clases</button>
      <button type="button" class="ghost" data-class-refresh>Actualizar</button>
    </div><div class="class-heading"><span class="app-icon">${icon('people')}</span>
      <h2>${escape(snapshot.title)}</h2><small>${snapshot.host?'Anfitrión':'Estudiante'}</small>
    </div>${snapshot.host?hostTools(snapshot):studentTools(challenge)}`);
    query('[data-class-back]').onclick = open;
    query('[data-class-refresh]').onclick = () => loadRoom();
    if (snapshot.host) bindHost(snapshot);
    else if (challenge?.open && !challenge.submitted) bindStudent(snapshot);

    const clock = query('[data-class-clock]');
    if (clock) {
      function tick() {
        const seconds = Math.max(0,Math.ceil((Date.parse(challenge.closes_at)-Date.now())/1000));
        clock.textContent = `Tiempo restante ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
        if (seconds > 0) schedule(tick,1000);
        else schedule(loadRoom,100);
      }
      tick();
    } else if (!snapshot.host && !challenge?.submitted) {
      schedule(loadRoom,7000);
    }
  }

  function bindHost(snapshot) {
    query('[data-copy-code]').onclick = async () => {
      const feedback = query('[data-class-status]');
      try {
        await navigator.clipboard.writeText(snapshot.code);
        feedback.textContent = 'Código copiado.';
      } catch {
        feedback.textContent = 'Selecciona el código para copiarlo.';
      }
    };
    if (query('[data-class-start]')) submitForm('[data-class-start]', async (values,current) => {
      const topic = values.get('topic'), count = Number(values.get('count'));
      const items = makeItems(topic,count).map(({id,module,text,options,answer})=>({id,module,text,options,answer}));
      if (items.length !== count) {
        query('[data-class-status]').textContent = `Este tema tiene ${items.length} preguntas disponibles para el reto.`;
        return;
      }
      await account.classRpc('start',{p_room:snapshot.id,p_topic:topic,p_minutes:Number(values.get('minutes')),p_items:items});
      if (current()) showRoom(snapshot.id);
    });
    if (query('[data-class-close]')) query('[data-class-close]').onclick = () => {
      if (!confirm('¿Cerrar el reto? Ya no se podrán recibir nuevas entregas.')) return;
      run(async current => {
        await account.classRpc('close',{p_room:snapshot.id,p_challenge:snapshot.challenge.id});
        if (current()) showRoom(snapshot.id);
      });
    };
  }

  function bindStudent(snapshot) {
    const challenge = snapshot.challenge;
    element.querySelectorAll('[name="class-answer"]').forEach(input => {
      input.onchange = () => {draft.choices[draft.index] = Number(input.value)};
    });
    const step = offset => {
      if (busy) return;
      draft.index += offset;
      renderRoom(snapshot);
      query('.class-question').setAttribute('tabindex','-1');
      query('.class-question').focus();
    };
    query('[data-class-previous]').onclick = () => step(-1);
    query('[data-class-next]').onclick = () => step(1);
    query('[data-class-submit]').onclick = () => {
      const pending = challenge.count-draft.choices.filter(Number.isInteger).length;
      if (pending && !confirm(`Quedan ${pending} preguntas sin responder. ¿Entregar el reto?`)) return;
      run(async current => {
        const choices = Array.from({length:challenge.count},(_,i)=>draft.choices[i]??-1);
        const result = await account.classRpc('submit',{p_challenge:challenge.id,p_choices:choices});
        if (!current()) return;
        onResult({...challenge,...result});
        showRoom(roomId);
      }).then(() => {
        if (query('[data-class-submit]') && roomId === snapshot.id) schedule(loadRoom,4000);
      });
    };
  }

  return {open,leave};
}
