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
