# Mesa TAI

Mesa de estudio para Técnicos Auxiliares de Informática de la Administración del Estado (TAI, ingreso libre). Interfaz de cuaderno con fondo cálido y acentos en azul tinta.

## Abrir en GitHub Pages

1. Crea un repositorio en GitHub e incorpora el contenido del ZIP en la raíz de la rama `main`. El archivo `index.html` debe quedar visible en el primer nivel.
2. En **Settings → Pages**, elige **Deploy from a branch**, rama **main**, carpeta **/(root)** y guarda.
3. Abre la URL que aparece cuando termine la publicación.

[Documentación de GitHub Pages](https://docs.github.com/es/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Abrir en tu ordenador

Extrae todo el ZIP en una carpeta y abre \`index.html\` con doble clic. El temario, los tests y las flashcards funcionan al abrirlo así. Los enlaces a fuentes externas y a cuadernillos oficiales requieren conexión. Si cambias de carpeta o de navegador, puedes trasladar el progreso con su copia en JSON.

Puedes probar también con \`node scripts/servidor.cjs\` en \`http://127.0.0.1:4173/\`. Si editas el banco o la teoría en JSON, actualiza las copias para la apertura directa con \`node scripts/preparar-local.cjs\`. Compruébalas con \`node scripts/preparar-local.cjs --check\`.

## Organización

- **Temario** abre cuatro páginas de bloque y 34 páginas de tema según el [Anexo V del BOE-A-2026-24839](https://www.boe.es/buscar/doc.php?id=BOE-A-2026-24839). Cada tema tiene un resumen, la teoría convertida en texto web y las notas de revisión cuando procede. El complemento sobre el ENS se consulta desde I.8. Las páginas de imagen sin texto extraíble se reflejan en el inventario.
- **Tests** reúne las baterías de los apuntes con filtros de bloque, tema, origen y número de preguntas. El banco editable está en `estudio/preguntas.json`. La respuesta es un índice de 0 a 3. Para preguntas de los apuntes, `origin` guarda la batería, tema de origen, número original, página del enunciado y página de la clave. En la corrección se distingue la plantilla del material de las respuestas actualizadas con una fuente contrastada.
- **Flashcards** ofrece 204 tarjetas, seis por tema. Puedes recorrer la colección, abrir tarjetas por separado o practicar con intervalos de repaso.
- **Simulacros** y **Supuestos** mantienen los cuatro modos de 120 minutos y los seis supuestos. El reparto de preguntas de teoría en los simulacros originales es orientativo. Sus notas son puntuaciones directas de práctica.
- La mesa guarda tareas, notas, temas, sesiones e historial en el navegador. Usa la copia de progreso para mover los datos entre direcciones o dispositivos.

## Criterios de importación

El banco suma 3.609 preguntas. 3.190 proceden de 31 baterías de los apuntes. El resto corresponde al banco anterior, incluidas 77 referencias a preguntas del INAP. Las 77 referencias del INAP (cuadernillos TAI libre 2023 y 2024, primera parte) incluyen ya el enunciado y las cuatro opciones transcritos del cuadernillo oficial; la clave es la de la plantilla. Las marcas «OR» de los apuntes se conservan como metadato de origen. La etiqueta de examen oficial se reserva para las referencias verificadas del banco anterior.

Se importaron preguntas con cuatro opciones diferenciadas y clave recuperable. Se descartaron enunciados duplicados en el mismo tema, preguntas incompletas y el anexo de III.2 cuyo solucionario corresponde a periféricos. Los ejercicios abiertos quedan fuera del corrector. Las soluciones con indicación «Plantilla del temario» conservan la clave de esos materiales y requieren contraste individual antes de tomarlas como respuestas oficiales.

Las preguntas 40, 69 y 128 de I.4 se ajustaron a la reforma del TREBEP de noviembre de 2026. La pregunta 178 del test de I.6 se reescribió para distinguir firma de cifrado. El tema I.5 incluye la actualización de la regla electoral y la denominación de las secciones judiciales. I.7 matiza el plazo de notificación de brechas y remite al calendario consolidado de IA.

`estudio/temario.md` agrupa los resúmenes para llevarlos a Word. El temario desarrollado está en `estudio/temas`. Puedes descargar el apunte breve de cada tema en su página.

## Comprobar el banco

```sh
node scripts/validar.cjs
```

El comando comprueba cobertura, preguntas, claves, referencias y tamaño de los supuestos. Funciona con Node.js y sin instalar paquetes.

## Formato de los apuntes

- Tipografía: Literata (SIL OFL, en `assets/fonts`), la alternativa libre más cercana a Bookerly, la fuente de los PDF. Si Bookerly está instalada en el equipo, se usa primero.
- `assets/formato.js` convierte el texto de cada página en títulos, listas anidadas, definiciones en negrita, recuadros de «focos de examen» y esquemas.
- `node scripts/limpiar-apuntes.cjs` corrige restos de la extracción del PDF («MT A», espacios antes de la puntuación, árboles partidos). Es idempotente; después ejecuta `node scripts/preparar-local.cjs`.

## Tema visual

`assets/tema.css` aplica el estilo neobrutalista («E» del lienzo «Mesa TAI — rediseños»): cabecera superior, bordes negros, sombras duras y colores planos, con Archivo e Inter locales (`assets/fonts`). Los apuntes largos mantienen Literata. Para volver al aspecto anterior, quita el `<link>` de `tema.css` en `index.html`.

## Lectura por puntos

La teoría de cada tema se lee por puntos, no por páginas del PDF: cada página de la lectura es un punto completo con sus subapartados (1, 1.1, 1.2…; en I.1 e I.2, cada apartado en romanos). Cada punto indica las páginas del PDF que cubre. El reparto sigue el índice real de cada PDF original (`estudio/indices/<tema>.json`, sacado de las primeras páginas de cada PDF). En los temas cuyo índice usa números romanos (I.1, I.2, I.3, I.4 y II.1), cada página de la lectura es un número romano con todo lo que contiene, precedido por su epígrafe superior (por ejemplo «2 · I. Características generales…»). En los demás, cada página es un punto de primer nivel con sus subapartados. `node scripts/organizar-por-indice.cjs --dry` muestra el resultado sin escribir nada; después de aplicarlo, ejecuta `node scripts/limpiar-apuntes.cjs` y `node scripts/preparar-local.cjs`. Las secciones de «Preguntas» y «Fuentes» de algunos PDF no están en el texto de la mesa y no aparecen como página.
