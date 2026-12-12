import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Client avec la clé secrète : contourne les règles d'accès. Uniquement côté serveur. */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
