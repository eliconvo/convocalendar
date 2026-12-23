# ConvoCalendar

ConvoCalendar gives a household one place to plan events, track bills and medical appointments, and share messages and scrapbook entries.

## Start a family workspace

Use **Load Sample Family** to explore the calendar with example data. For a shared workspace, sign in with Google and create a family or join one with an invite code. Check for **Cloud Sync Active** before relying on updates across devices.

## Run locally

Install Node.js and npm, then clone the repository.

```sh
git clone https://github.com/eliconvo/convocalendar.git
cd convocalendar
npm install
npm run dev
```

Open http://localhost:3000. The React app uses Vite and TypeScript. Google sign-in and shared family data depend on Firebase.

## Configure a separate Firebase project

1. Register a web app in Firebase, enable Google sign-in in Authentication and create a Cloud Firestore database.
2. Update `firebase-applet-config.json` with the web app configuration and the correct database ID. See `src/services/firebaseClient.ts` for how the app loads it.
3. Review and publish `firestore.rules` to the intended database. Test access with sample data before adding personal records.
4. Add your local and deployed hostnames to the authorized domains in Firebase Authentication.

## Build and deploy

Run `npm run lint` to check TypeScript, then `npm run build` and `npm run preview` to inspect the production build.

For Vercel, select **Vite**, use the repository root, build with `npm run build` and publish `dist`. After deployment, sign in on the deployed domain and verify that a test event appears for another member of the same family.

If Google sign-in fails, check the authorized domain and sign-in provider. If sign-in works but shared events are missing, check the family membership, Firestore database ID and deployed rules.
