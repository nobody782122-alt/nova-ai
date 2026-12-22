# NOVA AI — Gemini chat website

A mobile-first AI chat starter with chat history, dark/light mode, streamed Gemini answers, voice dictation, image upload, and new conversations.

## Requirements
- A Google Gemini API key from https://aistudio.google.com/app/apikey
- Node.js 20+ (Node.js 22 recommended)
- A hosting service that can run a Node.js server for a public website

## Run locally
1. Install Node.js on a computer, or use a browser IDE that supports Node.js projects.
2. Open this project folder in the IDE.
3. In the terminal, run: `npm install`
4. Set your API key as an environment variable named `GEMINI_API_KEY`.
   - macOS/Linux: `export GEMINI_API_KEY="YOUR_KEY"`
   - Windows PowerShell: `$env:GEMINI_API_KEY="YOUR_KEY"`
5. Run: `npm start`
6. Open `http://localhost:3000`.

## Build from an Android phone
1. Open https://replit.com/ in Chrome and sign in.
2. Create a new Node.js project.
3. Upload the files from this ZIP, keeping the same structure:
   - `server.js`
   - `package.json`
   - `public/index.html`
   - `public/style.css`
   - `public/app.js`
4. In Replit's Secrets / Environment Variables, add:
   - Key: `GEMINI_API_KEY`
   - Value: your Gemini API key
5. Run the project. Replit installs dependencies from `package.json`; if it does not, run `npm install` in its Shell.
6. Open the preview in a new browser tab and test a text prompt, image, and voice dictation.
7. Use the host's deployment/publish flow to make it public. Keep the API key in Secrets, never in a frontend file.

## Get your Gemini API key
1. Visit https://aistudio.google.com/app/apikey
2. Create an API key and copy it.
3. Add it only to the server environment as `GEMINI_API_KEY`.

## Notes
- Chat history is stored in the current browser's local storage. It is not synced between devices and can be cleared by clearing site data.
- For privacy and storage reasons, image files are sent for the current request but not saved into chat history after a page reload.
- Voice dictation depends on browser support and microphone permission. It may work best in Chrome over HTTPS.
- The server has a simple per-IP request limit. Before sharing publicly, add authentication, stronger rate limiting, usage monitoring, and appropriate privacy disclosures.
- Gemini API usage may be subject to quotas, billing, and model availability. Check Google AI Studio for current terms and limits.
