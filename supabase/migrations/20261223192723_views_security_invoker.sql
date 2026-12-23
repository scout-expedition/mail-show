-- Run views with the caller's privileges, so row-level security on the
-- underlying tables applies. A later `drop view` + `create view` resets this:
-- recreate views `with (security_invoker = true)`.

alter view public.inspection_letters_view set (security_invoker = true);
alter view public.report_segments_view set (security_invoker = true);
alter view public.sorting_letters_view set (security_invoker = true);
alter view public.day_report_blocks_view set (security_invoker = true);
alter view public.playthrough_variables set (security_invoker = true);
