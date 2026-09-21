# Auditoría integral de Pulso Study

Fecha de revisión: 18 de septiembre de 2026.

## Resumen ejecutivo

La revisión cubrió interfaz, navegación, cuestionarios, preguntas, progreso, rachas, flashcards, repaso, historial, persistencia, carga de PDFs, accesibilidad, respuesta móvil, privacidad y preparación para publicación.

Se conservaron todas las correcciones previas: máximo de 40, cantidad exacta, ausencia de repetición dentro de la sesión, aislamiento del tema, progreso independiente, racha coherente, flashcards ilimitadas y notificaciones basadas solo en datos reales.

Además, se corrigieron cinco riesgos funcionales:

1. Una pregunta de respaldo podía mostrar el nivel solicitado, no su nivel real.
2. La sesión adaptativa no priorizaba suficientemente errores y contenido nuevo.
3. El mismo PDF podía añadirse varias veces.
4. Datos locales dañados podían romper la inicialización.
5. El repaso de flashcards no resolvía un error aunque el usuario demostrara dominio.

## Diseño visual y personalización

- El color principal cambió de morado a un sistema verde contemporáneo.
- Esmeralda es el tema predeterminado.
- Se añadieron variantes Bosque y Menta.
- Se añadió contraste oscuro o claro y la elección persiste en el navegador.
- Gradientes, foco, navegación, botones, tarjetas, progreso y estados activos usan variables coherentes.
- El selector de apariencia es accesible mediante teclado, comunica su estado y se cierra con Escape o al hacer clic fuera.
- El color del navegador se adapta al fondo claro u oscuro.
- La interfaz mantiene una estética original, sin copiar la identidad visual de Kahoot o Quizlet.

## Dashboard

- Conserva dominio, precisión, flashcards y sesiones.
- Añade una recomendación accionable calculada a partir de errores, tarjetas vencidas y tema más débil.
- Muestra contenido aún no visto, temas con dominio alto y pendientes reales.
- El dominio sigue combinando precisión y cobertura: una sola respuesta correcta no produce 100%.
- Las tarjetas de módulo muestran la fuente para aumentar trazabilidad.

## Biblioteca y módulos

- Cada módulo conserva su banco y progreso independiente.
- Los módulos personales pueden eliminarse explícitamente.
- Eliminar un módulo limpia preguntas vistas, tarjetas, errores y estadísticas asociados.
- El historial conserva la sesión y la identifica como módulo eliminado, evitando corrupción referencial.
- Los PDFs duplicados se detectan por nombre, tamaño y fecha.
- Volver a elegir el mismo archivo funciona porque el campo de carga se reinicia.

## Configuración de sesiones

- El control permite de 1 a 40 preguntas, limitado por el contenido real.
- La vista previa muestra la mezcla exacta de Fácil, Media, Difícil y Examen antes de empezar.
- Adaptativa equilibra niveles y prioriza errores o material nuevo.
- Un nivel explícito se usa primero; si se piden más preguntas que las existentes en ese nivel, se completa con los niveles más cercanos.
- La explicación ya no afirma incorrectamente que todas las preguntas mantienen el mismo nivel.
- La fuente y las garantías de aislamiento se muestran antes de iniciar.

## Motor de cuestionarios

- Deduplica por identificador y por texto normalizado.
- Filtra estrictamente por módulo antes de completar la cantidad.
- Mantiene el máximo de 40.
- Usa Fisher–Yates en lugar de ordenar con un valor aleatorio.
- Prioriza errores, después preguntas nuevas y finalmente material ya practicado.
- Adaptativa intercala niveles para evitar bloques monótonos.
- Reorganiza las opciones conservando la respuesta correcta.
- Verifica antes de iniciar que la cantidad construida sea exactamente la solicitada.
- Cada pregunta muestra su dificultad real, habilidad cognitiva y documento fuente.

## Dificultad académica

- Banco inicial: 180 preguntas, 60 por presentación.
- Distribución por módulo: 10 Fácil, 10 Media, 20 Difícil y 20 Examen.
- Las 40 preguntas de una sesión Difícil se completan con Difícil y Examen, nunca con Fácil.
- Las 40 de Examen se completan con Examen y Difícil.
- Las operaciones incluyen clasificación múltiple, comparación, secuencia, relación estructura-función, cadena causal, diagnóstico diferencial, casos y síntesis.
- Las opciones de Difícil y Examen se equilibraron en extensión para evitar que la respuesta correcta destaque por ser la más larga.
- Las explicaciones permanecen vinculadas al contenido de los PDFs.

## Respuesta, puntaje y racha

- La racha actual aumenta solo con aciertos consecutivos y vuelve a cero al fallar.
- La mejor racha histórica se conserva.
- En Reto, la primera respuesta correcta vale la base; el bono aparece desde la segunda respuesta consecutiva.
- Tras responder se señala la opción elegida, la correcta y el razonamiento.
- El botón Siguiente recibe el foco para un flujo predecible con teclado.
- El resultado muestra la mezcla real de niveles y permite repasar únicamente los errores de esa sesión.

## Flashcards y aprendizaje continuo

- No existe límite global ni diario de flashcards.
- Se desbloquean al ver una pregunta o al completar un módulo.
- El repaso elimina duplicados entre errores y tarjetas vencidas.
- “Bien” o “Fácil” resuelve el error asociado; “Difícil” lo reduce y “Otra vez” lo refuerza.
- El calendario conserva intervalos, repeticiones, lapsos y fecha de revisión.
- Se añadieron atajos: Espacio/Enter para voltear y 1–4 para calificar.
- La barra de avance empieza mostrando la tarjeta actual, no 0%.

## Historial

- Conserva las 50 sesiones más recientes.
- Añade promedio por sesión, preguntas respondidas y puntos acumulados.
- Guarda mezcla de dificultad y preguntas falladas para futuras acciones de refuerzo.
- Los datos antiguos siguen siendo compatibles.

## PDFs añadidos

- El procesamiento continúa siendo local con PDF.js.
- El texto se reconstruye por coordenadas y líneas.
- Cada archivo produce hasta 60 preguntas: 10 Fácil, 10 Media, 20 Difícil y 20 Examen.
- Las preguntas fáciles enmascaran conceptos reales.
- Las medias evalúan continuación contextual.
- Las difíciles evalúan evidencia doble.
- Examen exige seleccionar una síntesis que conserve ambos fragmentos sin agregar información.
- Se eliminaron marcadores como “opción no respaldada”.
- Se explica cuando un archivo parece escaneado y requiere OCR.
- Los módulos antiguos se regeneran automáticamente con la versión nueva.

## Persistencia y tolerancia a fallos

- La versión de almacenamiento migró sin perder datos previos.
- Arrays y objetos guardados se validan antes de usarse.
- IDs vistos y módulos completados se deduplican.
- Los errores de cuota de almacenamiento producen un aviso comprensible.
- Si guardar un PDF falla, el módulo provisional se revierte.

## Usuarios y cuentas

- El registro o inicio de sesión es obligatorio antes de acceder a cualquier herramienta.
- Registro e inicio de sesión aceptan nombre visible, correo y contraseña.
- El perfil permite cambiar el nombre y cerrar sesión.
- La recuperación de contraseña se realiza mediante un enlace seguro enviado por el proveedor de autenticación.
- Los enlaces de confirmación y recuperación vuelven únicamente a la URL pública autorizada.
- El flujo de recuperación valida el token antes de permitir establecer una contraseña nueva.
- Cada usuario utiliza una clave local distinta y una fila de nube protegida por su identidad.
- Las políticas RLS impiden que una cuenta lea o modifique el progreso de otra.
- El progreso local de versiones anteriores puede incorporarse al primer inicio de una cuenta sin perder intentos, errores, flashcards ni PDFs.
- Navegación, biblioteca, quizzes, flashcards, historial y carga de PDFs permanecen inertes mientras no exista una sesión válida.
- La sincronización guarda primero en el dispositivo, tolera desconexiones y reintenta al recuperar internet.
- Las sesiones vencidas renuevan su token antes de sincronizar.
- La contraseña nunca se guarda en el estado de Pulso.

## Accesibilidad y experiencia móvil

- Enlace para saltar al contenido.
- Navegación con nombre accesible y estado mediante `aria-current`.
- Selectores y temas comunican `aria-pressed`.
- Barras de quiz y flashcards usan `role="progressbar"`.
- Pregunta y respuestas se relacionan mediante `aria-labelledby`.
- Toasts y explicaciones usan regiones vivas.
- Foco visible de alto contraste en todos los controles.
- Los íconos decorativos se ocultan de tecnologías de asistencia.
- Se respeta `prefers-reduced-motion`.
- La navegación móvil conserva sus cinco destinos.
- Preguntas extensas, tarjetas, estadísticas, temas y acciones se reacomodan en pantallas estrechas.

## Matriz de verificación

| Área | Verificación | Resultado |
| --- | --- | --- |
| Banco inicial | 180 IDs y textos únicos | Aprobado |
| Tema | 40/40 preguntas del módulo elegido | Aprobado |
| Dificultad | 40 Difícil/Examen sin preguntas fáciles | Aprobado |
| Nivel visible | Coincide con la dificultad real | Aprobado |
| Adaptación | Errores y preguntas nuevas primero | Aprobado |
| Opciones | Respuesta preservada tras aleatorización | Aprobado |
| Cantidad | 1–40 exactas, sin repetir texto ni ID | Aprobado |
| Racha | Reinicio actual y conservación del máximo | Aprobado |
| Dominio | Precisión multiplicada por cobertura | Aprobado |
| Repaso | Unión sin duplicados de quiz y flashcards | Aprobado |
| PDF local | 60 preguntas, duplicados detectados | Aprobado |
| Temas | Tres verdes y contraste claro/oscuro | Aprobado |
| Teclado | Quiz y flashcards operables | Aprobado |
| Datos previos | Migración y saneamiento | Aprobado |
| Cuentas | Registro, sesión, perfil y recuperación preparados | Aprobado |
| Privacidad por usuario | RLS por `auth.uid()` | Aprobado |
| Sin conexión | Copia local y reintento de sincronización | Aprobado |
| Backend | Proyecto saludable, correo habilitado y registro público activo | Aprobado |
| Rutas de autenticación | Site URL y redirect allow-list limitados al sitio público | Aprobado |
