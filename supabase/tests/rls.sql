-- Each check raises an error (and fails the run) if the rules behave wrongly
CREATE FUNCTION public.sign_in(uid INT, email TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object(
    'sub', '00000000-0000-0000-0000-00000000000' || uid, 'email', email, 'role', 'authenticated')::text, false) $$;
CREATE FUNCTION public.expect_rows(stmt TEXT, expected INT, label TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE n INT;
BEGIN
  BEGIN
    EXECUTE stmt; GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN n := 0;
  END;
  IF n <> expected THEN RAISE EXCEPTION 'FAIL %: % rows, expected %', label, n, expected; END IF;
  RAISE NOTICE 'ok  %', label;
END $$;
INSERT INTO auth.users SELECT ('00000000-0000-0000-0000-00000000000' || i)::uuid FROM generate_series(1, 4) i;

SET ROLE authenticated;
SELECT sign_in(1, 'boss@x.org');
SELECT expect_rows($$INSERT INTO app_users (auth_id, email, role) VALUES (auth.uid(), 'boss@x.org', 'admin') RETURNING *$$, 1, 'first admin can add themselves');
SELECT expect_rows($$INSERT INTO app_users (email, role) VALUES ('Op@x.org', 'operator')$$, 1, 'admin adds an operator');
SELECT expect_rows($$INSERT INTO app_users (email, role, is_active) VALUES ('gone@x.org', 'operator', false)$$, 1, 'admin adds a deactivated user');
SELECT expect_rows($$UPDATE app_settings SET value = 'New name' WHERE key = 'church_name'$$, 1, 'admin changes settings');
SELECT expect_rows($$INSERT INTO offerings (general) VALUES (1)$$, 1, 'admin adds an offering');

SELECT sign_in(2, 'op@x.org');
SELECT expect_rows($$UPDATE app_users SET auth_id = auth.uid(), last_login = now(), name = 'Op', invite_status = 'accepted' WHERE lower(email) = 'op@x.org'$$, 1, 'operator records first sign-in');
SELECT expect_rows($$SELECT * FROM app_settings WHERE key = 'church_name'$$, 1, 'operator reads settings');
SELECT expect_rows($$INSERT INTO offerings (general) VALUES (2)$$, 1, 'operator adds an offering');
SELECT expect_rows($$UPDATE offerings SET cash = 5$$, 2, 'operator edits offerings');
SELECT expect_rows($$INSERT INTO report_annotations (key, note) VALUES ('sunday:2026-01-04', 'snow')$$, 1, 'operator saves a report note');
SELECT expect_rows($$INSERT INTO activity_log (action) VALUES ('x')$$, 1, 'operator logs activity');
SELECT expect_rows($$UPDATE app_users SET role = 'admin' WHERE lower(email) = 'op@x.org'$$, 0, 'operator cannot make themselves admin');
SELECT expect_rows($$UPDATE app_users SET role = 'operator' WHERE email = 'boss@x.org'$$, 0, 'operator cannot demote the admin');
SELECT expect_rows($$INSERT INTO app_users (email, role) VALUES ('friend@x.org', 'admin')$$, 0, 'operator cannot add users');
SELECT expect_rows($$DELETE FROM app_users WHERE email = 'boss@x.org'$$, 0, 'operator cannot delete users');
SELECT expect_rows($$UPDATE app_settings SET value = 'x' WHERE key = 'smtp_user'$$, 0, 'operator cannot change settings');
SELECT expect_rows($$DELETE FROM activity_log$$, 0, 'operator cannot purge activity');

SELECT sign_in(3, 'stranger@x.org');
SELECT expect_rows($$SELECT * FROM offerings$$, 0, 'stranger sees no offerings');
SELECT expect_rows($$SELECT * FROM app_settings$$, 0, 'stranger sees no settings');
SELECT expect_rows($$SELECT * FROM app_users$$, 0, 'stranger sees no users');
SELECT expect_rows($$INSERT INTO offerings (general) VALUES (9)$$, 0, 'stranger cannot add offerings');
SELECT expect_rows($$INSERT INTO app_users (email, role) VALUES ('stranger@x.org', 'admin')$$, 0, 'stranger cannot become a second first admin');
SELECT expect_rows($$INSERT INTO storage.objects (bucket_id) VALUES ('offering-images')$$, 0, 'stranger cannot upload');

SELECT sign_in(4, 'gone@x.org');
SELECT expect_rows($$SELECT * FROM app_users$$, 1, 'deactivated user sees only their own row');
SELECT expect_rows($$SELECT * FROM offerings$$, 0, 'deactivated user sees no offerings');
SELECT expect_rows($$UPDATE app_users SET is_active = true WHERE email = 'gone@x.org'$$, 0, 'deactivated user cannot reactivate');

SELECT sign_in(1, 'boss@x.org');
SELECT expect_rows($$UPDATE app_users SET role = 'admin' WHERE lower(email) = 'op@x.org'$$, 1, 'admin promotes an operator');
SELECT expect_rows($$DELETE FROM activity_log$$, 1, 'admin purges activity');
SELECT expect_rows($$SELECT get_db_stats()$$, 1, 'database stats still work');
