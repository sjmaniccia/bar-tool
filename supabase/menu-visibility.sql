-- ===== menu-visibility.sql =====
-- Every menu gets the same "Staff can see it" switch recipes have:
--     a menu with "staffCanSee": false is hidden from staff, and so are its items
--     (like an archived one, but it stays on the managers' list)
-- The recipes on it keep their own switch: hiding a menu doesn't hide its drinks.
-- (Classics isn't here: it's the same list in every copy of the app, so there's nothing to keep
-- private. Its switch is a location setting the app follows.)
--
-- Run after staff-visibility.sql. Safe to run again. IF you run staff-visibility.sql again,
-- run this one after it: that file has the older version of the function below.

create or replace function public.menu_hidden(menu jsonb) returns boolean
language sql immutable set search_path = ''
as $$
    select menu is not null and (
        coalesce((menu ->> 'archived')::boolean, false)
        or coalesce((menu ->> 'staffCanSee')::boolean, true) = false)
$$;

-- The same as in staff-visibility.sql, with menu_hidden in the two menu lines
create or replace function public.hidden_from_staff(target uuid, row_kind text, row_data jsonb) returns boolean
language sql stable security definer set search_path = ''
as $$
    select case
        WHEN row_data is null THEN false
        WHEN row_kind = 'recipes' THEN public.recipe_hidden(row_data)
        WHEN row_kind = 'menus' THEN public.menu_hidden(row_data)
        WHEN row_kind = 'events' THEN not coalesce((row_data ->> 'shared')::boolean, false)
        WHEN row_kind = 'recipeLines' THEN exists (
            select 1 from public.records r
            where r.bar_id = target and r.kind = 'recipes' and r.id = row_data ->> 'recipeId' and public.recipe_hidden(r.data))
        WHEN row_kind = 'menuItems' THEN exists (
            select 1 from public.records r
            where r.bar_id = target and r.data is not null
              and ((r.kind = 'menus' and r.id = row_data ->> 'menuId' and public.menu_hidden(r.data))
                or (r.kind = 'recipes' and r.id = row_data ->> 'recipeId' and public.recipe_hidden(r.data))))
        ELSE false
    end
$$;
