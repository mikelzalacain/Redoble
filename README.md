# Redoble

App de escritorio (en el navegador) para pasar un **MP3 a partitura de batería**. Detecta bombo, caja, charles, toms y platos, dibuja el pentagrama en clave de percusión y te deja corregir el groove en una rejilla.

Todo el análisis corre en tu PC: el audio no se sube a ningún servidor.

## Qué hace

1. Abres un MP3, WAV, M4A, OGG o FLAC, o pruebas el groove de ejemplo.
2. Redoble separa la percusión del resto de la mezcla, busca ataques y estima el tempo.
3. Escribe la partitura (4/4) y una rejilla de 16avos para editar golpes.
4. Escuchas el original, el kit reconstruido, o los dos a la vez.
5. Exportas MIDI (canal de batería GM), MusicXML (MuseScore / Guitar Pro), SVG o PDF (imprimir).

## Cómo ejecutarlo

Necesitas Node.js 20 o superior.

```bash
npm install
npm run dev
```

Abre [http://127.0.0.1:43147](http://127.0.0.1:43147).

Para una build de producción:

```bash
npm run build
npm start
```

## Cómo sacarle partido

- Lo más limpio: una pista de batería sola, un ensayo grabado cerca del kit, o un tema donde el bombo y la caja se oigan claros.
- En mezclas con guitarra muy distorsionada o electrónica, el detector se equivoca. Baja o sube la **sensibilidad**, pulsa **Volver a transcribir** y corrige celdas en la rejilla.
- El fragmento por defecto son los primeros 90 segundos, para no quedarte esperando en temas largos.
- El MIDI entra en cualquier DAW como batería General MIDI (notas 36 bombo, 38 caja, 42 charles, etc.).

## Limitaciones

No es un transcriptor mágico de estudio. Es un analizador de espectro y ataques: no lee “intención” ni ghost notes finas, ni distingue siempre un crash de un charles abierto. La rejilla está pensada para eso.

## Stack

Next.js, TypeScript, Tailwind, shadcn/ui y VexFlow para el pentagrama.
