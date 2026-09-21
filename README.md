# Pulso Study

Aplicación web de estudio inspirada en la energía de Kahoot y la claridad de Quizlet. Incluye cuestionarios, flashcards, repetición espaciada, progreso por tema, historial y procesamiento local de PDFs.

El acceso requiere una cuenta gratuita. El portal permite registrarse con nombre, correo y contraseña, y sincroniza el progreso entre dispositivos mediante Supabase.

## Sitio público

[https://pulsostudy.github.io/](https://pulsostudy.github.io/)

## Funciones principales

- 180 preguntas iniciales respaldadas por los tres PDFs: 60 por módulo.
- 120 preguntas de nivel Difícil o Examen con análisis, secuencias, relaciones causales y casos.
- Sesiones exactas de 1 a 40 preguntas únicas, con aislamiento estricto del tema.
- Selección adaptativa que prioriza errores y material no visto.
- Opciones reorganizadas en cada intento sin cambiar la respuesta correcta.
- Nivel real visible en cada pregunta, incluso cuando una sesión larga necesita niveles de respaldo.
- Modo Estudio con explicación inmediata y modo Reto con puntos por racha.
- Flashcards ilimitadas, desbloqueo progresivo y calendario de repetición espaciada.
- Repaso unificado de errores de quiz y tarjetas vencidas.
- Dashboard con siguiente mejor acción, dominio por cobertura y precisión, y métricas reales.
- Tema Enfoque predeterminado: turquesa azul-verde de alto contraste, con variantes Esmeralda, Bosque y Menta, además de fondo oscuro o claro.
- Carga local de PDFs con detección de duplicados y generación de 60 preguntas por archivo.
- Interfaz responsiva, atajos de teclado y soporte para movimiento reducido.
- Registro e inicio de sesión con nombre visible, correo y contraseña.
- Recuperación de contraseña, perfil editable y cierre de sesión.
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

Las pruebas validan unicidad, aislamiento temático, cantidad exacta, dificultad, selección priorizada, rachas, dominio, repetición espaciada y generación local.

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
  supabaseAnonKey: 'TU-CLAVE-PUBLICA'
};
```

La clave pública puede estar en el navegador. Nunca utilices la clave `service_role`. La seguridad se apoya en las políticas RLS: cada sesión solo puede leer y escribir la fila cuyo `user_id` coincide con su identidad.

En **Authentication > URL Configuration**, configura como Site URL la dirección pública de Pulso Study. Si se activa la confirmación por correo, añade también esa dirección a Redirect URLs.

La confirmación por correo permanece activa. El registro público está habilitado y los usuarios anónimos están deshabilitados.

## Datos y privacidad

- Con una cuenta activa, existe una copia local para trabajar sin conexión y otra vinculada al usuario en Supabase.
- El almacenamiento local de versiones anteriores solo se usa para migrar el progreso a una cuenta; no permite entrar sin autenticación.
- Los PDFs se procesan en el dispositivo con PDF.js y no se envían a ningún servidor.
- La app detecta el mismo archivo por nombre, tamaño y fecha para evitar duplicados accidentales.
- Eliminar un módulo personal borra su progreso local, pero nunca modifica el PDF original.
- La generación local utiliza fragmentos extraídos del archivo. Conviene revisar sus preguntas antes de utilizarlas como evaluación formal.

## Arquitectura

- `data.js`: módulos y banco académico inicial.
- `advanced-questions.js`: casos y preguntas de razonamiento avanzado.
- `quiz-engine.js`: aislamiento, unicidad, prioridades, mezcla por nivel, racha, dominio y repetición espaciada.
- `pdf-question-generator.js`: reconstrucción de texto y generación local basada en evidencia.
- `app.js`: interfaz, persistencia, navegación, progreso, temas y flujos de estudio.
- `auth-service.js`: registro, sesiones, recuperación, perfil y sincronización del progreso.
- `cloud-config.js`: URL y clave pública del proyecto de autenticación.
- `supabase-schema.sql`: tabla privada por usuario y políticas RLS.
- `styles.css` + `enhancements.css`: diseño base y sistema visual configurable con tema Enfoque predeterminado.
- `tests.mjs`: verificaciones automatizadas.

Cada pregunta contiene `id`, `module`, `difficulty`, `text`, cuatro `options`, índice `answer`, `explanation` y, cuando corresponde, `skill`.
