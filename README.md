[README.md](https://github.com/user-attachments/files/36353800/README.md)
# Arcade — Supabase + GitHub Pages

A static HTML/CSS/JavaScript game library. It reads game rows from your existing Supabase `Games` table and creates a separate URL for each game.

## 1. Configure Supabase

1. Open your Supabase project.
2. Go to **Project Settings → API** (or **Data API / API Keys**, depending on the dashboard version).
3. Copy the **Project URL**.
4. Copy the **public anon/publishable key**. Do not use a `service_role`, secret, or privileged key.
5. Open `config.js` and replace the two placeholder values:

```js
window.SUPABASE_CONFIG = {
  url: "https://YOUR-PROJECT-ID.supabase.co",
  anonKey: "YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY",
  table: "Games"
};
```

The public key is expected to be visible in a browser. Security comes from Supabase Row Level Security (RLS), not from hiding this key.

## 2. Enable public read access safely

The site needs permission to read game rows. In Supabase SQL Editor, inspect your table and then run an appropriate SELECT policy.

If your table is in the `public` schema and named exactly `Games`, this is the usual policy:

```sql
alter table public."Games" enable row level security;

create policy "Public can read games"
on public."Games"
for select
to anon
using (true);
```

If you already have a policy with that name, don't create it a second time. Review existing policies first. This policy allows visitors to read all rows in the game catalogue. It does **not** allow visitors to insert, update, or delete rows.

Do not enable public INSERT/UPDATE/DELETE policies unless you intentionally want anonymous visitors to change your catalogue. Manage games from the Supabase dashboard instead.

## 3. Add game data

The code detects these column names:
- `id`
- `Name of Game`
- `Genre`
- `Game Code JSON`

Your screenshot shows those headings. The app reads the JSON column as either raw HTML text or a JSON object.

Recommended JSON value for a game with HTML:

```json
{
  "html": "<!doctype html><html><body><h1>My game</h1><script>document.body.style.color='white';</script></body></html>"
}
```

Or for a game hosted elsewhere:

```json
{
  "url": "https://example.com/my-game/"
}
```

Supported HTML property names include `html`, `htmlCode`, `gameHtml`, `content`, and HTML stored in `code`. Supported URL property names include `url`, `src`, `gameUrl`, and `iframeUrl`.

If your `Game Code JSON` column stores a different object shape, adjust the extraction section in `game.js` to match it.

## 4. Test locally

You can open `index.html` directly for a quick check, but some browsers restrict scripts when opened as a local file. For a more reliable test, use VS Code's Live Server extension or any simple local static web server.

## 5. Publish on GitHub Pages

1. Put `index.html`, `game.html`, `styles.css`, `config.js`, `app.js`, and `game.js` in the root of your GitHub repository.
2. Commit and push the files.
3. In GitHub, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select your branch (usually `main`) and folder `/ (root)`, then Save.
6. Wait for GitHub Pages to publish. Open the Pages URL.

When you add a game row in Supabase, refresh the site and it will appear. The game detail URL will look like:

`https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/game.html?id=123`

## Important limits and security

- GitHub Pages serves static files. It cannot keep HTML/JavaScript that runs in a visitor's browser secret. If the browser plays the game, users can inspect the delivered game code or network requests.
- This project isolates embedded game content in a sandboxed iframe. Some games may need additional iframe permissions or may not work if they depend on same-origin storage, popups, or special browser APIs.
- Do not put your Supabase `service_role` key, database password, or other secrets in any file committed to GitHub.
- Public game catalogue read access means visitors can read the rows exposed by the SELECT policy. Store only information you intend to make public.
- If you need to keep the original game source private, host game execution on a server you control or use a backend/service that does not send the source to visitors. GitHub Pages alone cannot do that.

## Troubleshooting

- **No games appear:** check the project URL, public key, exact table name/case, schema, and SELECT policy.
- **Game page says no playable HTML or URL:** check that the JSON value contains an `html` property or a supported URL property.
- **Game appears but won't run:** the game may rely on APIs blocked by the iframe sandbox. Review the game's requirements before changing sandbox permissions.
- **Column not found:** this app selects all columns, then checks common column names. If your actual column names differ, add them to the candidate lists in `app.js` and `game.js`.
