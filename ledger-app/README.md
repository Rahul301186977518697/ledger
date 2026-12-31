# Ledger — run it locally on Windows

## 1. Install Node.js (one-time setup)
If you don't already have it: go to https://nodejs.org, download the **LTS** installer for Windows, and run it (default options are fine). This installs both `node` and `npm`.

Check it worked — open **Command Prompt** or **PowerShell** and run:
```
node -v
npm -v
```
Both should print a version number.

## 2. Unzip the project
Right-click the downloaded `ledger-app.zip` → **Extract All** → pick a folder (e.g. `C:\Users\<you>\ledger-app`).

## 3. Open a terminal in that folder
In File Explorer, open the extracted `ledger-app` folder, click the address bar, type `cmd`, and press Enter — that opens Command Prompt already inside the folder. (PowerShell works the same way.)

## 4. Install dependencies
```
npm install
```
This downloads React, the chart library, and the icon library. Takes a minute or two the first time.

## 5. Run it
```
npm run dev
```
It'll print a local address, typically:
```
Local:   http://localhost:5173/
```
Open that in your browser (Chrome, Edge, Firefox all fine). The app is now running.

## 6. Stopping it
Back in the terminal, press `Ctrl + C`.

## Notes
- Your data (expenses, goals, settings) is saved in the browser's local storage on this machine only — it won't sync anywhere else, and clearing your browser data will clear it too.
- To run it again later, you only need step 5 (`npm run dev`) from inside the folder — no need to reinstall.
- If `npm install` fails with a permissions or network error, try running Command Prompt **as Administrator**, or check that your antivirus/firewall isn't blocking npm.
