-- ═══════════════════════════════════════════════════════════════
-- AFTER MIDNIGHT · 0003 · 응답 속도 개선 (왕복 횟수 줄이기)
-- 0001, 0002 다음에 SQL Editor 에서 실행하세요. 기존 데이터·규칙은 그대로입니다.
--
--  load_game : 방 + 플레이어 + 게임 상태 + 에피소드 버전을 "한 번에" 읽음  (기존 3~4회 → 1회)
--  save_game : 상태 저장(rev 검사) + 두 사람 뷰 저장 + 방 갱신을 "한 트랜잭션"으로  (기존 3~4회 → 1회)
--              → 동시 행동 충돌 방지(rev)는 그대로, 뷰가 상태보다 늦게/거꾸로 저장되는 경합도 사라짐
--  두 함수 모두 service_role(Edge Function)만 실행 가능. 브라우저(anon/authenticated)는 호출 불가.
-- ═══════════════════════════════════════════════════════════════

create or replace function public.load_game(p_room uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'status', r.status,
    'episodeId', r.episode_id,
    'episodeVersion', (select e.version from episodes e where e.id = r.episode_id and e.published),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('userId', p.user_id, 'seat', p.seat, 'name', p.name))
      from room_players p where p.room_id = r.id), '[]'::jsonb),
    'state', g.state,
    'rev', g.rev
  )
  from rooms r
  left join game_states g on g.room_id = r.id
  where r.id = p_room;
$$;

-- p_prev_rev = -1 이면 최초 생성(이미 있으면 false), 아니면 rev 가 같을 때만 갱신
-- p_views = [{ "userId": "...", "view": {...} }, ...]
create or replace function public.save_game(
  p_room uuid, p_prev_rev int, p_state jsonb, p_views jsonb, p_finish boolean default false
)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_rev int;
  v_now timestamptz := now();
begin
  if p_prev_rev < 0 then
    insert into game_states (room_id, state, rev, updated_at) values (p_room, p_state, 0, v_now)
      on conflict (room_id) do nothing;
    if not found then return false; end if;
    v_rev := 0;
  else
    update game_states set state = p_state, rev = rev + 1, updated_at = v_now
     where room_id = p_room and rev = p_prev_rev
     returning rev into v_rev;
    if v_rev is null then return false; end if;
  end if;

  insert into player_views (room_id, user_id, view, rev, updated_at)
  select p_room, (v->>'userId')::uuid, v->'view', v_rev, v_now
    from jsonb_array_elements(p_views) v
  on conflict (room_id, user_id) do update
    set view = excluded.view, rev = excluded.rev, updated_at = excluded.updated_at
    where player_views.rev <= excluded.rev;          -- 더 새 뷰를 옛 뷰로 덮지 않음

  update rooms
     set updated_at = v_now,
         status = case when p_finish then 'finished' else status end
   where id = p_room;
  return true;
end $$;

revoke execute on function public.load_game(uuid) from public, anon, authenticated;
revoke execute on function public.save_game(uuid, int, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.load_game(uuid) to service_role;
grant execute on function public.save_game(uuid, int, jsonb, jsonb, boolean) to service_role;
