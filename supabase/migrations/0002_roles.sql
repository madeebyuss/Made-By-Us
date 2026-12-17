-- Enum values must be committed before policies reference them.
alter type public.app_role add value if not exists 'accountant';
alter type public.app_role add value if not exists 'project_manager';
