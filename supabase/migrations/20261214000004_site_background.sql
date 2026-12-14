-- Site background: an optional photo shown behind the public pages, chosen in
-- the admin panel. "background_opacity" is how strongly the photo shows through
-- the cream page colour (5 = barely, 60 = strong), so text stays readable.
alter table public.app_settings
  add column if not exists background_image_url text,
  add column if not exists background_opacity int not null default 25;

alter table public.app_settings drop constraint if exists app_settings_background_opacity_check;
alter table public.app_settings add constraint app_settings_background_opacity_check
  check (background_opacity between 5 and 60);

-- https only, except a local Supabase used during development.
alter table public.app_settings drop constraint if exists app_settings_background_url_check;
alter table public.app_settings add constraint app_settings_background_url_check
  check (background_image_url is null or background_image_url ~ '^(https://|http://(localhost|127\.0\.0\.1)[:/])');
