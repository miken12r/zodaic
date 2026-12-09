-- Home outlet replaces birth date as the third required profile field (app
-- builds after #23). public_profiles listed only profiles with a birth date, so
-- new accounts without one would never appear in People. Gate on the outlet
-- (primary_zodaic_sign_id) instead.
--
-- Safe for build #23 and older: their setup always sets primary_zodaic_sign_id
-- from the birth date, so every profile visible before stays visible.

create or replace view public.public_profiles as
  select id, username, display_name, primary_zodaic_sign_id, created_at
  from public.profiles
  where username is not null
    and display_name is not null
    and primary_zodaic_sign_id is not null;
