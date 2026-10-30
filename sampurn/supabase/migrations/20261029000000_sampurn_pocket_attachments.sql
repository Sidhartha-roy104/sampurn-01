-- Migration: Add Pocket Attachments (Images & PDFs) support
-- Allows uploading, syncing across devices, and downloading files attached to daily notes.

-- 1. Create note_attachments table
create table if not exists public.note_attachments (
  id uuid primary key default gen_random_uuid(),
  "userId" uuid not null references auth.users(id) on delete cascade,
  note_date date not null,
  file_name text not null,
  file_path text not null,
  file_size integer not null default 0,
  file_type text not null default 'application/octet-stream',
  created_at timestamptz not null default now()
);

-- Index for fast user + date queries
create index if not exists note_attachments_user_date_idx 
  on public.note_attachments ("userId", note_date);

-- Enable Row Level Security (RLS)
alter table public.note_attachments enable row level security;

-- 2. RLS Policies for note_attachments table
create policy "Users can view own attachments"
  on public.note_attachments
  for select
  to authenticated
  using ("userId" = (select auth.uid()));

create policy "Users can insert own attachments"
  on public.note_attachments
  for insert
  to authenticated
  with check ("userId" = (select auth.uid()));

create policy "Users can delete own attachments"
  on public.note_attachments
  for delete
  to authenticated
  using ("userId" = (select auth.uid()));

-- 3. Storage Bucket & Policies for 'pocket_files'
-- Create private storage bucket if not already present
insert into storage.buckets (id, name, public)
values ('pocket_files', 'pocket_files', false)
on conflict (id) do nothing;

-- Ensure storage RLS policies for user folder isolation (folder name = user id)
create policy "Users can view own pocket files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'pocket_files' 
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy "Users can upload own pocket files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'pocket_files' 
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy "Users can delete own pocket files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'pocket_files' 
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
