-- Discover Addis Tour: database setup
-- 1. First create your admin user: Supabase > Authentication > Users > Add user.
-- 2. Paste this whole file into Supabase > SQL Editor.
-- 3. Change the email at the very bottom, then press Run.
-- It is safe to run again.

-- Who is allowed to manage tours
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admins enable row level security;  -- no rules: the website cannot read or change this list

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
grant execute on function public.is_admin() to anon, authenticated;

-- Tours
create table if not exists public.tours (
  id           bigint generated always as identity primary key,
  slug         text not null unique,
  title        text not null check (title <> ''),
  price        numeric(10,2) not null check (price >= 0),
  duration     text not null default '',
  category     text not null default 'city' check (category in ('city', 'culture', 'food', 'nature')),
  badge        text not null default '',
  summary      text not null default '',
  description  text not null default '',
  itinerary    text not null default '',
  included     text not null default '',
  not_included text not null default '',
  image_url    text not null default '',
  sort_order   int not null default 0,
  visible      boolean not null default true,
  created_at   timestamptz not null default now()
);
alter table public.tours enable row level security;
grant select on public.tours to anon, authenticated;
grant insert, update, delete on public.tours to authenticated;

-- Tour photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tour-photos', 'tour-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Rules: visitors can only read; only an admin can change anything
do $$
begin
  create policy "See visible tours" on public.tours
    for select using (visible or (select public.is_admin()));
  create policy "Admin adds tours" on public.tours
    for insert to authenticated with check ((select public.is_admin()));
  create policy "Admin edits tours" on public.tours
    for update to authenticated
    using ((select public.is_admin())) with check ((select public.is_admin()));
  create policy "Admin deletes tours" on public.tours
    for delete to authenticated using ((select public.is_admin()));

  create policy "Admin sees tour photos" on storage.objects
    for select to authenticated
    using (bucket_id = 'tour-photos' and (select public.is_admin()));
  create policy "Admin uploads tour photos" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'tour-photos' and (select public.is_admin()));
  create policy "Admin deletes tour photos" on storage.objects
    for delete to authenticated
    using (bucket_id = 'tour-photos' and (select public.is_admin()));
exception
  when duplicate_object then null;  -- already set up
end $$;

-- Your current tours (only added if the table is empty)
insert into public.tours
  (slug, title, price, duration, category, badge, summary, description, itinerary, included, not_included, image_url, sort_order)
select * from (values
  ('layover', 'Addis Layover Tour', 60, '4 Hours', 'city', 'New', 'A short private tour from the airport for travelers waiting for their next flight. Airport pickup and entrance fees included.', 'A long layover is a chance to meet Addis Ababa. We pick you up at the airport, show you a highlight, share a coffee ceremony and bring you back for your flight. Pickup and entrance fees are included. Allow at least 7 to 8 hours between flights and check your visa first.', 'Airport pickup - Meet your guide at Bole Airport and start exploring the city.
Cathedral or museum - Choose Holy Trinity Cathedral or the National Museum, home of the famous Lucy exhibit.
Coffee ceremony - Relax with freshly roasted coffee, prepared the traditional Ethiopian way.
Back to the airport - Return in time for check-in and your next flight.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/addis-city.jpg', 1),
  ('addis-city', 'Addis Ababa City Tour', 45, 'Full Day', 'city', 'Bestseller', 'Explore the highlights of Ethiopia''s capital including museums, markets, historic landmarks and panoramic views.', 'Get to know Ethiopia''s capital in one day. See the story of Lucy, admire a great cathedral, walk the palace grounds and finish with a cup of local coffee.', 'National Museum - Stand before the famous Lucy exhibit, one of the best-known human ancestors. Your guide brings millions of years of history to life.
Holy Trinity Cathedral - Step into the cathedral where Emperor Haile Selassie rests. Admire the colorful stained glass and fine stonework.
Unity Park - Walk through the old imperial palace grounds. Royal halls and gardens tell the story of Ethiopia''s leaders.
Local lunch - Recharge with a tasty Ethiopian meal. Your guide helps you choose dishes, including vegetarian ones.
Tomoca coffee - Sip a strong, rich cup at one of the city''s classic cafés, a favorite since the 1950s.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/addis-city.jpg', 2),
  ('entoto', 'Entoto Mountain Experience', 35, 'Half Day', 'city', 'Popular', 'Escape the city and discover spectacular views, eucalyptus forests and the historic Entoto area.', 'Leave the city noise behind for green forest, mountain air and wide views. Visit the hilltop church and old palace where the story of Addis Ababa began.', 'St. Mary''s Church and old palace - Visit the hilltop church where Emperor Menelik II was crowned, and see the simple palace where the city''s story began.
Entoto Park - Breathe cool mountain air among tall eucalyptus trees. Enjoy a relaxed walk away from the busy city.
Viewpoint - See Addis Ababa spread out below you. Keep your camera ready for this one.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/entoto.jpg', 3),
  ('coffee', 'Ethiopian Coffee Experience', 30, '3 Hours', 'food', 'Local Favorite', 'Learn about Ethiopia''s coffee culture, visit local cafés and enjoy an authentic traditional coffee ceremony.', 'Smell beans roasting, watch coffee brewed in a clay pot and share it the Ethiopian way. Slow down, talk with your host and enjoy every cup.', 'Local roaster - Watch green beans turn brown and enjoy the wonderful smell of fresh roasting.
Coffee ceremony - Sit with your host as the beans are roasted and brewed in a clay pot. Enjoy the cups slowly, as Ethiopians do.
Tomoca café - Taste coffee at a classic Addis café and enjoy the lively local atmosphere.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/coffee.jpg', 4),
  ('culture', 'Ethiopian Culture & Heritage', 55, 'Full Day', 'culture', 'Cultural', 'Experience Ethiopia''s fascinating history, traditions, art, religion and diverse cultural heritage.', 'Explore museums, share a traditional meal and enjoy music and dance. You will see how different languages and customs make up one rich culture.', 'Ethnological Museum - Explore a former palace of Haile Selassie and discover the clothes, music and customs of Ethiopia''s many peoples.
National Museum - Stand before the famous Lucy exhibit, one of the best-known human ancestors. Your guide brings millions of years of history to life.
Traditional lunch - Share injera and colorful dishes from one plate, the Ethiopian way of eating together.
Music and dance - Clap along to traditional songs and energetic shoulder dancing. You may even be invited to join!', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/ethiopia-culture.jpg', 5),
  ('lake-tana', 'Lake Tana Adventure', 180, 'Multi Day', 'nature', 'Adventure', 'Discover Lake Tana, historic island monasteries, beautiful landscapes and fascinating local traditions.', 'Cross calm water to forest monasteries with bright paintings, then visit the Blue Nile Falls. Two days of nature and history.', 'Day 1: Zege Peninsula - Glide across Lake Tana to forest monasteries. Inside, bright paintings tell old religious stories.
Day 2: Blue Nile Falls - Walk through green countryside to the famous falls. The water changes with the season.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/lake-tana.jpg', 6),
  ('simien', 'Simien Mountains Adventure', 250, 'Multi Day', 'nature', 'Adventure', 'Trek through dramatic mountain landscapes, meet local communities and discover the unique wildlife of northern Ethiopia.', 'Hike through dramatic highlands, look for gelada monkeys and stand above deep valleys. Three days for travelers who love nature and fresh air.', 'Day 1: Gondar to Sankaber - Leave historic Gondar and climb into dramatic mountains, with wide valleys opening before you.
Day 2: Hike to Geech - Walk across the highlands and watch for gelada monkeys, found only in Ethiopia''s highlands.
Day 3: Imet Gogo - Stand on a high rocky point with breathtaking views of peaks and deep valleys before returning.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/simien.jpg?v=2', 7),
  ('food', 'Addis Food Discovery', 40, '4 Hours', 'food', 'Food', 'Taste authentic Ethiopian dishes, discover local restaurants and learn how traditional meals are prepared.', 'Follow the flavors from market spices to fresh injera and rich stews. Vegetarian choices are easy to enjoy, and coffee completes the journey.', 'Market visit - Discover teff, berbere and other ingredients that give Ethiopian food its special taste.
Injera tasting - Try the soft, slightly sour flatbread made from teff, and learn how it is prepared.
Local lunch - Enjoy a variety of stews and vegetables at a spot loved by local people.
Coffee ceremony - Relax as beans are roasted and brewed in a traditional clay pot, with incense in the air.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/food-tour.jpg', 8),
  ('lalibela', 'Lalibela Heritage Journey', 320, '3 Days', 'culture', 'Heritage', 'Explore the extraordinary rock-hewn churches of Lalibela and discover one of Ethiopia''s greatest historical treasures.', 'Explore churches carved into solid rock that are still places of worship today. Three days of history, faith and mountain views.', 'Day 1: Northern churches - Walk through narrow passages to churches carved down into solid rock centuries ago.
Day 2: St. George - See the famous cross-shaped church of St. George and explore the southeastern group of churches.
Day 3: Asheten Mariam - Climb to a mountain monastery and enjoy peaceful prayers, old treasures and huge views.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/lalibela.jpg', 9),
  ('mercato', 'Mercato & Local Life', 35, '4 Hours', 'city', 'Local Life', 'Explore one of Africa''s largest open-air markets, meet local traders and experience everyday Addis Ababa.', 'Walk through one of Africa''s largest open-air markets with a guide. Discover spices, crafts and clever recycling workshops full of energy and color.', 'Spice market - Follow your senses through piles of red berbere and fragrant spices at one of Africa''s largest markets.
Recycling area - Watch skilled hands turn old metal and other items into useful things.
Craft stalls - Meet traders and makers, and look for a souvenir with a story.
Coffee break - Rest your feet and enjoy a fresh cup while the busy market moves around you.', 'Professional local guide
Private transportation
Hotel pickup and drop-off
Bottled drinking water
Coffee experience', 'Personal shopping
Personal expenses
Lunch unless specified
International flights', 'images/mercato.jpg', 10)
) as current_tours
where not exists (select 1 from public.tours);

-- LAST STEP: put your admin email between the quotes below
insert into public.admins (user_id)
select id from auth.users where lower(email) = lower('PUT-YOUR-EMAIL-HERE')
on conflict do nothing;

select case
  when exists (select 1 from public.admins) then 'Done. You are the admin.'
  else 'No admin yet: add your user first, check the email at the bottom, and run again.'
end as result;
