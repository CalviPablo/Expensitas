Quiero rediseñar completamente Expensitas para que deje de ser solo una herramienta técnica que “extrae rubros de un PDF” y pase a ser una experiencia útil, clara y potente para usuarios comunes: propietarios, inquilinos y consorcistas que quieren entender sus expensas.

Contexto del producto:
Expensitas permite subir un PDF de expensas y analiza gastos, rubros, totales, alertas y conceptos principales. Actualmente ya extrae muchos items y clasifica rubros, pero la UI es demasiado técnica y cuando el total general no se detecta bien, la experiencia se siente como un error. Quiero cambiar el enfoque.

Objetivo principal:
Transformar Expensitas en una especie de “auditor inteligente de expensas” que traduzca una liquidación confusa a lenguaje humano, marque gastos relevantes, detecte aumentos/extraordinarios/cosas raras y ayude al usuario a saber qué consultar o reclamar.

No quiero venderlo como:
“IA que lee PDFs”.

Quiero que se sienta como:
“Entendé qué estás pagando, qué cambió, qué revisar y qué podés preguntarle a la administración.”

Necesito que hagas un rediseño completo de producto, UI/UX y arquitectura frontend/backend.

Prioridades del rediseño:

1. Nueva experiencia principal del resultado

La pantalla de resultado no debe arrancar con cosas técnicas como:

* total no comparable
* debug
* cobertura no calculable
* candidatos de total

Debe arrancar con una lectura humana:

Ejemplo:
“Análisis parcial útil”
“Se identificaron $51.133.095 en gastos clasificados. No se pudo validar con confianza el total general del PDF, pero el análisis permite entender los principales rubros del mes.”

Crear estados claros:

* ANALISIS_CONFIABLE
* ANALISIS_PARCIAL
* ANALISIS_NO_CONFIABLE

Y para total general:

* TOTAL_OK
* TOTAL_NOT_FOUND
* TOTAL_REJECTED
* TOTAL_AMBIGUOUS

Nunca mostrar “total detectado incompatible” si no hay total detectado.

2. Rediseño visual de la pantalla de resultado

Proponer e implementar una UI moderna, clara y mobile-first.

Secciones recomendadas:

A. Hero del análisis
Debe mostrar:

* Nombre del consorcio
* Período
* Estado del análisis con semáforo:

  * Verde: confiable
  * Amarillo: parcial
  * Rojo: no confiable
* Resumen corto en lenguaje humano
* Monto identificado
* Total general validado o mensaje claro si no se pudo validar

B. “Qué pasó este mes”
Una explicación breve:

* Rubro más alto
* Rubros principales
* Posibles gastos extraordinarios
* Si hay total no validado, explicarlo sin sonar a error técnico

C. Cards de rubros
Mostrar rubros principales con:

* Nombre
* Monto
* Porcentaje sobre gastos identificados
* Confianza
* Badge: ordinario / extraordinario / revisar
* Mini explicación

Ejemplo:
“Seguridad — $12.273.785 — 24% de los gastos identificados”
“Alto impacto en el mes.”

D. Gastos principales
Lista limpia de gastos principales, pero sin textos OCR larguísimos.
Necesito:

* descripción resumida
* monto
* rubro
* etiqueta si parece extraordinario
* botón/ver detalle para texto original
* limpieza de texto repetido

E. Alertas útiles
No alertas técnicas. Alertas accionables:

* “No se pudo validar el total general”
* “Hay gastos extraordinarios relevantes”
* “Hay conceptos con descripciones poco claras”
* “Hay posibles textos repetidos por OCR”
* “Este rubro concentra gran parte del gasto”

Cada alerta debe tener:

* título claro
* explicación simple
* severidad
* acción sugerida

F. Preguntas sugeridas para la administración
Esta sección es clave.
Generar preguntas concretas y educadas basadas en el análisis.

Ejemplo:

* “¿Podrían indicar cuál es el total general de gastos del período?”
* “¿Podrían detallar qué incluye el gasto de seguridad por $12.273.785?”
* “¿El gasto de mantenimiento extraordinario fue aprobado o informado previamente?”
* “¿Podrían aclarar los conceptos que figuran como factura servicio período mayo 2026?”

Agregar botón:
“Copiar mensaje para la administración”

G. Mensaje listo para WhatsApp/email
Generar automáticamente un texto formal y corto para enviar a la administración.

Ejemplo:
“Hola, estuve revisando la liquidación de expensas de mayo 2026 y quería consultar algunos puntos…”

H. Debug oculto
Mover todo lo técnico a un acordeón:
“Ver detalles técnicos”
Ahí mostrar:

* items extraídos
* duplicados descartados
* candidatos de total encontrados
* candidatos descartados
* razones de descarte
* cobertura
* logs de confianza

3. Copywriting

Reescribir todos los textos del sistema para que sean humanos.

Evitar:

* total no comparable
* cobertura no calculable
* total detectado incompatible
* error en extracción

Usar:

* “No se pudo validar el total general”
* “Análisis parcial”
* “Se muestran solo los gastos identificados”
* “Este resultado puede servir para revisar rubros, pero no para confirmar el total final”
* “Revisar con la administración”

4. Nueva estructura de datos

Crear un contrato de salida más robusto, por ejemplo:

{
"analysisStatus": "ANALISIS_CONFIABLE" | "ANALISIS_PARCIAL" | "ANALISIS_NO_CONFIABLE",
"period": "05/2026",
"consortiumName": "...",
"summary": {
"humanTitle": "...",
"humanDescription": "...",
"identifiedExpensesTotal": 51133095,
"mainInsight": "...",
"confidenceMessage": "..."
},
"totalGeneral": {
"status": "TOTAL_OK" | "TOTAL_NOT_FOUND" | "TOTAL_REJECTED" | "TOTAL_AMBIGUOUS",
"selectedAmount": null,
"coverage": null,
"message": "...",
"candidatesFound": 0,
"candidatesRejected": 0,
"rejectionReasons": []
},
"rubrics": [
{
"name": "seguridad",
"amount": 12273785,
"percentageOfIdentified": 24,
"confidence": 96,
"type": "ordinario" | "extraordinario" | "revisar",
"insight": "..."
}
],
"topExpenses": [
{
"description": "...",
"cleanDescription": "...",
"shortDescription": "...",
"amount": 6131718,
"rubric": "seguridad",
"confidence": 90,
"isExtraordinary": false,
"needsReview": false,
"originalText": "..."
}
],
"alerts": [
{
"title": "...",
"message": "...",
"severity": "low" | "medium" | "high",
"action": "..."
}
],
"suggestedQuestions": [
{
"question": "...",
"reason": "..."
}
],
"adminMessage": "...",
"debug": {
"itemsExtracted": 69,
"duplicatesDiscarded": 0,
"itemsAccepted": 69,
"totalCandidates": {
"found": [],
"rejected": [],
"selected": null
}
}
}

5. Mejoras en extracción y limpieza

Además del rediseño visual, revisar:

A. Limpieza de OCR
Hay textos repetidos como:

* “Factura nº 5307 Fecha de Pago...” repetido varias veces
* “redepagoredepago”
* descripciones duplicadas dentro del mismo gasto

Crear funciones:

* cleanRepeatedText()
* normalizeExpenseDescription()
* getShortExpenseDescription()
* detectRepeatedOcrFragments()

B. Gastos principales
No mostrar descripciones crudas enormes.
Mostrar una versión resumida y limpia.
El texto completo debe quedar disponible en “Ver original”.

C. Dedupe
Mejorar deduplicación por:

* monto igual o muy cercano
* misma factura
* mismo rubro
* descripción similar
* proveedor similar

Si no se descarta, guardar razón en debug.

6. Funcionalidad revolucionaria / diferencial

Quiero agregar features que hagan que Expensitas sea realmente útil:

A. “Qué deberías revisar”
Una sección con hallazgos accionables:

* Gastos extraordinarios grandes
* Rubros que concentran mucho gasto
* Conceptos ambiguos
* Total no validado
* Posibles duplicados
* Gastos con baja confianza

B. “Preguntale esto a la administración”
Generar preguntas automáticas basadas en los hallazgos.

C. “Mensaje listo para copiar”
Un texto formal, amable y concreto para WhatsApp/email.

D. “Explicado simple”
Cada rubro debe tener una mini explicación:

* qué incluye normalmente
* por qué puede subir
* qué conviene revisar

E. “Nivel de confianza”
El sistema debe ser honesto:

* qué pudo leer bien
* qué no pudo confirmar
* qué se debería verificar manualmente

F. Comparación futura
Diseñar la UI preparada para comparar con mes anterior:

* subió/bajó por rubro
* diferencias principales
* gastos nuevos
* gastos que desaparecieron
* evolución mensual

Aunque no se implemente todo ahora, dejar componentes y estructura preparada.

7. Entregables que quiero

Primero analizá el código actual y ubicá:

* dónde se procesa el PDF
* dónde se arma el análisis
* dónde se generan rubros
* dónde se generan alertas
* dónde se renderiza la UI
* dónde está el debug

Después proponé un plan de cambios.

Luego implementá en etapas:

Etapa 1:

* Nuevo contrato de análisis
* Estados claros de análisis y total
* Corrección de mensajes inconsistentes

Etapa 2:

* Rediseño de UI de resultado
* Hero del análisis
* Cards de rubros
* Alertas accionables
* Debug oculto

Etapa 3:

* Preguntas sugeridas
* Mensaje para administración
* Limpieza de descripciones OCR

Etapa 4:

* Preparar comparación mensual futura
* Mejorar dedupe/debug

Importante:
No quiero cambios cosméticos superficiales. Quiero que la app se sienta como un producto real, confiable, simple y útil para personas que no entienden expensas.

Mantener honestidad:
Si el total no se puede validar, decirlo claramente.
Si el análisis es parcial, mostrarlo como parcial pero útil.
Nunca inventar totales.
Nunca calcular cobertura si el total no es confiable.

Resultado esperado:
Para un caso donde:

* Se identifican $51.133.095 en gastos
* Hay 69 items
* No se encuentra total general confiable

La UI debería decir algo como:

Título:
“Análisis parcial útil”

Descripción:
“Se identificaron $51.133.095 en gastos clasificados para mayo 2026. No se pudo validar con confianza el total general del PDF, por lo que no calculamos cobertura. Aun así, el análisis permite entender los principales rubros y detectar puntos para revisar.”

Alertas:

* “Total general no validado”
* “Hay gastos relevantes de mantenimiento y servicios”
* “Algunas descripciones parecen venir de OCR repetido”

Preguntas sugeridas:

* “¿Podrían indicar el total general de gastos del período?”
* “¿Podrían detallar los principales gastos de servicios y seguridad?”
* “¿Qué gastos corresponden a extraordinarios y cuáles a ordinarios?”

El resultado debe sentirse útil, no roto.
