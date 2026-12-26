-- 013_super_admin_app_metadata.sql — move the super-admin flag to app_metadata.
--
-- SECURITY FIX. The site-wide super-admin flag was read from
-- auth.users.raw_user_meta_data (supabase user_metadata). Any signed-in user
-- can write their own user_metadata from the browser:
--     supabase.auth.updateUser({ data: { is_admin: true } })
-- which made them a super-admin (every group's admin, /admin, create_group).
--
-- raw_app_meta_data (app_metadata) is writable only with the service role /
-- dashboard / SQL, so the flag now lives there. This migration:
--   1. Copies existing flags user_metadata → app_metadata, then strips the stale
--      user_metadata key so there is a single source of truth.
--   2. Redefines is_super_admin and is_group_admin to read app_metadata only.
--      (Prompt policies from 001 were already replaced in 010 by
--      is_group_admin-based policies, so no policies need touching.)
--
-- The JSONB comparison (-> 'is_admin' = 'true') replaces the old ::boolean cast,
-- which threw on non-boolean values (e.g. a user setting is_admin: "x").
--
-- AFTER APPLYING: review who got copied — anyone who exploited the hole before
-- this ran will have been carried over:
--   SELECT id, email FROM auth.users WHERE raw_app_meta_data -> 'is_admin' = 'true'::jsonb;
-- Revoke with:
--   UPDATE auth.users SET raw_app_meta_data = raw_app_meta_data - 'is_admin' WHERE email = '...';
--
-- Grant super-admin going forward with:
--   UPDATE auth.users
--   SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"is_admin": true}'::jsonb
--   WHERE lower(email) = lower('someone@example.com');

BEGIN;

-- ── 1. Migrate existing flags ──
UPDATE auth.users
SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"is_admin": true}'::jsonb
WHERE raw_user_meta_data -> 'is_admin' = 'true'::jsonb;

UPDATE auth.users
SET raw_user_meta_data = raw_user_meta_data - 'is_admin'
WHERE raw_user_meta_data ? 'is_admin';

-- ── 2. Predicates read app_metadata only ──
CREATE OR REPLACE FUNCTION is_super_admin(u UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = u
      AND au.raw_app_meta_data -> 'is_admin' = 'true'::jsonb
  );
$$;

-- Group admin of g, OR a site-wide super-admin (delegates to is_super_admin so
-- the flag location is defined in exactly one place).
CREATE OR REPLACE FUNCTION is_group_admin(g UUID, u UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM group_members gm
    WHERE gm.group_id = g AND gm.user_id = u AND gm.role = 'admin'
  ) OR is_super_admin(u);
$$;

COMMIT;
