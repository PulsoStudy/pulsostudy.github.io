# Pulso Study

Aplicación web de estudio inspirada en la energía de Kahoot y la claridad de Quizlet. Incluye cuestionarios, flashcards, repetición espaciada, progreso por tema, historial y procesamiento local de PDFs.

El acceso requiere una cuenta gratuita. El portal permite registrarse con nombre, correo y contraseña, y sincroniza el progreso entre dispositivos mediante Supabase.

## Sitio público

[https://pulsostudy.github.io/](https://pulsostudy.github.io/)

## Funciones principales

- «Cultura general» es el único material inicial de la biblioteca. Tiene un PDF de ocho capítulos y 48 preguntas con referencias por página.
- El progreso y el repaso de los tres temas anteriores siguen disponibles para quienes ya los practicaron. Las clases conservan esos temas para sus retos.
- Sesiones exactas de 1 a 40 preguntas únicas, con aislamiento estricto del tema.
- Selección adaptativa que prioriza errores y material no visto.
- Opciones reorganizadas en cada intento sin cambiar la respuesta correcta.
- Nivel real visible en cada pregunta, incluso cuando una sesión larga necesita niveles de respaldo.
- Modo Estudio con explicación inmediata y modo Reto con puntos por racha.
- Estudiar ahora combina casos nuevos para los errores, tarjetas pendientes y preguntas sin ver en planes estimados de 5, 10 o 20 minutos.
- Simulacro con reloj opcional y calificación al entregar. La revisión explica las cuatro opciones y muestra las páginas de referencia.
- Clases con código, retos cronometrados y resultados personales. El anfitrión ve resultados agrupados al cerrar el reto si hay al menos tres entregas.
- Flashcards ilimitadas, desbloqueo progresivo y calendario de repetición espaciada.
- Repaso unificado de errores de quiz y tarjetas vencidas.
- Resultados con aciertos, errores y preguntas sin responder, con acceso directo a los conceptos que requieren práctica.
- Actividad de los últimos siete días que diferencia sesiones de práctica y repaso. Conserva las fechas disponibles del historial anterior.
- Dashboard con siguiente mejor acción, dominio por cobertura y precisión, y métricas reales.
- Tema Bosque predeterminado con acentos menta, variantes Enfoque, Esmeralda y Menta, y fondo oscuro o claro.
- Identidad de página y pulso, portada ilustrada de Cultura general e Historial agrupado por fecha. Las fuentes Inter y Source Serif 4 se sirven con el sitio e incluyen sus licencias.
- Carga local de PDFs con detección de duplicados y hasta 60 preguntas por archivo según el texto disponible.
- Interfaz responsiva, atajos de teclado y soporte para movimiento reducido.
- Registro e inicio de sesión con nombre visible, correo y contraseña.
- Confirmación con reenvío, recuperación de contraseña, perfil editable y cierre de sesión.
- Comprobación preventiva del servicio y mensajes específicos para correo sin confirmar, credenciales, límites de envío y caídas de red.
- Progreso aislado por usuario y sincronización automática con tolerancia a desconexiones.
- Portal obligatorio: la biblioteca y las herramientas permanecen bloqueadas hasta iniciar sesión.
- El progreso local de versiones anteriores puede incorporarse a la primera cuenta sin perderse.

## Ejecutar

Requiere Node.js 18 o posterior. No necesita instalar dependencias.

```bash
npm start
```

Abre `http://localhost:4173`.

## Probar

```bash
npm test
```

Las pruebas validan unicidad, aislamiento temático, cantidad exacta, dificultad, selección priorizada, rachas, dominio, repetición espaciada, generación paginada y flujos de cuenta con un servicio de correo simulado.

Los cuestionarios y simulacros de Cultura general admiten 40 preguntas por sesión. El simulacro indica cuántas preguntas con evidencia paginada tiene cada material. El PDF de Cultura general está disponible en el sitio. Para abrir una referencia de un PDF propio, selecciona tu copia desde el botón de la fuente.

Para inspeccionar distribución, longitud de preguntas y posibles pistas en las opciones:

```bash
npm run audit
```

## Configuración de cuentas

La versión pública ya está conectada al proyecto Supabase de Pulso Study. Las siguientes instrucciones sirven para reproducir la configuración en otro proyecto:

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. Abre **SQL Editor**, pega el contenido de `supabase-schema.sql` y ejecútalo. Esto crea únicamente la tabla de progreso y sus políticas RLS.
3. En **Project Settings > API**, copia la URL del proyecto y la clave pública `anon` o `publishable`.
4. Coloca esos dos valores en `cloud-config.js`:

```js
export const cloudConfig = {
  supabaseUrl: 'https://TU-PROYECTO.supabase.co',
  supabaseAnonKey: 'TU-CLAVE-PUBLICA',
  siteUrl: 'https://pulsostudy.github.io/'
};
```

La clave pública puede estar en el navegador. Nunca utilices la clave `service_role`. La seguridad se apoya en las políticas RLS: cada sesión solo puede leer y escribir la fila cuyo `user_id` coincide con su identidad.

5. En **Authentication > URL Configuration**, usa `https://pulsostudy.github.io/` como Site URL y añádela también a Redirect URLs.
6. En **Authentication > Sign In / Providers**, conserva la confirmación por correo habilitada.
7. En **Authentication > Emails > SMTP Settings**, configura un proveedor SMTP propio y un remitente verificado. El proveedor integrado solo envía a direcciones autorizadas del equipo. Mantén las credenciales SMTP en Supabase.
8. Para habilitar **Clases**, ejecuta también `supabase-classes.sql` en SQL Editor. La migración crea tablas nuevas en un esquema privado y mantiene las cuentas y su progreso actual.

Antes de publicar, prueba con una dirección que no pertenezca al equipo: registro, confirmación, inicio, recuperación, reenvío, cierre y acceso desde otro navegador.

La confirmación por correo permanece activa. El registro público está habilitado y los usuarios anónimos están deshabilitados.

## Datos y privacidad

- Con una cuenta activa, existe una copia local para trabajar sin conexión y otra vinculada al usuario en Supabase.
- El almacenamiento local de versiones anteriores solo se usa para migrar el progreso a una cuenta; no permite entrar sin autenticación.
- PDF.js procesa los archivos originales en el dispositivo. La cuenta sincroniza las preguntas y los fragmentos de evidencia que se generan.
- Las clases utilizan el banco público. Los documentos personales quedan en la biblioteca del estudiante.
- La app detecta el mismo archivo por nombre, tamaño y fecha para evitar duplicados accidentales.
- Eliminar un módulo personal borra su progreso local, pero nunca modifica el PDF original.
- La generación local utiliza fragmentos extraídos del archivo. Conviene revisar sus preguntas antes de utilizarlas como evaluación formal.

## Arquitectura

- `data.js`: módulos y banco académico inicial.
- `general-knowledge.js` y `cultura-general.pdf`: el material inicial y sus preguntas de práctica.
- `advanced-questions.js`: casos y preguntas de razonamiento avanzado.
- `quiz-engine.js`: aislamiento, unicidad, prioridades, mezcla por nivel, racha, dominio y repetición espaciada.
- `study-cases.js` y `study-engine.js`: casos con referencias, selección de simulacros y planes personales.
- `classroom.js` y `supabase-classes.sql`: interfaz de clases y validación de invitaciones, entregas y resultados en el servidor.
- `pdf-question-generator.js`: reconstrucción de texto y generación local basada en evidencia.
- `app.js`: interfaz, persistencia, navegación, progreso, temas y flujos de estudio.
- `auth-service.js`: registro, sesiones, estado del servicio, reenvío, recuperación, perfil y sincronización del progreso.
- `cloud-config.js`: URL y clave pública del proyecto de autenticación.
- `supabase-schema.sql`: tabla privada por usuario y políticas RLS.
- `styles.css` y `enhancements.css` contienen el diseño base y el tema Bosque configurable.
- `tests.mjs`: verificaciones automatizadas.

Cada pregunta contiene `id`, `module`, `difficulty`, `text`, cuatro `options`, índice `answer`, `explanation` y, cuando corresponde, `skill`.
