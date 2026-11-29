// Los escenarios son ficticios. Las páginas corresponden a los PDFs originales.
const cases = [
  ['bio','historia','anamnesis',[4,6,11], 'En una segunda consulta, el dolor de Andrés sigue y aparece hematemesis. ¿Qué información de la primera anamnesis conviene documentar junto a ese cambio?', [
    ['Los episodios anteriores y el uso habitual de ibuprofeno por la lesión de espalda.', 'La anamnesis registra ambos antecedentes. El cambio posterior se interpreta junto con esa historia.'],
    ['Solo los días de uso del medicamento indicado en la primera consulta.', 'El dato describe el tratamiento reciente y deja fuera la recurrencia y el consumo habitual.'],
    ['Solo si recibió un medicamento de generación más reciente.', 'El cambio de fármaco no responde qué antecedentes ya existían antes de la consulta.'],
    ['Solo si el dolor fue intenso en el momento de llegar.', 'La intensidad describe el episodio, pero omite el curso temporal y la exposición habitual.']
  ]],
  ['bio','consulta','anamnesis',[2,4,11,12], 'En el caso de Andrés, alguien anota «tomaba ibuprofeno para el dolor abdominal». ¿Cuál es la corrección más fiel a la anamnesis?', [
    ['Lo tomaba con frecuencia por una lesión de espalda y refirió episodios previos de dolor epigástrico.', 'Su respuesta distingue el motivo del medicamento de los episodios abdominales.'],
    ['Empezó a tomarlo tres días antes para el episodio abdominal.', 'Los tres días corresponden al episodio actual, no al inicio de ese consumo.'],
    ['Lo usaba desde la segunda consulta por la hematemesis.', 'El consumo se menciona en la primera anamnesis, antes de que aparezca ese signo.'],
    ['Buscaba aliviar el dolor abdominal previo sin tomar nada para la espalda.', 'La presentación identifica la lesión de espalda como el motivo de ese consumo.']
  ]],
  ['bio','turno','riesgos',[13,16,17], 'Una estudiante fuma, refiere burnout y recibe apoyo constante de su familia. ¿Cómo se clasifica este conjunto usando las tablas de la presentación?', [
    ['Un riesgo biológico, un riesgo psicológico y una protección social.', 'La tabla agrupa fumar, burnout y un núcleo familiar fuerte en esas categorías, respectivamente.'],
    ['Un riesgo social, un riesgo biológico y una protección psicológica.', 'La tabla ubica el consumo de tabaco entre los biológicos y el burnout entre los psicológicos.'],
    ['Un riesgo biológico, una protección psicológica y un riesgo social.', 'El burnout aparece como riesgo y el apoyo familiar como protección.'],
    ['Una protección biológica, un riesgo psicológico y una protección social.', 'El apoyo familiar puede proteger, pero fumar aparece entre los riesgos.']
  ]],
  ['bio','presion','riesgos',[13,16,17], 'Un perfil registra vacunación, baja autoestima y presión académica. ¿Qué interpretación conserva las tres categorías y su papel?', [
    ['Protección biológica, riesgo psicológico y riesgo social.', 'Las vacunas son protectoras. La falta de autoestima y la presión académica aparecen entre los riesgos.'],
    ['Protección social, riesgo psicológico y riesgo biológico.', 'La tabla coloca las vacunas en la esfera biológica y la presión académica en la social.'],
    ['Protección biológica, riesgo social y protección psicológica.', 'La autoestima es psicológica y su falta se registra como riesgo.'],
    ['Riesgo biológico, protección psicológica y riesgo social.', 'La vacunación se lista como protección y la baja autoestima como riesgo.']
  ]],
  ['bio','ambiente','modelo',[13,14,15], 'Dos personas tienen antecedentes físicos similares. Una enfrenta presión laboral y estrés; la otra cuenta con apoyo familiar. ¿Qué conclusión admite el modelo?', [
    ['El ambiente y las emociones pueden cambiar el perfil de protección o susceptibilidad.', 'La similitud biológica no elimina la influencia psicológica ni social. El modelo integra las tres.'],
    ['La similitud física implica el mismo perfil de riesgo.', 'La conclusión omite diferencias psicológicas y sociales que sí considera el modelo.'],
    ['El ambiente determina por sí solo quién enfermará.', 'El material habla de participación y susceptibilidad, no de una causa social única.'],
    ['El apoyo familiar protege solo si desaparece antes el estrés.', 'El modelo considera factores simultáneos; no establece esa condición para la protección.']
  ]],
  ['bio','tres-dimensiones','modelo',[13,14,15,17], 'Un equipo quiere usar el modelo para comparar programas de prevención. ¿Qué diseño refleja mejor el enfoque de las diapositivas?', [
    ['Registrar cuidados físicos, bienestar emocional y redes de apoyo de cada participante.', 'Estas observaciones cubren las dimensiones biológica, psicológica y social.'],
    ['Medir ejercicio, nutrición y vacunación como evaluación completa.', 'Aporta indicadores biológicos y deja fuera las otras dos dimensiones.'],
    ['Registrar apoyo familiar, entorno y presión académica como evaluación completa.', 'Aporta el ambiente social y deja sin evaluar los antecedentes físicos y emocionales.'],
    ['Medir autoestima y motivación, usando su promedio como indicador físico.', 'Ambas son variables psicológicas y no sustituyen una observación biológica.']
  ]],
  ['signos','registro','observacion',[2,3,4,5], 'Una persona refiere náuseas y una enfermera observa un vómito. ¿Cuál registro distingue correctamente ambas observaciones?', [
    ['Náuseas como síntoma y vómito observado como signo.', 'Las náuseas son una percepción de la persona. El episodio observado puede constatarse externamente.'],
    ['Ambas como signos porque ocurrieron en la consulta.', 'El lugar no vuelve objetiva la percepción subjetiva de náusea.'],
    ['Ambas como síntomas porque pertenecen a un mismo episodio.', 'El episodio tiene dos datos distintos, uno referido y otro observado.'],
    ['Náuseas como signo y vómito observado como síntoma.', 'Invierte quién percibe cada dato y cómo se puede constatar.']
  ]],
  ['signos','fiebre','observacion',[2,3,4,5], 'En una ficha se anotan dos datos: temperatura elevada medida y dolor de cabeza informado. ¿Qué criterio permite distinguirlos?', [
    ['La temperatura se mide externamente y el dolor se conoce por el relato de la persona.', 'Separa un signo objetivo de una sensación subjetiva.'],
    ['La temperatura queda como síntoma si la persona también dice sentir calor.', 'La sensación y la medición son datos distintos. La medición sigue siendo objetiva.'],
    ['El dolor es signo si el profesional pregunta qué tan intenso es.', 'Una escala de relato no cambia quién percibe el dolor.'],
    ['Los dos son signos porque se pueden escribir en la misma ficha.', 'Registrar un dato no lo vuelve observable por un tercero.']
  ]],
  ['signos','hematoma','tejido',[2,4,6,7], 'Después de un golpe, una persona refiere dolor y el examinador observa un hematoma. ¿Qué anotación conserva la diferencia entre lesión y observación?', [
    ['Hematoma como lesión observable y dolor como síntoma referido.', 'El hematoma es un ejemplo de lesión en la presentación. Al observarse también aporta un signo.'],
    ['Hematoma como síntoma y dolor como lesión de tejido.', 'La presentación incluye el hematoma entre las lesiones. El dolor referido es subjetivo.'],
    ['Ambos como lesiones porque aparecieron después del golpe.', 'La coincidencia temporal no convierte la sensación de dolor en daño tisular documentado.'],
    ['El hematoma solo puede ser lesión, incluso si un tercero lo observa.', 'La diapositiva de lesiones indica que una lesión puede considerarse signo.']
  ]],
  ['signos','eritema','tejido',[2,4,6,7], 'Al revisar una ficha, el equipo ve que un eritema observado se anotó únicamente como «molestia referida». ¿Qué registro es más preciso?', [
    ['Registrar el eritema como hallazgo observable y separar cualquier molestia referida.', 'El eritema se presenta como ejemplo de lesión y su observación puede funcionar como signo.'],
    ['Mantener «molestia referida» porque toda lesión se conoce por el relato.', 'La lesión puede ser observada y la molestia es otro dato, subjetivo.'],
    ['Cambiar ambos registros a lesión sin describir el eritema.', 'El reporte de molestia no demuestra por sí mismo daño tisular.'],
    ['Registrar el eritema solo si la persona lo sintió.', 'El dato observado por un tercero no depende de la percepción del paciente.']
  ]],
  ['signos','reporte','criterio',[2,4,6,9], 'Un informe mezcla citas del paciente y observaciones del profesional en una sola categoría. ¿Qué cambio ayuda más a mejorar la precisión descrita en el material?', [
    ['Separar lo medido de lo referido y señalar qué hallazgos son lesiones.', 'Conserva el origen de cada dato y permite relacionar parámetros precisos con lo que se estudia.'],
    ['Registrar solo la lista de diagnósticos posibles.', 'Elimina los parámetros que la presentación propone distinguir.'],
    ['Reunir todos los datos visibles y omitir lo que la persona percibe.', 'El dato subjetivo todavía aporta información y merece identificarse por separado.'],
    ['Clasificar por intensidad y usar la misma categoría para todos.', 'La intensidad no reemplaza los criterios de objetividad, percepción y daño tisular.']
  ]],
  ['signos','tres-datos','criterio',[2,3,4,5,6,7,9], 'Se reportan náuseas, se mide fiebre y se observa un hematoma. ¿Qué resumen mantiene las tres distinciones antes de relacionarlas con una enfermedad?', [
    ['Náuseas referidas, fiebre medida y hematoma como lesión observable.', 'Distingue el síntoma, el signo y el daño tisular observable sin añadir un diagnóstico.'],
    ['Náuseas medidas, fiebre referida y hematoma subjetivo.', 'Invierte qué datos fueron percibidos por la persona y cuáles pudieron observarse.'],
    ['Tres signos equivalentes porque se registraron a la vez.', 'El relato de náuseas sigue siendo un síntoma. El hematoma merece la clasificación adicional de lesión.'],
    ['Tres lesiones porque podrían relacionarse con una misma enfermedad.', 'La relación con una enfermedad no demuestra que todos los datos sean daño tisular.']
  ]],
  ['cardio','trazador','circulacion',[18,19,20,21], 'Un trazador llega desde el cuerpo a la aurícula derecha. ¿Qué combinación describe su paso a la siguiente cámara y el destino posterior?', [
    ['Tricúspide, ventrículo derecho y pulmones.', 'La circulación menor conduce la sangre desde la aurícula derecha al ventrículo derecho y luego a los pulmones.'],
    ['Mitral, ventrículo izquierdo y pulmones.', 'La mitral comunica las cámaras izquierdas y la salida del ventrículo izquierdo se dirige a la aorta.'],
    ['Tricúspide, ventrículo derecho y aorta.', 'Acertó el paso derecho, pero la aorta pertenece a la salida izquierda de la circulación mayor.'],
    ['Válvula pulmonar, ventrículo derecho y pulmones.', 'La válvula pulmonar va después del ventrículo derecho. El paso desde la aurícula es la tricúspide.']
  ]],
  ['cardio','retorno','circulacion',[19,20,21], 'Un diagrama une «venas pulmonares» con «aurícula derecha». ¿Qué recorrido corrige el retorno y mantiene la salida hacia el organismo?', [
    ['Aurícula izquierda, mitral, ventrículo izquierdo, válvula aórtica y aorta.', 'Las venas pulmonares regresan al lado izquierdo, que envía la sangre a la circulación general.'],
    ['Aurícula izquierda, tricúspide, ventrículo izquierdo, válvula aórtica y aorta.', 'El regreso es izquierdo, pero la válvula auriculoventricular izquierda es la mitral.'],
    ['Aurícula derecha, tricúspide, ventrículo derecho, válvula pulmonar y pulmones.', 'Este es el recorrido derecho que lleva sangre hacia pulmones, no el regreso desde ellos.'],
    ['Aurícula izquierda, mitral, ventrículo izquierdo, válvula pulmonar y pulmones.', 'El trayecto termina en la aorta. La válvula pulmonar corresponde a la salida derecha.']
  ]],
  ['cardio','intercambio','vasos',[27,28,29], 'Para explicar cómo llegan los nutrientes a un tejido, un estudiante dibuja una red que conecta dos tipos de vasos. ¿En cuál estructura debe ubicar el intercambio?', [
    ['En la red capilar, entre los lados arterial y venoso.', 'Los capilares enlazan ambos lados y son el sitio de intercambio de gases y nutrientes.'],
    ['En el tramo arterial, antes de llegar a los capilares.', 'La diapositiva asigna el intercambio a los vasos más pequeños de la red capilar.'],
    ['En el retorno venoso, después de abandonar los capilares.', 'El retorno transporta sangre desde la red. El intercambio descrito ocurre dentro de ella.'],
    ['En la unión directa de arterias y venas, fuera de la red capilar.', 'Se omitiría la estructura cuya función específica es el intercambio.']
  ]],
  ['cardio','capas','capas',[10,12,14], 'En un esquema, una etiqueta señala el revestimiento que toca la cavidad ventricular y otra la capa contráctil. ¿Cómo deben nombrarse, en ese orden?', [
    ['Endocardio y miocardio.', 'El endocardio recubre las cámaras; el miocardio está formado por miocitos cardíacos.'],
    ['Miocardio y endocardio.', 'Invierte la capa que recubre la cavidad y la que contrae el corazón.'],
    ['Pericardio y miocardio.', 'El miocardio sí es muscular, pero el pericardio es el saco externo que aloja al corazón.'],
    ['Endocardio y pericardio.', 'El endocardio sí toca la cámara. El pericardio no es la capa muscular.']
  ]],
  ['cardio','hipoxia','epo',[40,41,43], 'En un ejercicio, disminuye el oxígeno disponible. ¿Qué respuesta enlaza correctamente el estímulo, el órgano productor y el proceso estimulado?', [
    ['Hipoxia, producción renal de eritropoyetina y aumento de eritropoyesis.', 'La presentación señala que una hormona renal responde a la hipoxia y estimula la producción de eritrocitos.'],
    ['Hipoxia, producción medular de eritropoyetina y aumento de eritropoyesis.', 'La médula es sitio de formación de eritrocitos; la hormona se atribuye al riñón.'],
    ['Hipoxia, producción renal de eritropoyetina y aumento de trombopoyesis.', 'El órgano productor es correcto, pero la respuesta corresponde a eritrocitos y no a plaquetas.'],
    ['Hipoxia, menor eritropoyetina renal y aumento de leucopoyesis.', 'Confunde tanto la dirección de la respuesta como la línea celular que se estimula.']
  ]],
  ['cardio','renal','epo',[40,43,48,57], 'Un mapa debe explicar por qué una enfermedad renal crónica puede asociarse con menos eritrocitos. ¿Qué relación está respaldada por las diapositivas?', [
    ['Menor eritropoyetina renal y menos estímulo para formar eritrocitos.', 'La presentación relaciona enfermedad renal crónica con menor producción de esta hormona que estimula la eritropoyesis.'],
    ['Mayor eritropoyetina renal y supresión de la eritropoyesis.', 'La hormona estimula el proceso. Además, el caso descrito presenta disminución de su producción.'],
    ['Menor eritropoyetina y menor formación de plaquetas como causa directa.', 'La EPO se vincula a formar eritrocitos; la formación de plaquetas es la trombopoyesis.'],
    ['Menor eritropoyetina fabricada por los eritrocitos circulantes.', 'La presentación atribuye la producción de la hormona a los riñones.']
  ]]
];

export const studyCases = cases.map(([module, slug, concept, sourcePages, text, choices]) => ({
  id: `case-${module}-${slug}`,
  module, concept, sourcePages, text,
  difficulty: 'exam',
  skill: 'Caso aplicado',
  options: choices.map(([option]) => option),
  rationales: choices.map(([, reason]) => reason),
  explanation: choices[0][1],
  answer: 0
}));

const conceptsByModule = {
  bio: {
    anamnesis: /andrés|andres|epig[áa]stri|ibuprofen|omeprazol|pantoprazol|hematemesis|anamnesis/,
    riesgos: /fumar|burnout|vacuna|presión|autoestima|núcleo familiar|factor(es)? de (riesgo|protección)/,
    modelo: /equilibrio|modelo|ambiente|biopsicosocial/
  },
  signos: {
    tejido: /hematoma|eritema|necrosis|daño (tisular|a un tejido)|agente/,
    observacion: /náusea|dolor de cabeza|fiebre|vómito|cuantificable|alucinaci/,
    criterio: /diagnóstic|criterio|parámetro|diferenci|clasific/
  },
  cardio: {
    circulacion: /circulación|ventrículo|aurícula|tricúspide|mitral|pulmonar|válvula|venas cavas|aorta/,
    vasos: /capilar|paredes|yugular|carótida|radial|seno coronario/,
    capas: /pericardio|endocardio|miocardio|epicardio|capa/,
    epo: /eritropoy|hipoxia|renal|riñ[oó]n/
  }
};

export function identifyConcept(question) {
  if (question?.concept) return question.concept;
  const rules = Object.entries(conceptsByModule[question?.module] || {});
  for (const text of [question?.text, question?.explanation]) {
    const match = rules.find(([, pattern]) => pattern.test(String(text || '').toLocaleLowerCase('es')));
    if (match) return match[0];
  }
  return null;
}
