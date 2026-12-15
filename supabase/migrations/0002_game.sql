-- ═══════════════════════════════════════════════════════════════
-- AFTER MIDNIGHT · 0002 · 게임 상태 + 플레이어별 뷰 + 채팅 (2단계)
-- 0001 다음에 SQL Editor 에서 실행하세요.
--
--  game_states  : 🔒 전체 게임 상태. 클라이언트 접근 불가. Edge Function(service role)만 읽고 씀
--  player_views : 플레이어 한 명에게 보여도 되는 정보. 본인 행만 읽기 가능 → Realtime 으로 수신
--  chat_messages: 방 채팅. 멤버만 읽기/쓰기
-- ═══════════════════════════════════════════════════════════════

create table if not exists public.game_states (
  room_id     uuid primary key references public.rooms(id) on delete cascade,
  state       jsonb not null,
  rev         int not null default 0,          -- 동시 행동 충돌 방지(낙관적 잠금)
  updated_at  timestamptz not null default now()
);
alter table public.game_states enable row level security;
revoke all on public.game_states from anon, authenticated;

create table if not exists public.player_views (
  room_id     uuid not null references public.rooms(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  view        jsonb not null,
  rev         int not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (room_id, user_id)
);
alter table public.player_views enable row level security;
revoke all on public.player_views from anon, authenticated;
grant select on public.player_views to authenticated;
drop policy if exists player_views_own on public.player_views;
create policy player_views_own on public.player_views for select to authenticated
  using (user_id = auth.uid());

create table if not exists public.chat_messages (
  id          bigint generated always as identity primary key,
  room_id     uuid not null references public.rooms(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 300),
  created_at  timestamptz not null default now()
);
create index if not exists chat_room_idx on public.chat_messages(room_id, id);
alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to authenticated;
grant insert (room_id, body) on public.chat_messages to authenticated;
drop policy if exists chat_select on public.chat_messages;
create policy chat_select on public.chat_messages for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists chat_insert on public.chat_messages;
create policy chat_insert on public.chat_messages for insert to authenticated
  with check (user_id = auth.uid() and public.is_room_member(room_id));

-- Realtime
do $$ begin
  alter publication supabase_realtime add table public.player_views, public.chat_messages;
exception when duplicate_object then null; end $$;

-- 무료 요금제 정리: 방이 지워지면 상태·뷰·채팅도 함께 삭제(on delete cascade)
