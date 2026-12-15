-- ═══════════════════════════════════════════════════════════════
-- AFTER MIDNIGHT · 0001 · 에피소드 저장소 + 방/대기실 (1단계)
-- Supabase 대시보드 > SQL Editor 에 붙여넣어 실행하거나 `supabase db push`
--
-- 보안 원칙
--  1. 클라이언트는 테이블에 직접 쓰지 않는다. 모든 쓰기는 아래 RPC 함수로만.
--  2. episodes.data(정답 포함)는 RLS 정책이 없어 anon/authenticated 가 읽을 수 없다.
--     로비 목록은 list_episodes() 가 meta 컬럼만 돌려준다.
--  3. 사용자는 익명 로그인(auth.uid())으로 식별 → 새로고침/재접속해도 같은 플레이어.
-- ═══════════════════════════════════════════════════════════════

-- ── 에피소드 ─────────────────────────────────────────────
create table if not exists public.episodes (
  id          text primary key,
  version     int  not null default 1,
  meta        jsonb not null,               -- 공개 메타
  data        jsonb not null,               -- 🔒 전체 시나리오(정답 포함)
  published   boolean not null default true,
  updated_at  timestamptz not null default now()
);
alter table public.episodes enable row level security;
-- 정책 없음 = 클라이언트 접근 불가 (service_role 만 가능)
revoke all on public.episodes from anon, authenticated;

create or replace function public.list_episodes()
returns setof jsonb
language sql stable security definer set search_path = public
as $$
  select meta from episodes where published order by id;
$$;

-- ── 방 ──────────────────────────────────────────────────
create table if not exists public.rooms (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  host_id     uuid not null references auth.users(id) on delete cascade,
  episode_id  text not null references public.episodes(id),
  status      text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.room_players (
  room_id     uuid not null references public.rooms(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  seat        text not null check (seat in ('p1', 'p2')),
  name        text not null check (char_length(name) between 1 and 10),
  appearance  jsonb not null,
  ready       boolean not null default false,
  joined_at   timestamptz not null default now(),
  primary key (room_id, user_id),
  unique (room_id, seat)
);
create index if not exists room_players_user_idx on public.room_players(user_id);

alter table public.rooms enable row level security;
alter table public.room_players enable row level security;

-- RLS 재귀를 피하기 위한 헬퍼
create or replace function public.is_room_member(p_room uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from room_players where room_id = p_room and user_id = auth.uid());
$$;

drop policy if exists rooms_select on public.rooms;
create policy rooms_select on public.rooms for select to authenticated
  using (public.is_room_member(id));

drop policy if exists room_players_select on public.room_players;
create policy room_players_select on public.room_players for select to authenticated
  using (public.is_room_member(room_id));
-- insert/update/delete 정책 없음 → RPC 로만 변경
-- SELECT 권한은 Realtime(postgres_changes) 수신에 필요. 실제로 보이는 행은 위 RLS 정책이 제한.
revoke all on public.rooms, public.room_players from anon, authenticated;
grant select on public.rooms, public.room_players to authenticated;

-- ── 내부 유틸 ───────────────────────────────────────────
create or replace function public._room_json(p_room uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', r.id, 'code', r.code, 'hostId', r.host_id, 'episodeId', r.episode_id, 'status', r.status,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', p.user_id, 'seat', p.seat, 'name', p.name, 'appearance', p.appearance, 'ready', p.ready
      ) order by p.seat)
      from room_players p where p.room_id = r.id), '[]'::jsonb)
  )
  from rooms r where r.id = p_room;
$$;

create or replace function public._check_profile(p_name text, p_appearance jsonb)
returns void language plpgsql immutable as $$
begin
  if p_name is null or char_length(btrim(p_name)) not between 1 and 10 then
    raise exception 'INVALID_NAME';
  end if;
  if p_appearance is null or jsonb_typeof(p_appearance) <> 'object' or octet_length(p_appearance::text) > 400 then
    raise exception 'INVALID_APPEARANCE';
  end if;
end $$;

-- ── RPC: 방 만들기 ─────────────────────────────────────
create or replace function public.create_room(p_episode text, p_name text, p_appearance jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_room uuid;
  v_alpha constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 헷갈리는 0/O/1/I 제외
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  perform _check_profile(p_name, p_appearance);
  if not exists (select 1 from episodes where id = p_episode and published) then
    raise exception 'EPISODE_NOT_FOUND';
  end if;

  -- 무료 요금제 보호: 한 사용자가 동시에 대기 중인 방은 1개만 유지
  delete from rooms where host_id = v_uid and status = 'lobby';

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1);
    end loop;
    exit when not exists (select 1 from rooms where code = v_code);
  end loop;

  insert into rooms (code, host_id, episode_id) values (v_code, v_uid, p_episode) returning id into v_room;
  insert into room_players (room_id, user_id, seat, name, appearance)
    values (v_room, v_uid, 'p1', btrim(p_name), p_appearance);
  return _room_json(v_room);
end $$;

-- ── RPC: 방 참가 (이미 멤버면 재접속으로 처리) ─────────
create or replace function public.join_room(p_code text, p_name text, p_appearance jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room rooms%rowtype;
  v_seat text;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into v_room from rooms where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;

  if exists (select 1 from room_players where room_id = v_room.id and user_id = v_uid) then
    return _room_json(v_room.id); -- 재접속
  end if;
  if v_room.status <> 'lobby' then raise exception 'ROOM_IN_PROGRESS'; end if;
  perform _check_profile(p_name, p_appearance);

  select s into v_seat from unnest(array['p1', 'p2']) s
   where s not in (select seat from room_players where room_id = v_room.id) limit 1;
  if v_seat is null then raise exception 'ROOM_FULL'; end if;

  insert into room_players (room_id, user_id, seat, name, appearance)
    values (v_room.id, v_uid, v_seat, btrim(p_name), p_appearance);
  update rooms set updated_at = now() where id = v_room.id;
  return _room_json(v_room.id);
end $$;

-- ── RPC: 방 정보 ───────────────────────────────────────
create or replace function public.get_room(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v_room uuid;
begin
  select r.id into v_room from rooms r
    join room_players p on p.room_id = r.id and p.user_id = auth.uid()
   where r.code = upper(btrim(p_code));
  if v_room is null then raise exception 'ROOM_NOT_FOUND'; end if;
  return _room_json(v_room);
end $$;

-- ── RPC: 내 캐릭터/준비 상태 변경 ─────────────────────
create or replace function public.update_me(p_room uuid, p_name text, p_appearance jsonb, p_ready boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform _check_profile(p_name, p_appearance);
  update room_players
     set name = btrim(p_name), appearance = p_appearance, ready = p_ready
   where room_id = p_room and user_id = auth.uid()
     and exists (select 1 from rooms where id = p_room and status = 'lobby');
  if not found then raise exception 'NOT_IN_LOBBY'; end if;
end $$;

-- ── RPC: 게임 시작 (방장, 2인 모두 준비) ──────────────
create or replace function public.start_game(p_room uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_count int; v_ready int;
begin
  if not exists (select 1 from rooms where id = p_room and host_id = auth.uid() and status = 'lobby') then
    raise exception 'NOT_HOST';
  end if;
  select count(*), count(*) filter (where ready) into v_count, v_ready from room_players where room_id = p_room;
  if v_count < 2 then raise exception 'NEED_TWO_PLAYERS'; end if;
  if v_ready < 2 then raise exception 'NOT_READY'; end if;
  update rooms set status = 'playing', updated_at = now() where id = p_room;
  -- 2단계: 여기서 game_states / player_states 를 초기화합니다.
end $$;

-- ── RPC: 방 나가기 ─────────────────────────────────────
create or replace function public.leave_room(p_room uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_other uuid;
begin
  -- 게임 중에는 자리를 유지(재접속 가능). 대기실에서만 실제로 나감.
  if not exists (select 1 from rooms where id = p_room and status = 'lobby') then return; end if;
  delete from room_players where room_id = p_room and user_id = auth.uid();
  select user_id into v_other from room_players where room_id = p_room limit 1;
  if v_other is null then
    delete from rooms where id = p_room;
  else
    -- 방장이 나가면 남은 사람이 방장 + p1
    update rooms set host_id = v_other, updated_at = now() where id = p_room and host_id = auth.uid();
    update room_players set seat = 'p1', ready = false where room_id = p_room and user_id = v_other;
  end if;
end $$;

-- 실행 권한: 로그인(익명 포함) 사용자만
revoke execute on all functions in schema public from anon, public;
grant execute on function public.list_episodes() to anon, authenticated;
grant execute on function public.is_room_member(uuid) to authenticated; -- RLS 정책에서 사용
grant execute on function public.create_room(text, text, jsonb),
                          public.join_room(text, text, jsonb),
                          public.get_room(text),
                          public.update_me(uuid, text, jsonb, boolean),
                          public.start_game(uuid),
                          public.leave_room(uuid) to authenticated;

-- ── Realtime: 방/플레이어 변경 구독 (RLS 적용됨) ──────
alter table public.rooms replica identity full;
alter table public.room_players replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.rooms, public.room_players;
exception when duplicate_object then null; end $$;

-- ── 무료 요금제 정리 작업: 오래된 방 삭제 (pg_cron 사용 가능 시) ──
-- select cron.schedule('am-cleanup', '0 * * * *',
--   $$ delete from public.rooms where updated_at < now() - interval '24 hours' $$);
