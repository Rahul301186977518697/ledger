# Ledger

## Run locally

```powershell
npm ci
npm run dev
```

Open the local URL printed by Vite. Run `npm run build` to verify a production build.

## OpenRouter AI configuration

The app does not include an API key. In Ledger, open **Settings**, enter your
OpenRouter API key and a model ID currently available in the OpenRouter model
catalog, then save. The default model is `google/gemma-4-31b-it:free`.

The key is saved in this browser's local storage. AI requests send the entered
ledger values to OpenRouter. A key used in a browser is not secret from that
browser's user; do not put a key in source code or GitHub Pages settings and
expect it to stay private. Revoke any key that was previously bundled with this
project and create a replacement.

## Publish with GitHub Pages

The included GitHub Actions workflow builds and deploys the top-level app when
you push to `main`. Vite automatically uses the repository subpath for a
project site, and the root path for a repository named `<owner>.github.io`.

1. Publish this project folder to a **public** GitHub repository under your
   account (for example, `ledger-app`; free GitHub Pages hosting requires a
   public repository on the free plan). GitHub Desktop can create a repository
   from an existing folder and publish it; choose `main` as the branch.
2. On GitHub, open the repository's **Settings → Pages** and set **Build and
   deployment → Source** to **GitHub Actions**.
3. Open the **Actions** tab and wait for **Deploy to GitHub Pages** to finish.
   The deployed project site will be
   `https://<owner>.github.io/<repository>/`.
4. Open **Settings** in the deployed app and enter your replacement API key in
   that browser. Do not add the key to repository files or Actions secrets.
