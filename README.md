# Breathe ESG Website

React + Node + SQLite local website for Breathe ESG.

## Run in VS Code

1. Open this folder in VS Code:
   `C:\Users\Shabana SB\OneDrive\Documents\New project\health-risk-react`

2. Open the VS Code terminal.

3. Install packages if needed:
   ```bash
   npm install
   ```

4. Start the app:
   ```bash
   npm run dev
   ```

   If PowerShell blocks `npm`, use:
   ```bash
   npm.cmd run dev
   ```

5. Open:
   `http://127.0.0.1:5173`

## Login and Signup

- Sign up creates a user in SQLite.
- Login checks the saved user email and password.
- Password must have:
  - At least 8 characters
  - At least 1 uppercase letter
  - At least 1 symbol

## Profile and Document Upload

After login, open `Profile`.

- Upload an ESG document such as `.txt`, `.csv`, `.json`, `.xml`, `.log`, or `.pdf`.
- The app calculates a carbon emission score.
- It detects the likely source, such as SAP/fuel, electricity/utility, or travel.
- It assigns a likely emission scope: Scope 1, Scope 2, Scope 3, or Needs Review.
- It returns a decision: Approved, Needs review, or Not approved.
- The result is stored in SQLite as audit history.

## SQLite Database

The database is created automatically here:

```text
data/breathe-esg.sqlite
```

## Production Run

```bash
npm run build
npm start
```

PowerShell-safe version:

```bash
npm.cmd run build
npm.cmd start
```

Then open:

```text
http://127.0.0.1:5173
```
