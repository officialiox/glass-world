# Glass World · Supabase setup

## 1. Choose the project

Open the [Supabase dashboard](https://supabase.com/dashboard) and select your existing project or create a dedicated project. Confirm that the project URL and publishable key belong to the same project. Keep the public schema exposed through the Data API.

## 2. Install the database

In **SQL Editor → New query**, paste all of `supabase/schema.sql` and run it as the project owner. It creates six tables, RLS policies, the transactional editor function, the public `gallery-images` bucket and the public content Realtime subscriptions if the publication exists. Review existing policies first if reusing tables or a bucket. The script replaces only Glass World's named policies.

The optional seed block at the end loads the bundled defaults when site content is empty. Leave the final `commit;` in place. The migration does not import old Phase 3 browser data. Preserve any records you need before retiring the demo. Replace example contact information in `data.js` and review all seeded copy before going public.

## 3. Authorize the studio account

In **Authentication → Users → Add user**, create a confirmed email/password user and copy its user UID. In SQL Editor replace the placeholder below with that exact UUID and run the query.

```sql
insert into public.admin_users (user_id)
values ('PASTE-THE-AUTH-USER-UUID-HERE'::uuid)
on conflict do nothing;
```

Only authorized accounts belong in this table. Disable public sign-ups if no other accounts are needed. A signed-in user without a matching row cannot access the studio inbox or edit content.

## 4. Configure the server

Use Node.js 22.13 or newer. From a fresh ZIP copy `.env.example` to `.env` beside `server.js`. Keep an existing configured file. Put the project URL in `SUPABASE_URL` and the publishable key in `SUPABASE_ANON_KEY`. The latter also accepts a legacy anon JWT. Do not include Markdown links, secret keys, service-role keys or passwords.

For Gemini, run `npm run setup:ai` in a local terminal. Paste a Google AI Studio key at the hidden prompt and press Enter. Restart the Node server and refresh the website. For a hosted server, set `GEMINI_API_KEY` in its secret settings. Never put it in client-side configuration. The built-in route sends the question and catalog context to Google. If Gemini fails, a labeled catalog reply is shown. Keep both AI settings empty for catalog-only replies. `AI_API_ENDPOINT` is for an alternative same-origin proxy when the Gemini key is absent.

## 5. Start and verify

1. Run `npm start` in the project directory and open [the site](http://127.0.0.1:4173). Restart the server after changing environment values. The pinned SDK loads from jsDelivr.
2. In a private browser window, submit an assistant lead and a Contact inquiry with test data. Confirm the assistant unlocks only after a successful submission.
3. Open [Admin](http://127.0.0.1:4173/admin) in a separate normal window. Sign in with the authorized account. Search, export and delete the two test records. Inbox updates occur on focus, on same-browser changes or within about 20 seconds while visible.
4. Edit a gallery item, an offer, About and Privacy. Check the public window and reload. Hidden offers must stay hidden. Verify the 3D controls and an image-only project. Upload a JPEG, PNG or WebP up to 1 MB, then replace or delete it and verify cleanup in Storage. Gallery files are public.
5. Sign out and check the gate. Verify an unlisted account cannot enter. Check anonymous read restrictions for leads, inquiries and the admin list using the dashboard policy tools. Review provider logs if permissions fail. Never resolve failures by disabling RLS.

If configuration or the connection fails, the site labels fallback content and does not acknowledge failed submissions. A network interruption between an image upload and database save can leave an unused file. Check references before removing any such file.

[Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
