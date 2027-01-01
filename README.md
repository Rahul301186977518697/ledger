# Ledger

Ledger is a personal finance app for tracking expenses and income, monitoring
monthly budgets, setting savings goals, and weighing a purchase against the
money left for the month. It includes spending analysis and insights, with
optional AI-assisted entry checks and advice.

## How it is built

Ledger is a React 18 single-page app built and bundled with Vite. The live site
uses the root entry path `index.html` → `src/main.jsx` → `src/App.jsx`. The app
shell manages navigation and shared ledger data; UI and calculations are
grouped under `src/features/`, with shared components in `src/components/`.

The GitHub Actions workflow builds the root app and publishes the generated
`dist/` directory to GitHub Pages.

## Run and test locally

```powershell
npm ci
npm run dev
```

Open the local URL printed by Vite. Run the tests and production build with:

```powershell
npm test
npm run build
```

## Data and AI

Ledger stores expenses, income, goals, settings, and AI configuration in this
browser's local storage. There is no app backend. If the browser rejects a
read or write, Ledger displays a warning; clearing this site's browser data
removes the saved ledger.

Choose USD or INR in **Settings**. Existing amounts stay stored in USD and are
converted for display and entry using a daily cached exchange rate. The app
uses the Frankfurter public rate service; INR selection requires a cached or
retrievable rate.

AI features use OpenRouter and are optional. To enable them, open **Settings**,
enter an OpenRouter API key and a model ID available in the OpenRouter catalog,
then save. The default model is `google/gemma-4-31b-it:free`. The key stays in
this browser's local storage, but it is visible to anyone using that browser.
Values sent for AI features go to OpenRouter. Do not put an API key in source
code or GitHub Pages settings and expect it to stay private.

## Publish with GitHub Pages

The included workflow deploys the root app when changes are pushed to `main`.
To enable it:

1. Push the repository to GitHub.
2. In **Settings → Pages**, set the source to **GitHub Actions**.
3. Wait for **Deploy to GitHub Pages** in the **Actions** tab to finish.

Vite uses the repository subpath for a project site and the root path for a
repository named `<owner>.github.io`.
