-- ═══════════════════════════════════════════════════════════════
-- AFTER MIDNIGHT · 0004 · 증거 이미지 (EP.02~)
-- 0003 다음에 SQL Editor 에서 한 번 실행하세요.
--
--  episode_assets      : 🔒 증거 이미지 원본(data URL). 클라이언트 직접 접근 불가
--  get_evidence_image  : 내 화면(player_views)에 그 증거 카드가 있을 때만 이미지를 돌려줌
--                        → 아직 찾지 못한 증거의 그림은 절대 내려가지 않습니다.
-- 이미지는 npm run sync:episodes (업로드 bat) 가 scenarios/<에피소드>/images/ 에서 올립니다.
-- ═══════════════════════════════════════════════════════════════

create table if not exists public.episode_assets (
  episode_id  text not null,
  key         text not null,
  mime        text not null,
  data        text not null,
  updated_at  timestamptz not null default now(),
  primary key (episode_id, key)
);
alter table public.episode_assets enable row level security;
revoke all on public.episode_assets from anon, authenticated;

create or replace function public.get_evidence_image(p_room uuid, p_evidence text)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  v_view jsonb;
  v_key  text;
  v_ep   text;
  v_data text;
begin
  select view into v_view from player_views where room_id = p_room and user_id = auth.uid();
  if v_view is null then raise exception 'NOT_MEMBER'; end if;

  -- 내 수첩·공동 보드·기록철에 있는 카드만
  select c->>'image' into v_key
    from jsonb_array_elements(
      coalesce(v_view->'notebook', '[]'::jsonb) || coalesce(v_view->'board', '[]'::jsonb) || coalesce(v_view->'archive', '[]'::jsonb)
    ) as c
   where c->>'id' = p_evidence and c ? 'image'
   limit 1;
  if v_key is null then raise exception 'NO_EVIDENCE'; end if;

  select episode_id into v_ep from rooms where id = p_room;
  select data into v_data from episode_assets where episode_id = v_ep and key = v_key;
  return v_data; -- 아직 업로드 전이면 null → 화면은 글 설명만 표시
end;
$$;

revoke all on function public.get_evidence_image(uuid, text) from public, anon;
grant execute on function public.get_evidence_image(uuid, text) to authenticated;
