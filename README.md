# Redoble

De **MP3 a partitura de batería**. Detecta bombo, caja, charles, toms y platos, dibuja el pentagrama en clave de percusión y te deja corregir el groove en una rejilla.

El análisis corre en tu PC: el audio no se sube a ningún servidor.

- Repositorio: **https://github.com/mikelzalacain/Redoble**
- Vista previa: **https://mikelzalacain.github.io/Redoble/**

En Cursor del PC: **Clone repo** → pega `https://github.com/mikelzalacain/Redoble.git`

## Local

Necesitas Node.js 20 o superior.

```bash
npm install
npm run dev
```

Abre [http://127.0.0.1:43147](http://127.0.0.1:43147).

Suelta un MP3 (también WAV, M4A, OGG o FLAC) o pulsa **Probar con un groove de ejemplo**.

Build estática (la misma que GitHub Pages):

```bash
npm run build
npm start
```

## Qué puedes hacer

- Transcribir un tema a 4/4 (bombo, caja, charles, toms, crash, ride)
- Corregir golpes en la rejilla
- Ajustar tempo, resolución (8 / 16 / 32) y sensibilidad
- Escuchar original, kit reconstruido, o los dos
- Exportar MIDI (batería GM), MusicXML (MuseScore / Guitar Pro), SVG o PDF

## Cómo sacarle partido

- Lo más limpio: una pista de batería sola, un ensayo cerca del kit, o un tema donde bombo y caja se oigan claros.
- En mezclas densas, baja o sube la **sensibilidad**, pulsa **Volver a transcribir** y corrige celdas.
- Por defecto analiza los primeros 90 segundos.

## Limitaciones

No es un transcriptor de estudio. Separa percusión, busca ataques y clasifica por espectro. No lee ghost notes finas ni distingue siempre un crash de un charles abierto. La rejilla está pensada para eso.

## Publicar

Sigue [PUBLICAR.md](PUBLICAR.md): repo en GitHub + GitHub Pages.

## Licencia

[MIT](LICENSE) © Mikel Zalacain
