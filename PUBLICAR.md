# Publicar Redoble en GitHub

Destino: **https://github.com/mikelzalacain/Redoble**  
Web: **https://mikelzalacain.github.io/Redoble/**

## Primera vez

```bash
git remote add github https://github.com/mikelzalacain/Redoble.git
git push -u github main
```

En el repo: **Settings → Pages → Source: GitHub Actions**.

El workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publica cada push a `main`.

## Comprobar

- Código: https://github.com/mikelzalacain/Redoble
- App: https://mikelzalacain.github.io/Redoble/

## Notas

- La app es estática (`output: "export"`). No hace falta Vercel ni un servidor Node.
- `GITHUB_PAGES=true` pone el `basePath` `/Redoble` para GitHub Pages.
- `public/.nojekyll` evita que Pages ignore la carpeta `_next`.
