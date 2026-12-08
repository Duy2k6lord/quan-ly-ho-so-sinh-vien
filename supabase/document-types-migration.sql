-- Chạy một lần trên Supabase hiện có để bật danh mục giấy tờ có thể cấu hình.
BEGIN;
CREATE TABLE IF NOT EXISTS public.document_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_name TEXT NOT NULL UNIQUE CHECK (btrim(document_name) <> ''),
    is_active BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.document_types ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS document_types_admin_staff_select ON public.document_types;
DROP POLICY IF EXISTS document_types_select_allowed ON public.document_types;
CREATE POLICY document_types_select_allowed ON public.document_types
    FOR SELECT TO authenticated
    USING ((SELECT public.current_app_role()) IN ('admin', 'staff') OR ((SELECT public.current_app_role()) = 'student' AND is_active = true));
DROP POLICY IF EXISTS document_types_admin_insert ON public.document_types;
CREATE POLICY document_types_admin_insert ON public.document_types
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.current_app_role()) = 'admin');
DROP POLICY IF EXISTS document_types_admin_update ON public.document_types;
CREATE POLICY document_types_admin_update ON public.document_types
    FOR UPDATE TO authenticated
    USING ((SELECT public.current_app_role()) = 'admin')
    WITH CHECK ((SELECT public.current_app_role()) = 'admin');
DROP POLICY IF EXISTS document_types_admin_delete ON public.document_types;
CREATE POLICY document_types_admin_delete ON public.document_types
    FOR DELETE TO authenticated
    USING ((SELECT public.current_app_role()) = 'admin');
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_types TO authenticated;
CREATE OR REPLACE FUNCTION public.sync_document_type_requirements()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.is_active THEN
        WITH inserted_rows AS (
            INSERT INTO public.student_documents (student_id, document_name, is_submitted)
            SELECT s.id, NEW.document_name, false
            FROM public.students AS s
            WHERE NOT EXISTS (
                SELECT 1 FROM public.student_documents AS d
                WHERE d.student_id = s.id AND d.document_name = NEW.document_name
            )
            RETURNING student_id
        )
        UPDATE public.students AS s
        SET profile_status = 'incomplete'
        FROM inserted_rows AS i
        WHERE s.id = i.student_id AND s.profile_status = 'complete';
    ELSE
        UPDATE public.students AS s
        SET profile_status = 'complete'
        WHERE s.profile_status = 'incomplete'
          AND EXISTS (SELECT 1 FROM public.document_types AS t WHERE t.is_active)
          AND NOT EXISTS (
              SELECT 1 FROM public.document_types AS t
              WHERE t.is_active
                AND NOT EXISTS (
                    SELECT 1 FROM public.student_documents AS d
                    WHERE d.student_id = s.id
                      AND d.document_name = t.document_name
                      AND d.is_submitted = true
                )
          );
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_document_type_requirements() FROM PUBLIC;
DROP TRIGGER IF EXISTS document_types_seed_students_after_insert ON public.document_types;
CREATE TRIGGER document_types_seed_students_after_insert
AFTER INSERT ON public.document_types
FOR EACH ROW EXECUTE FUNCTION public.sync_document_type_requirements();
DROP TRIGGER IF EXISTS document_types_sync_students_after_active_change ON public.document_types;
CREATE TRIGGER document_types_sync_students_after_active_change
AFTER UPDATE OF is_active ON public.document_types
FOR EACH ROW WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active)
EXECUTE FUNCTION public.sync_document_type_requirements();
INSERT INTO public.document_types (document_name, is_active, sort_order)
VALUES
    ('Căn cước công dân', true, 1),
    ('Học bạ THPT', true, 2),
    ('Giấy khai sinh', true, 3),
    ('Bằng tốt nghiệp tạm thời', true, 4)
ON CONFLICT (document_name) DO NOTHING;
COMMIT;

