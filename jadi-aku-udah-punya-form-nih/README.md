# Commission Form

Static commission submission app with a Google Apps Script backend for:

- drafting Gmail messages with the filled commission PDF attached
- logging raw commission data into Google Sheets
- syncing approval status from incoming Gmail replies that contain `approve`
- loading agent master data so bank and account details can auto-fill

## Project structure

- `index.html` - main app UI
- `styles.css` - app styling
- `app.js` - frontend logic, PDF generation, and Apps Script submission
- `config.js` - frontend configuration
- `backend/Code.gs` - Google Apps Script server logic
- `backend/appsscript.json` - Apps Script manifest

## Frontend setup

1. Edit [config.js](/C:/Users/glady/Documents/Codex/2026-04-27/jadi-aku-udah-punya-form-nih/config.js) and set `apiBaseUrl` to your deployed Apps Script web app URL.
2. Update `pdfFieldMap` so it matches the field names inside your actual PDF form template.
3. Put your PDF form template somewhere you can upload it from the browser when filling the form.
4. Optional fallback: prepare a CSV or JSON master data file for agents.

Example CSV:

```csv
agentName,bankName,accountName,accountNumber,commissionRate
Maulana Munazir,BSI,Maulana Munazir,9022811790,250000
```

## Google setup

1. Use this Google Sheet for the commission log and agent master:
   `1QP4fXB4L0IvkGgB0_Ef-J5HL9aR9-wU7o8xVlnoIjdg`
2. Open [backend/Code.gs](/C:/Users/glady/Documents/Codex/2026-04-27/jadi-aku-udah-punya-form-nih/backend/Code.gs) in a new Apps Script project.
3. `SETTINGS.SPREADSHEET_ID` is already filled. Update `SETTINGS.SHEET_NAME` only if you want a different log tab name.
4. Deploy the Apps Script project as a web app:
   - Execute as: `Me`
   - Who has access: `Anyone`
5. Copy the deployed web app URL into `config.js`.
6. In Apps Script, create a time-based trigger for `syncApprovedCommissions` every 5 or 10 minutes.
7. Create or confirm an `Agent Master` tab with columns:
   `Agent Name, Bank Name, Account Name, Account Number, Commission Rate, Commission Type, Brand, Notes, Active`

## Deployment

This frontend is plain static HTML/CSS/JS, so you can deploy it with:

- GitHub Pages
- Netlify
- Vercel static hosting

## Approval sync flow

When the app creates a Gmail draft, it includes a `Submission ID` in the email subject and body. The approval sync script scans Gmail for messages with:

- `commission` in the subject
- `approve` in the body

If it finds a `Submission ID`, it marks the matching sheet row as `approved`.

## What is needed for live Gmail and Sheets

- A Google account that will own the Apps Script deployment
- A Gmail mailbox under that Google account, because draft creation and inbox approval scan run there
- One Google Sheet for the commission log
- Approval replies that keep the `Submission ID` in the thread, so the script can match the correct row
- Optional fallback: one agent master CSV/JSON file with bank details and default rates

## Agent master flow

Primary source:

- the app calls Apps Script with `action=getAgentMaster`
- Apps Script reads the `Agent Master` tab from the spreadsheet
- selecting an agent name auto-fills `Bank Name`, `Account Name`, and `Account Number`
- if the master row has `commissionRate`, `commissionType`, or `brand`, the form can auto-fill those too

Fallback source:

- the app reads the list locally in the browser
- selecting an agent name auto-fills `Bank Name`, `Account Name`, and `Account Number`
- if `commissionRate` exists in the master file, the form also fills that field automatically

## Notes

- The frontend can generate a filled PDF only if your template contains AcroForm fields.
- If the template field names differ from the defaults, update `pdfFieldMap`.
- Gmail draft creation and inbox scanning happen on Apps Script, not in the browser.
- The current app supports Google Sheets `Agent Master` as the main source and CSV/JSON upload as fallback.
