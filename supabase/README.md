# Supabase Status

The `supabase/` folder contains legacy and prototype infrastructure from an earlier project direction. It is **not part of the current active application runtime**.

The current application:

- stores wardrobe metadata in `localStorage`;
- stores wardrobe images in IndexedDB;
- uses a local Python backend for ML inference; and
- does not import `@supabase/supabase-js` from current frontend code.

The migrations and edge functions in this folder are retained only as historical material and possible future reference.

> **Warning:** Do not build new work on this folder unless the team explicitly decides to reactivate Supabase.
