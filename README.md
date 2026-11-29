# bulsepetle

React + TypeScript application powered by Vite.

## Local development

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and add your Supabase project URL and anon key.
3. Start the development server with `npm run dev`.

The `.env` file is ignored by Git. Configure the same environment variables in your deployment platform.

## Supabase

The SQL schema and row-level security policies are in `supabase/schema.sql`. After changing these policies, run the file in the Supabase SQL Editor to apply them to the database. The public client can submit applications and create catalog records, but cannot read applications or access conversations and notifications.
