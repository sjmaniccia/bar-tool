-- ===== staff-visibility.sql =====
-- Recipes and menus staff can't see:
--     a recipe that's ARCHIVED, or has "Staff can see it" switched off ("staffCanSee": false)
--     a menu that's ARCHIVED
--     and the parts of them: a hidden recipe's lines, an archived menu's items,
--     and menu items pointing at a hidden recipe
--     an EVENT until a manager switches on "Share with staff" ("shared": true), so owners
--     and managers can plan it together first
-- Owners and managers still see everything. Deletes (data is null) always go through,
-- so staff phones learn when something is gone.
--
-- Run after recipes-only.sql. This file owns the "members read data" rule (who sees which
-- records), private grocery lists included. Safe to run more than once.

-- A recipe is hidden from staff when it's archived or switched to managers only
create or replace function public.recipe_hidden(recipe jsonb) returns boolean
language sql immutable set search_path = ''
as $$
    select recipe is not null and (
        coalesce((recipe ->> 'archived')::boolean, false)
        or coalesce((recipe ->> 'staffCanSee')::boolean, true) = false)
$$;

-- Is this record hidden from staff?
--     security definer: it reads the parent recipe or menu, which the reader may not see
create or replace function public.hidden_from_staff(target uuid, row_kind text, row_data jsonb) returns boolean
language sql stable security definer set search_path = ''
as $$
    select case
        WHEN row_data is null THEN false
        WHEN row_kind = 'recipes' THEN public.recipe_hidden(row_data)
        WHEN row_kind = 'menus' THEN coalesce((row_data ->> 'archived')::boolean, false)
        WHEN row_kind = 'events' THEN not coalesce((row_data ->> 'shared')::boolean, false)
        WHEN row_kind = 'recipeLines' THEN exists (
            select 1 from public.records r
            where r.bar_id = target and r.kind = 'recipes' and r.id = row_data ->> 'recipeId' and public.recipe_hidden(r.data))
        WHEN row_kind = 'menuItems' THEN exists (
            select 1 from public.records r
            where r.bar_id = target and r.data is not null
              and ((r.kind = 'menus' and r.id = row_data ->> 'menuId' and coalesce((r.data ->> 'archived')::boolean, false))
                or (r.kind = 'recipes' and r.id = row_data ->> 'recipeId' and public.recipe_hidden(r.data))))
        ELSE false
    end
$$;


drop policy if exists "members read data" on public.records;
create policy "members read data" on public.records
    for select to authenticated using (
        public.my_role(bar_id) is not null
        -- grocery lists: shared, or private to whoever made them (from recipes-only.sql)
        and (kind not in ('groceryLists', 'groceryItems')
            or data is null
            or coalesce((data ->> 'shared')::boolean, true)
            or data ->> 'createdBy' = auth.uid()::text)
        -- staff: nothing archived or managers-only, and no events still being planned
        and (public.my_role(bar_id) <> 'staff'
            or kind not in ('recipes', 'recipeLines', 'menus', 'menuItems', 'events')
            or not public.hidden_from_staff(bar_id, kind, data))
    );
