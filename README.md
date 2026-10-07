# MLMGlobe

Create a minimal MLM Globe project whose only purpose is to validate production server rendering.

 

Use TanStack Start with server-side rendering. Do not create this project on the legacy React and

Vite stack. If the current project does not use TanStack Start, stop and report the required

upgrade before implementing anything.

 

Connect the project to Supabase. Never expose a Supabase secret key, legacy service-role key or

privileged credential in browser code, public environment variables, client bundles, logs or

responses.

 

Create one documented SQL migration that:

1. Creates public.render_test with id uuid primary key default gen_random_uuid(), slug text unique

   not null, title text not null and body text not null.

2. Enables row level security.

3. Grants anonymous and authenticated SELECT only for the row whose slug is 'ssr-check'.

4. Grants no INSERT, UPDATE or DELETE to anonymous or ordinary authenticated users.

5. Inserts exactly one row with slug 'ssr-check', title 'SSR Check' and body

   'This paragraph must appear in the raw HTML source.'

 

Create only /en/render-test/$slug. Read the row by slug and render the title as the only h1 and the

body as a p element. Add a unique document title, a meta description from the record and robots

content 'noindex, nofollow'.

 

The record content and metadata must be present in the initial HTML returned to a normal human

request. They must not depend on client-side JavaScript, crawler-only pre-rendering or hydration.

 

Do not add styling, navigation, authentication screens or any other route.

 

After implementation report the framework, rendering mode, files, migration, production URL,

raw-response verification and any limitation affecting dynamic Supabase-backed routes. Do not

remove the test until I confirm it passed.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://mlmglobe.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/a2e40999-ca6a-43a3-b7e8-6f82df5bd230).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
