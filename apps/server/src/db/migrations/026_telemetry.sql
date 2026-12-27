-- 026 官网与 App 使用统计（埋点）
--
-- 原则：
--   1 只记录事件类型、匿名标识、平台、时长与枚举属性，绝不存任务标题/备注/输入原文。
--   2 客户端无直接读写权限，统一经服务端 /api/events 校验后写入。
--   3 删除账号时按 user_id 解除关联（保留聚合计数，个人标识不再可关联）。

create table if not exists public.app_events (
  id           bigserial primary key,
  anon_id      text not null,
  user_id      uuid references public.profiles(id) on delete set null,
  platform     text not null check (platform in ('web', 'mac', 'win', 'android', 'ios')),
  event        text not null,
  props        jsonb not null default '{}'::jsonb,
  app_version  text,
  session_sec  integer,
  created_at   timestamptz not null default now()
);

create index if not exists app_events_created_at_idx on public.app_events (created_at desc);
create index if not exists app_events_event_created_idx on public.app_events (event, created_at desc);
create index if not exists app_events_user_idx on public.app_events (user_id) where user_id is not null;
create index if not exists app_events_anon_idx on public.app_events (anon_id);

alter table public.app_events enable row level security;

-- 不向 anon / authenticated 开放任何策略：客户端只能走服务端受控接口。

-- ---------------------------------------------------------------- 试用到期只读（服务端 RLS 兜底）
-- 客户端已有 assertWritable 门禁；这里在数据库层再收一道，防止离线缓存或绕过客户端直写。
-- 仅收紧 authenticated 直连策略；服务端 definer 函数（删除账号/运维）不受影响，
-- 保证到期用户仍可删除账号与导出数据。

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    is_space_member(space_id) and created_by = auth.uid()
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  );

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (is_space_member(space_id))
  with check (
    is_space_member(space_id)
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  );

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using (
    is_space_member(space_id)
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  );

drop policy if exists lists_insert on public.lists;
create policy lists_insert on public.lists
  for insert to authenticated
  with check (
    is_space_member(space_id) and owner_id = auth.uid()
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  );

drop policy if exists lists_update on public.lists;
create policy lists_update on public.lists
  for update to authenticated
  using (
    owner_id = auth.uid() or is_space_admin(space_id)
    or exists (
      select 1 from list_members
      where list_id = lists.id and user_id = auth.uid() and role = 'editor'
    )
  )
  with check (coalesce((public.tf_entitlement()->>'active')::boolean, false));

drop policy if exists lists_delete on public.lists;
create policy lists_delete on public.lists
  for delete to authenticated
  using (
    (owner_id = auth.uid() or is_space_admin(space_id))
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  );

drop policy if exists tags_write on public.tags;
drop policy if exists tags_insert on public.tags;
drop policy if exists tags_update on public.tags;
drop policy if exists tags_delete on public.tags;
create policy tags_insert on public.tags
  for insert to authenticated
  with check (
    is_space_member(space_id)
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  );
create policy tags_update on public.tags
  for update to authenticated
  using (
    is_space_member(space_id)
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  )
  with check (
    is_space_member(space_id)
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  );
create policy tags_delete on public.tags
  for delete to authenticated
  using (
    is_space_member(space_id)
    and coalesce((public.tf_entitlement()->>'active')::boolean, false)
  );

-- 到期的只读用户仍应能登录查看与导出，不应在设备注册时被拒。
-- 覆盖 014 的 tf_register_device：保留设备数限制，移除 active 门禁。
create or replace function public.tf_register_device(
  p_device_id text,
  p_label text default null,
  p_platform text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ent jsonb;
  v_used int;
  v_limit int;
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '42501';
  end if;
  if p_device_id is null or length(p_device_id) < 6 then
    raise exception 'device_id 不合法' using errcode = '22023';
  end if;

  v_ent := tf_entitlement();
  v_limit := (v_ent->>'device_limit')::int;
  select count(*) into v_used from billing_devices where user_id = v_uid;

  if not exists (select 1 from billing_devices where user_id = v_uid and device_id = p_device_id) then
    if v_used >= v_limit then
      raise exception '设备数已达上限（%）台，请先在设置里移除设备', v_limit using errcode = '40201';
    end if;
    insert into billing_devices (user_id, device_id, label, platform)
    values (v_uid, p_device_id, p_label, p_platform);
  else
    update billing_devices
       set last_seen_at = now(), label = coalesce(p_label, label)
     where user_id = v_uid and device_id = p_device_id;
  end if;

  return tf_entitlement();
end;
$$;
