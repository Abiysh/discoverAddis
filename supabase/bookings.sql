-- Tour requests from the website.
-- Supabase > SQL Editor > paste this whole file > Run. It is safe to run again.
-- (setup.sql must have been run first.)

create table if not exists public.bookings (
  id         bigint generated always as identity primary key,
  name       text not null check (char_length(name) between 1 and 80),
  phone      text not null check (char_length(phone) between 5 and 30),
  tour       text not null check (char_length(tour) between 1 and 120),
  tour_date  date,
  guests     int check (guests between 1 and 6),
  price      text not null default '' check (char_length(price) <= 20),
  status     text not null default 'new' check (status in ('new', 'confirmed')),
  created_at timestamptz not null default now()
);

-- Home and contact page requests add details, and may have no date or guest count
alter table public.bookings add column if not exists email text not null default '' check (char_length(email) <= 120);
alter table public.bookings add column if not exists message text not null default '' check (char_length(message) <= 2000);
alter table public.bookings alter column tour_date drop not null;
alter table public.bookings alter column guests drop not null;
alter table public.bookings enable row level security;

-- Visitors can only send a request. Only an admin can read or change them.
revoke all on public.bookings from anon, authenticated;
grant insert (name, phone, tour, tour_date, guests, price, email, message) on public.bookings to anon, authenticated;
grant select, update, delete on public.bookings to authenticated;

do $$
begin
  create policy "Anyone sends a booking" on public.bookings
    for insert to anon, authenticated with check (status = 'new');
  create policy "Admin sees bookings" on public.bookings
    for select to authenticated using ((select public.is_admin()));
  create policy "Admin edits bookings" on public.bookings
    for update to authenticated
    using ((select public.is_admin())) with check ((select public.is_admin()));
  create policy "Admin deletes bookings" on public.bookings
    for delete to authenticated using ((select public.is_admin()));
exception
  when duplicate_object then null;  -- already set up
end $$;

-- Confirmed bookings can never be deleted from the website
alter policy "Admin deletes bookings" on public.bookings
  using ((select public.is_admin()) and status <> 'confirmed');

select 'Done. All requests will be saved.' as result;
