-- prompt_schedule_test.sql — pgTAP suite for editing a prompt's schedule.
-- Run with:  supabase test db

BEGIN;
SELECT plan(6);

-- groups: A ...00a, B ...00b.  users: memberA ...a1, adminA ...a2, adminB ...b1
-- prompt (group A, voting phase, one vote): ...a03

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
  TO anon, authenticated;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'memberA@test.dev'),
  ('00000000-0000-0000-0000-0000000000a2', 'adminA@test.dev'),
  ('00000000-0000-0000-0000-0000000000b1', 'adminB@test.dev');

INSERT INTO groups (id, name, slug, listed) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'Group A', 'group-a', true),
  ('00000000-0000-0000-0000-00000000000b', 'Group B', 'group-b', true);

INSERT INTO group_members (group_id, user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'member'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'admin');

INSERT INTO prompts (id, group_id, title, description, submission_start, submission_end, voting_end) VALUES
  ('00000000-0000-0000-0000-000000000a03', '00000000-0000-0000-0000-00000000000a',
   'voting', 'd', now() - interval '3h', now() - interval '1h', now() + interval '1h');

INSERT INTO submissions (id, prompt_id, user_id, content, word_count) VALUES
  ('00000000-0000-0000-0000-000000000053', '00000000-0000-0000-0000-000000000a03',
   '00000000-0000-0000-0000-0000000000a2', 'story', 1);

INSERT INTO votes (prompt_id, submission_id, user_id) VALUES
  ('00000000-0000-0000-0000-000000000a03', '00000000-0000-0000-0000-000000000053',
   '00000000-0000-0000-0000-0000000000a1');

-- A blocked UPDATE matches no rows rather than raising.
PREPARE reopen AS
  UPDATE prompts SET submission_end = now() + interval '1h', voting_end = now() + interval '3h'
  WHERE id = '00000000-0000-0000-0000-000000000a03' RETURNING 1;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '', true);
SELECT is_empty('reopen', 'anon cannot edit a schedule');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1"}', true);
SELECT is_empty('reopen', 'plain member cannot edit a schedule');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1"}', true);
SELECT is_empty('reopen', 'admin of another group cannot edit a schedule');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2"}', true);
SELECT isnt_empty('reopen', 'group admin can reopen writing');

RESET ROLE;
SELECT is((SELECT submission_end FROM prompts WHERE id = '00000000-0000-0000-0000-000000000a03'),
  now() + interval '1h', 'reopened prompt has the new writing end');
SELECT is((SELECT count(*) FROM votes WHERE prompt_id = '00000000-0000-0000-0000-000000000a03'),
  1::bigint, 'votes are kept when writing reopens');

SELECT * FROM finish();
ROLLBACK;
