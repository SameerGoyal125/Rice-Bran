# Rice Bran Ledger

Next.js (static export) + a Cloudflare Worker (`worker.js`) for login and the API + a D1 database.

## Run on this computer

    npm install
    cp .dev.vars.example .dev.vars    # local username and password
    npm run db:local
    npm run dev                       # http://localhost:8787

## Put it on Cloudflare

    npx wrangler login
    npx wrangler d1 create rice-bran          # paste the database_id into wrangler.toml
    npm run db:remote
    npx wrangler secret put APP_USER
    npx wrangler secret put APP_PASSWORD      # use a long one
    npx wrangler secret put SESSION_SECRET    # any long random text
    npm run deploy

Press `?` in the app to see every keyboard shortcut.

To change the password, run `npx wrangler secret put APP_PASSWORD` again; every device is signed out.

Backup: `npx wrangler d1 export rice-bran --remote --output backup.sql`

Formulas are in `lib/calc.js`. Check them with `npm test`.
