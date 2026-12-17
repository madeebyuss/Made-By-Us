Run from the project root
Open PowerShell/VS Code terminal and run:
cd "C:\Users\hp\Desktop\Made-By-Us"
npm install
If dependencies are already installed, npm install can be skipped.

Public website
In Terminal 1:
npm run dev:website
Open: http://localhost:5174

Admin panel
In Terminal 2:
npm run dev:admin
Open: http://localhost:5173

Windows desktop app
Start the admin website in one terminal:
npm run dev:admin

Then, in another terminal:

cd "C:\Users\hp\Desktop\Made-By-Us"
npm run desktop:dev
This launches Electron and uses the admin server at http://localhost:5173.

What these websites are
Public website — http://localhost:5174
The public-facing Made By Us website served from apps/website.

Admin panel — http://localhost:5173
The management application served from apps/admin.

legacy.js is legacy/admin application code used by the admin app; it is not a separate website or another URL.

Useful builds/tests

npm test
npm run build:admin
npm run website:build