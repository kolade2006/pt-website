-- =========================================================
-- PRAISE TABERNACLE - CONTENT MANAGEMENT SCHEMA (Supabase)
-- =========================================================
-- Run this whole file in the Supabase SQL editor.
--
-- Security model:
--   * Row Level Security is enabled on every table.
--   * No policies are created, so anon and authenticated roles cannot read
--     or write anything directly.
--   * The Vercel functions use the service_role key, which bypasses RLS.
--   * The public website never talks to Supabase directly. It reads
--     /api/content, which only ever selects published rows.
--
-- Safe to re-run: tables use IF NOT EXISTS and policies are dropped first.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

-- ---------------------------------------------------------
-- Contact form messages
-- ---------------------------------------------------------
-- Used by api/contact.js when SUPABASE_URL and the service-role key are set.
-- Email delivery can still work without this table.

create table if not exists public.contact_messages (
    id uuid primary key default gen_random_uuid(),
    full_name text not null,
    email text not null,
    phone text,
    subject text not null,
    message text not null,
    status text not null default 'unread'
        check (status in ('unread', 'read', 'archived')),
    source text not null default 'website',
    created_at timestamptz not null default now()
);

comment on table public.contact_messages is
    'Messages submitted through the Praise Tabernacle website contact form.';

-- ---------------------------------------------------------
-- Church information (one row only)
-- ---------------------------------------------------------

create table if not exists public.site_settings (
    id integer primary key default 1 check (id = 1),
    church_name text not null default 'Praise Tabernacle',
    tagline text default '',
    address_line1 text default '',
    address_line2 text default '',
    phone text default '',
    whatsapp text default '',
    email text default '',
    office_hours text default '',
    about_intro text default '',
    about_history text default '',
    vision text default '',
    mission text default '',
    scripture_verse text default '',
    scripture_reference text default '',
    logo_url text default '',
    giving_note text default '',
    youtube_url text default '',
    instagram_url text default '',
    facebook_url text default '',
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- Pastors
-- ---------------------------------------------------------

create table if not exists public.pastors (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    role text default '',
    photo_url text default '',
    bio text default '',
    sort_order integer not null default 0,
    status text not null default 'published'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- Service schedules
-- ---------------------------------------------------------

create table if not exists public.services (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    category text not null default 'sunday'
        check (category in ('sunday', 'weekday', 'special')),
    day_label text default '',
    time_label text default '',
    description text default '',
    note text default '',
    sort_order integer not null default 0,
    status text not null default 'published'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- Events
-- ---------------------------------------------------------

create table if not exists public.events (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    description text default '',
    starts_at timestamptz,
    ends_at timestamptz,
    all_day boolean not null default false,
    venue text default '',
    poster_url text default '',
    is_featured boolean not null default false,
    sort_order integer not null default 0,
    status text not null default 'draft'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- Events may be all-day (a date with no published time).
alter table public.events add column if not exists all_day boolean not null default false;

-- ---------------------------------------------------------
-- Homepage carousel
-- ---------------------------------------------------------
create table if not exists public.carousel_slides (
    id uuid primary key default gen_random_uuid(),
    title text default '',
    subtitle text default '',
    image_url text not null,
    alt_text text default '',
    cta_label text default '',
    cta_url text default '',
    sort_order integer not null default 0,
    status text not null default 'draft'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- Carousel slides carry their own alt text for screen readers.
alter table public.carousel_slides add column if not exists alt_text text default '';

-- ---------------------------------------------------------
-- Sermons and media
-- ---------------------------------------------------------

create table if not exists public.media (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    description text default '',
    youtube_url text default '',
    youtube_id text default '',
    thumbnail_url text default '',
    category text default 'service',
    published_on date,
    sort_order integer not null default 0,
    status text not null default 'draft'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------

create table if not exists public.announcements (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    body text default '',
    starts_at timestamptz,
    expires_at timestamptz,
    is_pinned boolean not null default false,
    sort_order integer not null default 0,
    status text not null default 'draft'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- FAQs
-- ---------------------------------------------------------

create table if not exists public.faq_categories (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    sort_order integer not null default 0,
    status text not null default 'published'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

create table if not exists public.faqs (
    id uuid primary key default gen_random_uuid(),
    question text not null,
    answer text not null,
    category_id uuid references public.faq_categories (id) on delete set null,
    sort_order integer not null default 0,
    status text not null default 'published'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- Gallery
-- ---------------------------------------------------------

create table if not exists public.gallery_images (
    id uuid primary key default gen_random_uuid(),
    image_url text not null,
    caption text default '',
    category text default 'church-life',
    taken_on date,
    sort_order integer not null default 0,
    status text not null default 'draft'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- Giving
-- ---------------------------------------------------------

create table if not exists public.giving_accounts (
    id uuid primary key default gen_random_uuid(),
    purpose text not null,
    bank_name text not null,
    account_name text not null,
    account_number text not null,
    sort_order integer not null default 0,
    status text not null default 'draft'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- House fellowships
-- ---------------------------------------------------------

create table if not exists public.house_fellowships (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    address text default '',
    leader text default '',
    phone text default '',
    is_online boolean not null default false,
    notes text default '',
    sort_order integer not null default 0,
    status text not null default 'published'
        check (status in ('draft', 'published', 'archived')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    updated_by uuid
);

-- ---------------------------------------------------------
-- Administrators and sessions
-- ---------------------------------------------------------

create table if not exists public.admin_users (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    name text not null default '',
    role text not null default 'editor'
        check (role in ('owner', 'editor')),
    password_hash text not null,
    password_salt text not null,
    must_change_password boolean not null default false,
    is_active boolean not null default true,
    failed_attempts integer not null default 0,
    locked_until timestamptz,
    last_login_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.admin_sessions (
    id uuid primary key default gen_random_uuid(),
    admin_id uuid not null references public.admin_users (id) on delete cascade,
    token_hash text not null unique,
    csrf_token text default '',
    ip text default '',
    user_agent text default '',
    created_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    expires_at timestamptz not null,
    revoked_at timestamptz
);

-- Older copies of this schema did not carry a CSRF token on the session.
alter table public.admin_sessions add column if not exists csrf_token text default '';

-- ---------------------------------------------------------
-- Activity log and rate limiting
-- ---------------------------------------------------------

create table if not exists public.activity_log (
    id bigserial primary key,
    admin_id uuid,
    admin_name text default '',
    action text not null,
    entity text default '',
    entity_id text default '',
    summary text default '',
    ip text default '',
    created_at timestamptz not null default now()
);

create table if not exists public.rate_limits (
    key text primary key,
    count integer not null default 0,
    window_start timestamptz not null default now()
);

-- ---------------------------------------------------------
-- Content version (used for cache invalidation)
-- ---------------------------------------------------------

create table if not exists public.content_version (
    id integer primary key default 1 check (id = 1),
    version bigint not null default 1,
    updated_at timestamptz not null default now()
);

insert into public.content_version (id, version)
values (1, 1)
on conflict (id) do nothing;

-- The church information row always exists so the dashboard has a form.
insert into public.site_settings (id)
values (1)
on conflict (id) do nothing;

-- ---------------------------------------------------------
-- Updated-at triggers
-- ---------------------------------------------------------

do $$
declare
    t text;
begin
    foreach t in array array[
        'site_settings', 'pastors', 'services', 'events', 'carousel_slides',
        'media', 'announcements', 'faq_categories', 'faqs', 'gallery_images',
        'giving_accounts', 'house_fellowships', 'admin_users'
    ]
    loop
        execute format('drop trigger if exists set_updated_at on public.%I', t);
        execute format(
            'create trigger set_updated_at before update on public.%I
             for each row execute function public.set_updated_at()', t
        );
    end loop;
end;
$$;

-- ---------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------

create index if not exists events_status_idx on public.events (status);
create index if not exists events_starts_at_idx on public.events (starts_at);
create index if not exists media_status_idx on public.media (status);
create index if not exists media_published_on_idx on public.media (published_on desc);
create index if not exists announcements_status_idx on public.announcements (status);
create index if not exists faqs_status_idx on public.faqs (status);
create index if not exists faqs_category_idx on public.faqs (category_id);
create index if not exists gallery_status_idx on public.gallery_images (status);
create index if not exists giving_status_idx on public.giving_accounts (status);
create index if not exists fellowships_status_idx on public.house_fellowships (status);
create index if not exists services_status_idx on public.services (status);
create index if not exists slides_status_idx on public.carousel_slides (status);
create index if not exists pastors_status_idx on public.pastors (status);
create index if not exists activity_created_at_idx on public.activity_log (created_at desc);
create index if not exists sessions_admin_idx on public.admin_sessions (admin_id);
create index if not exists sessions_token_idx on public.admin_sessions (token_hash);
create index if not exists contact_messages_created_at_idx on public.contact_messages (created_at desc);
create index if not exists contact_messages_status_idx on public.contact_messages (status);

-- ---------------------------------------------------------
-- Lock everything down
-- ---------------------------------------------------------

do $$
declare
    t text;
begin
    foreach t in array array[
        'site_settings', 'pastors', 'services', 'events', 'carousel_slides',
        'media', 'announcements', 'faq_categories', 'faqs', 'gallery_images',
        'giving_accounts', 'house_fellowships', 'admin_users',
        'admin_sessions', 'activity_log', 'rate_limits', 'content_version',
        'contact_messages'
    ]
    loop
        if to_regclass('public.' || t) is not null then
            execute format('alter table public.%I enable row level security', t);
            execute format('revoke all on table public.%I from anon', t);
            execute format('revoke all on table public.%I from authenticated', t);
            execute format('grant all on table public.%I to service_role', t);
        end if;
    end loop;
end;
$$;

revoke all on sequence public.activity_log_id_seq from anon;
revoke all on sequence public.activity_log_id_seq from authenticated;
grant all on sequence public.activity_log_id_seq to service_role;

-- ---------------------------------------------------------
-- Storage bucket for posters, photos and thumbnails
-- ---------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do update set public = true;

-- Public read for the bucket, writes only through the service role.
drop policy if exists "media public read" on storage.objects;

create policy "media public read"
    on storage.objects for select
    to public
    using (bucket_id = 'media');
