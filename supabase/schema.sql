-- Glass World. Run as the project owner in the Supabase SQL Editor.
begin;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.gallery_items (
  id text primary key default gen_random_uuid()::text check (id ~ '^[A-Za-z0-9_-]+$'),
  title text not null check (btrim(title) <> ''),
  category text not null check (category in ('Architectural','Interior','Custom')),
  description text not null default '',
  glass_type text not null, thickness text not null, application text not null,
  image_url text not null check (image_url ~* '^(https?://|/assets/)'),
  is_3d_enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.offers (
  id text primary key default gen_random_uuid()::text,
  tag text not null default '', title text not null check (btrim(title) <> ''),
  detail text not null, is_active boolean not null default true,
  sort_order integer not null default 0, created_at timestamptz not null default now()
);
create table if not exists public.site_content (
  key text primary key,
  value jsonb not null check (jsonb_typeof(value)='object'),
  updated_at timestamptz not null default now()
);
alter table public.site_content
  drop constraint if exists site_content_key_check,
  add constraint site_content_key_check
    check (key in ('about','privacy','contact'));
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  phone text not null check (length(phone)<=24 and phone ~ '^\+?[0-9 ().-]+$' and length(regexp_replace(phone,'[^0-9]','','g')) between 7 and 15),
  email text not null check (length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  source_page text not null check (length(source_page) between 1 and 256),
  created_at timestamptz not null default now()
);
create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  phone text not null check (length(phone)<=24 and phone ~ '^\+?[0-9 ().-]+$' and length(regexp_replace(phone,'[^0-9]','','g')) between 7 and 15),
  email text not null check (length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  message text not null check (length(btrim(message)) between 1 and 3000),
  created_at timestamptz not null default now()
);
create index if not exists gw_leads_date on public.leads(created_at desc,id);
create index if not exists gw_inquiries_date on public.inquiries(created_at desc,id);

create schema if not exists gw_private;
revoke all on schema gw_private from public, anon;
grant usage on schema gw_private to authenticated;
-- Avoid recursive policies on the allowlist. This function only checks the caller.
create or replace function gw_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.admin_users where user_id=auth.uid()) $$;
revoke all on function gw_private.is_admin() from public, anon;
grant execute on function gw_private.is_admin() to authenticated;

create or replace function gw_private.touch() returns trigger language plpgsql
set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['admin_users','gallery_items','offers','site_content','leads','inquiries'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop policy if exists gw_admin on public.%I',t);
    execute format('create policy gw_admin on public.%I for all to authenticated
      using ((select gw_private.is_admin())) with check ((select gw_private.is_admin()))',t);
  end loop;
  foreach t in array array['gallery_items','site_content'] loop
    execute format('drop trigger if exists gw_update on public.%I',t);
    execute format('create trigger gw_update before update on public.%I for each row execute function gw_private.touch()',t);
    execute format('drop policy if exists gw_read on public.%I',t);
    execute format('create policy gw_read on public.%I for select to anon,authenticated using (true)',t);
  end loop;
end $$;

grant select on public.gallery_items, public.offers, public.site_content to anon;
drop policy if exists gw_read on public.offers;
create policy gw_read on public.offers for select to anon,authenticated using (is_active);
-- Public clients must insert with return=minimal, never append .select().
grant insert (phone,email,source_page) on public.leads to anon;
grant insert (name,phone,email,message) on public.inquiries to anon;
drop policy if exists gw_submit on public.leads;
create policy gw_submit on public.leads for insert to anon with check (true);
drop policy if exists gw_submit on public.inquiries;
create policy gw_submit on public.inquiries for insert to anon with check (true);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('gallery-images','gallery-images',true,1048576,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=excluded.file_size_limit,
 allowed_mime_types=excluded.allowed_mime_types;
-- Public bucket URLs serve downloads. Only admins can list or change objects.
drop policy if exists gw_images on storage.objects;
create policy gw_images on storage.objects for all to authenticated
using (bucket_id='gallery-images' and (select gw_private.is_admin()))
with check (bucket_id='gallery-images' and (select gw_private.is_admin()));

-- Apply each editor save in one transaction under the caller's RLS policies.
-- p_expected uses the same column names and ordering as the client read.
create or replace function public.gw_save(p_changes jsonb, p_expected jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  section text;
  prior jsonb;
  items jsonb;
begin
  if not gw_private.is_admin() then
    raise exception 'Admin required' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(579089413);
  for section,items in select * from jsonb_each(p_changes) loop
    if section='gallery' then
      select coalesce(jsonb_agg(to_jsonb(g)-'created_at'-'updated_at' order by g.sort_order,g.id),'[]'::jsonb)
        into prior from public.gallery_items g;
    elsif section='offers' then
      select coalesce(jsonb_agg(to_jsonb(o)-'created_at' order by o.sort_order,o.id),'[]'::jsonb)
        into prior from public.offers o;
    elsif section in ('about','privacy') then
      select value into prior from public.site_content where key=section;
    else
      raise exception 'Unknown section';
    end if;
    if prior is distinct from (p_expected->section) then
      raise exception 'Stale editor' using errcode='40001';
    end if;
    if section='gallery' then
      delete from public.gallery_items g where not exists
        (select 1 from jsonb_array_elements(items) x where x->>'id'=g.id);
      insert into public.gallery_items(id,title,category,description,glass_type,thickness,application,image_url,is_3d_enabled,sort_order)
        select id,title,category,description,glass_type,thickness,application,image_url,is_3d_enabled,sort_order
        from jsonb_populate_recordset(null::public.gallery_items,items)
      on conflict(id) do update set title=excluded.title, category=excluded.category,
        description=excluded.description,glass_type=excluded.glass_type,thickness=excluded.thickness,
        application=excluded.application,image_url=excluded.image_url,
        is_3d_enabled=excluded.is_3d_enabled,sort_order=excluded.sort_order;
    elsif section='offers' then
      delete from public.offers o where not exists
        (select 1 from jsonb_array_elements(items) x where x->>'id'=o.id);
      insert into public.offers(id,tag,title,detail,is_active,sort_order)
        select id,tag,title,detail,is_active,sort_order from jsonb_populate_recordset(null::public.offers,items)
      on conflict(id) do update set tag=excluded.tag,title=excluded.title,detail=excluded.detail,
        is_active=excluded.is_active,sort_order=excluded.sort_order;
    else
      insert into public.site_content(key,value) values(section,items)
      on conflict(key) do update set value=excluded.value;
    end if;
  end loop;
end $$;
revoke all on function public.gw_save(jsonb,jsonb) from public,anon;
grant execute on function public.gw_save(jsonb,jsonb) to authenticated;

-- Publish public content changes only. Inbox records are never broadcast.
do $$
declare t text;
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    foreach t in array array['gallery_items','offers','site_content'] loop
      if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I',t);
      end if;
    end loop;
  end if;
end $$;

-- Optional starter content. Omit this block on an existing populated site.

do $seed$
begin
if not exists (select 1 from public.site_content) then
insert into public.gallery_items(id,title,category,description,glass_type,thickness,application,image_url,is_3d_enabled,sort_order) values
  ('rail', 'Floating stair', 'Architectural', '', 'Laminated toughened', '17.52 mm', 'Staircases and landings', '/assets/rail.jpg', true, 0),
  ('screen', 'Reeded divide', 'Interior', '', 'Fluted toughened', '10 mm', 'Living spaces and offices', '/assets/screen.jpg', true, 1),
  ('arch', 'Arch mirror', 'Custom', '', 'Silvered float', '6 mm', 'Vanities and dressing rooms', '/assets/arch.jpg', true, 2),
  ('wall', 'Garden pavilion', 'Architectural', '', 'Insulated low-E', '24 mm', 'Exterior glazing', '/assets/wall.jpg', true, 3),
  ('shower', 'Stone bath', 'Interior', '', 'Toughened safety', '10 mm', 'Walk-in showers', '/assets/shower.jpg', true, 4),
  ('table', 'Fold table', 'Custom', '', 'Low-iron toughened', '15 mm', 'Coffee and side tables', '/assets/table.jpg', true, 5)
on conflict do nothing;

insert into public.offers(id,tag,title,detail,is_active,sort_order) values
  ('offer-0', '', '15% off glass partitions', 'On custom interior installations.', true, 0),
  ('offer-1', '', 'Complimentary design consultation', 'For new residential projects.', true, 1),
  ('offer-2', '', '10% off bespoke mirrors', 'On pairs made to the same dimensions.', true, 2)
on conflict do nothing;

insert into public.site_content(key,value) values
  ('about', '{"headline":"A studio for glass and light.","paragraphs":["Glass World began with a small workshop and a simple question. How do you divide a room without losing its light?","Today we work with homeowners, architects and interior designers on everything from a single arched mirror to a glazed courtyard. We start on site, tracing views and measuring the openings by hand.","Back in the studio, we compare samples in changing light. The same team follows the work through cutting, finishing and installation."],"metrics":[["12","Years in practice"],["240+","Projects completed"],["16","Studio members"]]}'),
  ('privacy', '{"date":"2026-12-26","sections":[["Site use","The site displays studio information and project examples. It uses no analytics, tracking cookies or advertising scripts."],["Inquiry details","Glass World stores contact form entries and assistant contact details in Supabase for studio follow-up. These include your phone and email, the assistant entry page or the name and project details on your inquiry. Chat history and the assistant welcome are kept for this tab."],["Project links","An inquiry link includes a product identifier in the page address to fill in the project field. The address may appear in your browser history or in server access logs."],["Direct contact","Email and telephone links open your own applications. If you contact the studio directly, the studio uses the information you provide to respond to your request."],["Questions","For questions about privacy or to request changes to information shared directly, contact the studio at the email below."]]}')
on conflict do nothing;

end if;
end $seed$;

-- Glass World Services extension. Requires the base schema (gw_private and gw_save).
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
