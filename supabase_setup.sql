-- Run this once in your Supabase SQL Editor (https://supabase.com/dashboard -> SQL Editor)

create table if not exists public.reviews (
  id uuid default gen_random_uuid() primary key,
  book_id text not null,
  user_id uuid references auth.users(id) on delete cascade not null,
  author_name text not null,
  rating integer not null check (rating >= 1 and rating <= 5),
  comment text not null,
  created_at timestamptz default now() not null
);

alter table public.reviews enable row level security;

-- Anyone visiting KnowledgeVault can read ratings and reviews
create policy "Public can read reviews"
  on public.reviews for select
  using (true);

-- Signed-in readers can post their own reviews
create policy "Authenticated users can insert own reviews"
  on public.reviews for insert
  to authenticated
  with check (auth.uid() = user_id);
