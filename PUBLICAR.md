# Publicar Redoble en GitHub

Destino: **https://github.com/mikelzalacain/redoble**  
Web: **https://mikelzalacain.github.io/redoble/**

## 1. Crear el repositorio

En GitHub: [github.com/new](https://github.com/new)

- Nombre: `redoble`
- Público
- **Sin** README, .gitignore ni licencia (ya van en este proyecto)

O con GitHub CLI, desde la carpeta del proyecto:

```bash
gh repo create redoble --public --description "De MP3 a partitura de batería" --source . --remote github --push
```

Si el remoto `origin` ya apunta a Cursor, añade GitHub a mano:

```bash
git remote add github https://github.com/mikelzalacain/redoble.git
git push -u github main
```

## 2. Activar GitHub Pages

1. En el repo: **Settings → Pages**
2. **Source:** GitHub Actions
3. El workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publica cada push a `main`

La primera vez GitHub puede pedir confirmación del entorno `github-pages`.

## 3. Comprobar

En unos minutos debe verse:

- El código en https://github.com/mikelzalacain/redoble
- La app en https://mikelzalacain.github.io/redoble/

## Temas del repo (opcional)

```bash
gh repo edit mikelzalacain/redoble --add-topic drums --add-topic music --add-topic sheet-music --add-topic nextjs
```

## Notas

- La app es estática (`output: "export"`). No hace falta Vercel ni un servidor Node en producción.
- `GITHUB_PAGES=true` pone el `basePath` `/redoble` para que CSS y JS carguen en GitHub Pages.
- `public/.nojekyll` evita que Pages ignore la carpeta `_next`.
