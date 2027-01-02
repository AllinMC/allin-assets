import { useState } from 'react'
import { Button, Input } from '@allin-assets/ui'
import { UserPlus, Trash2, Search, Check, Minus } from 'lucide-react'
import type { AdminMember, Role } from '@allin-assets/protocol'
import { Modal, ErrorLine, useWrite } from './console'
import { UserPicker } from './user-picker'

const roleNames: Record<Role, string> = {
  owner: '所有者',
  admin: '管理员',
  reviewer: '评审人',
  artist: '美术',
}
const permissions: Record<string, string> = {
  'org.settings': '组织设置',
  'member.manage': '成员管理',
  'repo.create': '创建仓库',
  'repo.read': '读取',
  'repo.write': '写入',
  'submission.review': '审批',
  'lock.force': '强制解锁',
}
export type RoleInfo = { role: Role; permissions: string[] }
type Props = { members: AdminMember[]; roles: RoleInfo[]; slug: string }
type Edit = { kind: 'add' } | { kind: 'remove' | 'edit'; member: AdminMember }
function MemberDialog({
  members,
  roles,
  slug,
  edit,
  close,
}: Props & { edit: Edit; close: () => void }) {
  const { save, error, busy } = useWrite()
  const current = edit.kind === 'add' ? null : edit.member
  const [role, setRole] = useState<Role>(current?.role ?? 'artist')
  const [invalid, setInvalid] = useState('')
  const remove = edit.kind === 'remove'
  const title = remove ? '移除成员' : current ? '修改角色' : '添加成员'
  return (
    <Modal
      title={title}
      close={close}
      busy={busy}
      description={
        '当前组织 /' +
        slug +
        ' · ' +
        (current
          ? current.displayName + '（' + current.userId.slice(-6) + '）'
          : '选择已注册的账号')
      }
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const userId = current?.userId ?? new FormData(e.currentTarget).get('user')
          if (!userId) {
            setInvalid('请选择用户')
            return
          }
          setInvalid('')
          const path = '/orgs/' + slug + '/members'
          void save(
            current ? path + '/' + userId : path,
            remove ? 'DELETE' : current ? 'PATCH' : 'POST',
            remove ? undefined : current ? { role } : { role, userId },
            remove ? '已移除成员' : current ? '角色已更新' : '已添加成员',
            close,
          )
        }}
      >
        {!current && <UserPicker label="查找用户" exclude={members.map((m) => m.userId)} />}
        {remove ? (
          <p className="warning">
            移除后此账号将失去该组织内全部仓库的访问权限。其他组织的成员关系保持不变。
          </p>
        ) : (
          <>
            <label>
              组织角色
              <select
                aria-label="组织角色"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {roles.map((r) => (
                  <option value={r.role} key={r.role}>
                    {roleNames[r.role]}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint">
              权限范围包含组织内全部仓库。
              {roles
                .find((r) => r.role === role)
                ?.permissions.map((key) => permissions[key])
                .join('、')}
              。
            </p>
          </>
        )}
        <ErrorLine message={invalid || error} />
        <div className="actions">
          <Button type="button" variant="outline" onClick={close} disabled={busy}>
            取消
          </Button>
          <Button
            variant={remove ? 'destructive' : 'default'}
            disabled={busy || (!remove && role === current?.role)}
          >
            {remove ? '确认移除' : '确认保存'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function Members(props: Props) {
  const { members, roles } = props
  const [edit, setEdit] = useState<Edit>()
  const [q, setQ] = useState('')
  const visible = members.filter((m) =>
    (m.displayName + ' ' + m.userId + ' ' + roleNames[m.role])
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  )
  const onlyOne = members.filter((m) => m.role === 'owner').length === 1
  return (
    <div className="stack">
      <section className="panel">
        <div className="toolbar">
          <label className="search">
            <Search size={15} />
            <Input
              type="search"
              aria-label="搜索成员"
              placeholder="搜索名称、角色或标识"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <Button onClick={() => setEdit({ kind: 'add' })}>
            <UserPlus />
            添加成员
          </Button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>成员</th>
                <th>组织角色</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((m) => {
                const locked = onlyOne && m.role === 'owner'
                return (
                  <tr key={m.userId}>
                    <td>
                      <div className="identity">
                        <span className="avatar">{m.displayName[0]}</span>
                        <div>
                          <b>{m.displayName}</b>
                          <small>
                            {m.emailHint} · {m.userId.slice(-6)}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={'pill ' + m.role}>{roleNames[m.role]}</span>
                    </td>
                    <td>
                      {locked ? (
                        <small>唯一所有者</small>
                      ) : (
                        <div className="inline">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEdit({ kind: 'edit', member: m })}
                          >
                            修改角色
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={'移除 ' + m.displayName}
                            title="移除成员"
                            onClick={() => setEdit({ kind: 'remove', member: m })}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!visible.length && <div className="empty">没有匹配的成员</div>}
      </section>
      <section className="panel">
        <div className="toolbar">
          <h2>角色权限</h2>
          <small>以下权限适用于组织内所有仓库</small>
        </div>
        <div className="table-wrap">
          <table className="role-table">
            <thead>
              <tr>
                <th>角色</th>
                {Object.entries(permissions).map(([key, label]) => (
                  <th key={key}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.role}>
                  <td>{roleNames[r.role]}</td>
                  {Object.keys(permissions).map((p) => (
                    <td key={p}>
                      {r.permissions.includes(p) ? (
                        <Check aria-label="允许" size={15} />
                      ) : (
                        <Minus size={14} aria-label="不允许" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="foot">
          仅所有者和平台管理员可以指派或调整所有者。移除或降级唯一所有者前，请先指定另一人。
        </p>
      </section>
      {edit && <MemberDialog {...props} edit={edit} close={() => setEdit(undefined)} />}
    </div>
  )
}
