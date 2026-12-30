-- Glass World Services extension. Requires the base schema (gw_private and gw_save).
begin;
do $setup$
declare seed boolean := to_regclass('public.services') is null;
begin
  create table if not exists public.services (
    id text primary key default gen_random_uuid()::text check(id ~ '^[A-Za-z0-9_-]+$'),
    title text not null check(btrim(title)<>''),
    category text not null check(category in ('Architectural','Interior','Custom')),
    summary text not null check(btrim(summary)<>''),
    spec text not null check(btrim(spec)<>''),
    finish text not null check(btrim(finish)<>''),
    image_url text not null check(image_url ~* '^(https?://|/assets/)'),
    sort_order integer not null default 0,
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
  if seed then
    insert into public.services(id,title,category,summary,spec,finish,image_url,sort_order) values
    ('rail','Glass balustrades','Architectural','Staircases and landings','Laminated toughened · 17.52 mm','Clear, Smoked','/assets/rail.jpg',0),
    ('screen','Interior partitions','Interior','Living spaces and offices','Fluted toughened · 10 mm','Clear, Frosted, Smoked','/assets/screen.jpg',1),
    ('arch','Bespoke mirrors','Custom','Vanities and dressing rooms','Silvered float · 6 mm','Silver, Bronze, Grey','/assets/arch.jpg',2),
    ('wall','Glass façades','Architectural','Exterior glazing','Insulated low-E · 24 mm','Clear, Smoked','/assets/wall.jpg',3),
    ('shower','Shower enclosures','Interior','Walk-in showers','Toughened safety · 10 mm','Clear, Frosted, Smoked','/assets/shower.jpg',4),
    ('table','Glass furniture','Custom','Coffee and side tables','Low-iron toughened · 15 mm','Clear, Frosted, Smoked','/assets/table.jpg',5)
    on conflict do nothing;
  end if;
end $setup$;
alter table public.services enable row level security;
revoke all on public.services from public, anon, authenticated;
grant select on public.services to anon;
grant select,insert,update,delete on public.services to authenticated;
drop policy if exists gw_read on public.services;
create policy gw_read on public.services for select to anon,authenticated using(is_active);
drop policy if exists gw_admin on public.services;
create policy gw_admin on public.services for all to authenticated
  using ((select gw_private.is_admin())) with check ((select gw_private.is_admin()));
drop trigger if exists gw_update on public.services;
create trigger gw_update before update on public.services for each row execute function gw_private.touch();

-- Use the same lock as gw_save. Reset all sections in a single transaction.
create or replace function public.gw_save_services(p_changes jsonb,p_expected jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare prior jsonb; items jsonb := p_changes->'services';
begin
  if not gw_private.is_admin() then raise exception 'Admin required' using errcode='42501'; end if;
  if jsonb_typeof(items) is distinct from 'array' then raise exception 'Invalid services'; end if;
  perform pg_catalog.pg_advisory_xact_lock(579089413);
  select coalesce(jsonb_agg(to_jsonb(s)-'created_at'-'updated_at' order by s.sort_order,s.id),'[]'::jsonb)
    into prior from public.services s;
  if prior is distinct from (p_expected->'services') then
    raise exception 'Stale editor' using errcode='40001';
  end if;
  perform public.gw_save(p_changes-'services',p_expected);
  delete from public.services s where not exists
    (select 1 from jsonb_array_elements(items) x where x->>'id'=s.id);
  insert into public.services(id,title,category,summary,spec,finish,image_url,sort_order,is_active)
    select id,title,category,summary,spec,finish,image_url,sort_order,is_active
    from jsonb_populate_recordset(null::public.services,items)
  on conflict(id) do update set title=excluded.title,category=excluded.category,
    summary=excluded.summary,spec=excluded.spec,finish=excluded.finish,image_url=excluded.image_url,
    sort_order=excluded.sort_order,is_active=excluded.is_active;
end $$;
revoke all on function public.gw_save_services(jsonb,jsonb) from public,anon;
grant execute on function public.gw_save_services(jsonb,jsonb) to authenticated;
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='services') then
    alter publication supabase_realtime add table public.services;
  end if;
end $$;
commit;
