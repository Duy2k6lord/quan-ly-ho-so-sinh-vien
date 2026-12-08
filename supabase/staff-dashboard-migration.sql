-- Chạy một lần trong Supabase SQL Editor trên project đã có schema cũ.
BEGIN;
CREATE TABLE IF NOT EXISTS public.student_staff_notes (
    student_id UUID PRIMARY KEY REFERENCES public.students(id) ON DELETE CASCADE,
    note TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.student_staff_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS student_staff_notes_admin_staff_select ON public.student_staff_notes;
CREATE POLICY student_staff_notes_admin_staff_select ON public.student_staff_notes
    FOR SELECT TO authenticated
    USING ((SELECT public.current_app_role()) IN ('admin', 'staff'));
DROP POLICY IF EXISTS student_staff_notes_admin_staff_insert ON public.student_staff_notes;
CREATE POLICY student_staff_notes_admin_staff_insert ON public.student_staff_notes
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));
DROP POLICY IF EXISTS student_staff_notes_admin_staff_update ON public.student_staff_notes;
CREATE POLICY student_staff_notes_admin_staff_update ON public.student_staff_notes
    FOR UPDATE TO authenticated
    USING ((SELECT public.current_app_role()) IN ('admin', 'staff'))
    WITH CHECK ((SELECT public.current_app_role()) IN ('admin', 'staff'));
GRANT SELECT, INSERT, UPDATE ON public.student_staff_notes TO authenticated;
DROP TRIGGER IF EXISTS student_staff_notes_set_updated_at ON public.student_staff_notes;
CREATE TRIGGER student_staff_notes_set_updated_at
    BEFORE UPDATE ON public.student_staff_notes
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
COMMIT;
