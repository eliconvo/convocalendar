# ConvoCalendar · Supabase preview

A shared calendar with email sign-in. Google Calendar is an optional file source. The app does not request Google OAuth access or write to Google Calendar.

**Development branch.** Use a disposable project and synthetic records until the permission checks below pass. Keep production on main. Existing Firebase data and accounts do not migrate automatically.

## Set up a preview

1. Create a separate Supabase project. Run [001_households.sql](supabase/migrations/001_households.sql) and then [002_household_access.sql](supabase/migrations/002_household_access.sql) once in its SQL editor. This creates household tables, access policies, invitation functions and a private media bucket.
2. Enable email and password authentication, require email confirmation and configure mail delivery. Add the exact preview origin and http://localhost:3000 to the allowed redirects. Set a strong minimum password policy in Auth.
3. Copy .env.example to .env.local. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from the project. Never place a secret or service role key in a browser build.
4. With Node 22.12+ run `npm install`, `npm run lint`, `npm test`, `npm run build` and `npm run dev`. For Vercel use the same two variables scoped to the preview branch, the Vite preset and dist output.
5. Create an account and choose **Create my household**. Add profiles in Settings. Generate a one-use invitation there and send it privately. A second account must enter the code before creating a household. Codes expire after 24 hours. Each account belongs to one household.

## Bring in Google Calendar events

Export from Google Calendar on desktop. Choose **Import / export** in ConvoCalendar, select the ICS or ZIP file, choose dates, then preview. Check times, select entries and assign a category and participant before importing. All household members can read and edit all calendar events, including their descriptions and locations. Assignment and category do not restrict access.

The preview expands recurring events within the selected range using the importing device's local time. Use the same time zone across devices. Files are capped at 5 MB, with 8 MB of calendar data in ZIPs and 2,000 occurrences per import. Repeated source IDs are skipped. Changes in Google do not update existing entries. Undo removes the latest household batch including subsequent edits. ICS export includes calendar events only.

## Verify before real use

- Test sign-up, recovery, sign-out and reloading on two devices. The app refreshes on focus, after writes and approximately every minute while visible.
- Use two households. Verify direct API reads and writes across households fail, including private media. Reuse an invitation and confirm rejection. The embedded PostgreSQL tests simulate Auth and Storage and do not replace live access checks.
- Only owners can access bills and medical records. Clinical details use the existing browser vault. Save its passphrase separately. Titles, dates and providers are visible to the database operator. This is not end-to-end encryption of the household.
- Profiles are labels. Invited accounts can edit shared records. Member removal currently requires an administrator to delete the corresponding non-owner membership in Supabase. Previously issued media links can last up to ten minutes.
- Check recurring exceptions, all-day spans, time zones, duplicate detection, undo and export with sample files.
- Before any cutover, plan and test database and media backups, restore, account mapping, migration and rollback. Do not delete the Firebase project.

Advanced roles, MFA controls, offline mode, push notifications and automatic migration are outside this preview.
