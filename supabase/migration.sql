-- Usados San Marcos: todo con prefijo usm_ para no tocar el resto del proyecto

create table if not exists public.usm_admins (email text primary key);
alter table public.usm_admins enable row level security;
revoke all on public.usm_admins from anon, authenticated;

create or replace function public.usm_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.usm_admins a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.usm_is_admin() from public;
grant execute on function public.usm_is_admin() to anon, authenticated;

create or replace function public.usm_touch() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;

-- Artículos
create table if not exists public.usm_items (
  id uuid primary key default gen_random_uuid(),
  cat text not null default 'libro' check (cat in ('libro','uniforme','ropa')),
  title text not null check (char_length(title) between 1 and 200),
  author text not null default '',
  publisher text not null default '',
  kind text not null default '',
  subject text not null default '',
  grade text not null default '',
  size text not null default '',
  cond text not null default '',
  year text not null default '',
  price integer not null default 0 check (price >= 0),
  notes text not null default '',
  status text not null default 'disponible'
    check (status in ('disponible','reservado','vendido','oculto')),
  has_photo boolean not null default false,
  photo_v integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.usm_items enable row level security;
drop trigger if exists usm_items_touch on public.usm_items;
create trigger usm_items_touch before update on public.usm_items
  for each row execute function public.usm_touch();

drop policy if exists usm_items_read on public.usm_items;
create policy usm_items_read on public.usm_items for select to anon, authenticated
  using (status = 'disponible' or public.usm_is_admin());
drop policy if exists usm_items_ins on public.usm_items;
create policy usm_items_ins on public.usm_items for insert to authenticated
  with check (public.usm_is_admin());
drop policy if exists usm_items_upd on public.usm_items;
create policy usm_items_upd on public.usm_items for update to authenticated
  using (public.usm_is_admin()) with check (public.usm_is_admin());
drop policy if exists usm_items_del on public.usm_items;
create policy usm_items_del on public.usm_items for delete to authenticated
  using (public.usm_is_admin());
grant select on public.usm_items to anon, authenticated;
grant insert, update, delete on public.usm_items to authenticated;

-- Fotos (se sirven con la función usm-foto)
create table if not exists public.usm_photos (
  item_id uuid primary key references public.usm_items(id) on delete cascade,
  mime text not null default 'image/jpeg' check (mime in ('image/jpeg','image/png','image/webp')),
  b64 text not null check (char_length(b64) < 900000),
  updated_at timestamptz not null default now()
);
alter table public.usm_photos enable row level security;
revoke all on public.usm_photos from anon;
drop policy if exists usm_photos_admin on public.usm_photos;
create policy usm_photos_admin on public.usm_photos for all to authenticated
  using (public.usm_is_admin()) with check (public.usm_is_admin());
grant select, insert, update, delete on public.usm_photos to authenticated;

-- Pedidos
create table if not exists public.usm_orders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid references public.usm_items(id) on delete set null,
  item_title text not null,
  price integer not null,
  buyer_name text not null,
  buyer_phone text not null,
  buyer_email text not null default '',
  note text not null default '',
  status text not null default 'pendiente' check (status in ('pendiente','pagado','cancelado')),
  email_sent boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.usm_orders enable row level security;
revoke all on public.usm_orders from anon;
drop policy if exists usm_orders_admin on public.usm_orders;
create policy usm_orders_admin on public.usm_orders for all to authenticated
  using (public.usm_is_admin()) with check (public.usm_is_admin());
grant select, update, delete on public.usm_orders to authenticated;

-- Ajustes (una sola fila)
create table if not exists public.usm_settings (
  id integer primary key default 1 check (id = 1),
  mp_link text not null default '',
  delivery text not null default '',
  whatsapp text not null default '',
  seller text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.usm_settings enable row level security;
drop policy if exists usm_settings_read on public.usm_settings;
create policy usm_settings_read on public.usm_settings for select to anon, authenticated using (true);
drop policy if exists usm_settings_upd on public.usm_settings;
create policy usm_settings_upd on public.usm_settings for update to authenticated
  using (public.usm_is_admin()) with check (public.usm_is_admin());
grant select on public.usm_settings to anon, authenticated;
grant update on public.usm_settings to authenticated;

insert into public.usm_settings (id, mp_link, delivery)
values (1, 'https://link.mercadopago.com.ar/usadosdelsanmarcos', 'Te escribimos por WhatsApp para coordinar la entrega.')
on conflict (id) do nothing;

insert into public.usm_admins (email) values ('sebaaragon1977@gmail.com')
on conflict do nothing;

-- Reserva atómica: solo la usa la función del servidor (nadie puede reservar dos veces lo mismo)
create or replace function public.usm_reservar(
  p_item uuid, p_name text, p_phone text, p_email text, p_note text
) returns table(order_id uuid, item_title text, item_price integer, item_cat text, item_grade text, item_size text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  it public.usm_items;
  oid uuid;
begin
  update public.usm_items set status = 'reservado'
   where id = p_item and status = 'disponible'
  returning * into it;
  if not found then
    raise exception 'no_disponible';
  end if;
  insert into public.usm_orders (item_id, item_title, price, buyer_name, buyer_phone, buyer_email, note)
  values (it.id, it.title, it.price, left(p_name, 120), left(p_phone, 40),
          left(coalesce(p_email, ''), 160), left(coalesce(p_note, ''), 500))
  returning id into oid;
  return query select oid, it.title, it.price, it.cat, it.grade, it.size;
end $$;
revoke all on function public.usm_reservar(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.usm_reservar(uuid, text, text, text, text) to service_role;

-- 19/12/2026: parte de la lista del cole (Summer Reading, Propuesta literaria, Material bibliográfico…)
alter table public.usm_items add column if not exists list_part text not null default '';
alter table public.usm_items add constraint usm_items_list_part_check check (char_length(list_part) <= 60);
