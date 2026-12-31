-- Restrict data to active app users, and user/settings changes to admins.
-- Before this, any signed-in Google account could read and change everything.
-- The service role (Python backend) bypasses these rules.

CREATE OR REPLACE FUNCTION public.current_email() RETURNS TEXT
LANGUAGE sql STABLE SET search_path = '' AS
$$ SELECT lower(auth.jwt() ->> 'email') $$;

-- SECURITY DEFINER so policies on app_users can consult app_users without recursing
CREATE OR REPLACE FUNCTION public.is_app_user() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM public.app_users u
     WHERE u.is_active AND (u.auth_id = auth.uid() OR lower(u.email) = public.current_email())) $$;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM public.app_users u
     WHERE u.is_active AND u.role = 'admin'
       AND (u.auth_id = auth.uid() OR lower(u.email) = public.current_email())) $$;

CREATE OR REPLACE FUNCTION public.has_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM public.app_users WHERE role = 'admin') $$;

-- Offerings, checks, report text: active users
DROP POLICY IF EXISTS "Authenticated users can read offerings" ON offerings;
DROP POLICY IF EXISTS "Authenticated users can insert offerings" ON offerings;
DROP POLICY IF EXISTS "Authenticated users can update offerings" ON offerings;
DROP POLICY IF EXISTS "Authenticated users can delete offerings" ON offerings;
CREATE POLICY "App users manage offerings" ON offerings
  FOR ALL TO authenticated USING (public.is_app_user()) WITH CHECK (public.is_app_user());

DROP POLICY IF EXISTS "Authenticated users can read checks" ON offering_checks;
DROP POLICY IF EXISTS "Authenticated users can insert checks" ON offering_checks;
DROP POLICY IF EXISTS "Authenticated users can update checks" ON offering_checks;
DROP POLICY IF EXISTS "Authenticated users can delete checks" ON offering_checks;
CREATE POLICY "App users manage checks" ON offering_checks
  FOR ALL TO authenticated USING (public.is_app_user()) WITH CHECK (public.is_app_user());

DROP POLICY IF EXISTS "Authenticated users can manage report annotations" ON report_annotations;
CREATE POLICY "App users manage report annotations" ON report_annotations
  FOR ALL TO authenticated USING (public.is_app_user()) WITH CHECK (public.is_app_user());

-- Settings: users read, admins change
DROP POLICY IF EXISTS "Authenticated users can read settings" ON app_settings;
DROP POLICY IF EXISTS "Authenticated users can modify settings" ON app_settings;
CREATE POLICY "App users read settings" ON app_settings
  FOR SELECT TO authenticated USING (public.is_app_user());
CREATE POLICY "Admins change settings" ON app_settings
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Users: admins manage; others may update their own sign-in details
DROP POLICY IF EXISTS "Authenticated users can read app_users" ON app_users;
DROP POLICY IF EXISTS "Authenticated users can insert app_users" ON app_users;
DROP POLICY IF EXISTS "Authenticated users can update app_users" ON app_users;
DROP POLICY IF EXISTS "Authenticated users can delete app_users" ON app_users;
CREATE POLICY "Read own row, or all as an app user" ON app_users
  FOR SELECT TO authenticated USING (lower(email) = public.current_email() OR public.is_app_user());
CREATE POLICY "Admins add users; first admin adds themselves" ON app_users
  FOR INSERT TO authenticated WITH CHECK (
    public.is_admin()
    OR (NOT public.has_admin() AND lower(email) = public.current_email() AND role = 'admin'));
CREATE POLICY "Admins or the user update" ON app_users
  FOR UPDATE TO authenticated
  USING (public.is_admin() OR lower(email) = public.current_email())
  WITH CHECK (public.is_admin() OR lower(email) = public.current_email());
CREATE POLICY "Admins delete users" ON app_users
  FOR DELETE TO authenticated USING (public.is_admin());

-- Row rules cannot compare old and new values, so protected columns use a trigger
CREATE OR REPLACE FUNCTION public.guard_app_user_update() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF auth.role() = 'authenticated' AND NOT public.is_admin() AND (
       NEW.role IS DISTINCT FROM OLD.role
    OR NEW.is_active IS DISTINCT FROM OLD.is_active
    OR NEW.email IS DISTINCT FROM OLD.email
    OR (NEW.auth_id IS DISTINCT FROM OLD.auth_id
        AND (OLD.auth_id IS NOT NULL OR NEW.auth_id IS DISTINCT FROM auth.uid()))
  ) THEN
    RAISE EXCEPTION 'Only an admin can change role, status, email or sign-in link';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_app_user_update ON app_users;
CREATE TRIGGER guard_app_user_update BEFORE UPDATE ON app_users
  FOR EACH ROW EXECUTE FUNCTION public.guard_app_user_update();

-- Activity log: users read and add, admins purge
DROP POLICY IF EXISTS "Authenticated users can read activity" ON activity_log;
DROP POLICY IF EXISTS "Authenticated users can log activity" ON activity_log;
DROP POLICY IF EXISTS "Authenticated users can delete activity" ON activity_log;
CREATE POLICY "App users read activity" ON activity_log
  FOR SELECT TO authenticated USING (public.is_app_user());
CREATE POLICY "App users log activity" ON activity_log
  FOR INSERT TO authenticated WITH CHECK (public.is_app_user());
CREATE POLICY "Admins purge activity" ON activity_log
  FOR DELETE TO authenticated USING (public.is_admin());

-- Storage
DROP POLICY IF EXISTS "Authenticated users can upload images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can read images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can delete images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload reports" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can read reports" ON storage.objects;
CREATE POLICY "App users manage offering images" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'offering-images' AND public.is_app_user())
  WITH CHECK (bucket_id = 'offering-images' AND public.is_app_user());
CREATE POLICY "App users manage reports" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'reports' AND public.is_app_user())
  WITH CHECK (bucket_id = 'reports' AND public.is_app_user());
