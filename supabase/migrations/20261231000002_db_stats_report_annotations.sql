-- Include report_annotations in the Settings > Database usage figures.
CREATE OR REPLACE FUNCTION public.get_db_stats()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  table_stats JSON;
BEGIN
  SELECT json_agg(json_build_object('name', t.name, 'rows', t.rows, 'size_bytes', pg_total_relation_size(('public.' || t.name)::regclass)))
  INTO table_stats
  FROM (
    SELECT 'offerings' AS name, COUNT(*) AS rows FROM public.offerings
    UNION ALL SELECT 'offering_checks', COUNT(*) FROM public.offering_checks
    UNION ALL SELECT 'report_annotations', COUNT(*) FROM public.report_annotations
    UNION ALL SELECT 'activity_log', COUNT(*) FROM public.activity_log
    UNION ALL SELECT 'app_users', COUNT(*) FROM public.app_users
    UNION ALL SELECT 'app_settings', COUNT(*) FROM public.app_settings
  ) t;

  RETURN json_build_object(
    'db_size_bytes', pg_database_size(current_database()),
    'tables', table_stats,
    'storage_size_bytes', COALESCE((
      SELECT SUM(COALESCE((metadata->>'size')::bigint, 0)) FROM storage.objects
      WHERE bucket_id = 'offering-images' AND name NOT LIKE '%/.emptyFolderPlaceholder'), 0),
    'storage_count', (
      SELECT COUNT(*) FROM storage.objects
      WHERE bucket_id = 'offering-images' AND name NOT LIKE '%/.emptyFolderPlaceholder'),
    'auth_user_count', (SELECT COUNT(*) FROM auth.users)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_db_stats() TO authenticated;
