import { useState } from 'react'
import { Button, Input } from '@allin-assets/ui'
import { ArrowLeft, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import type { AdminIdentity, AdminSettings, AuditPage, AdminOrg } from '@allin-assets/protocol'
import { Loading, PageTitle, useData, dateTime } from './console'
import { QuotaForm } from './quota'

export function Settings() {
  const data = useData<AdminSettings>('/settings')
  return (
    <>
      <PageTitle title="平台设置" lead="控制新用户注册与新建组织的初始限制。" />
      {data.data ? (
        <QuotaForm settings={data.data} key={JSON.stringify(data.data)} />
      ) : (
        <Loading error={data.error} retry={data.refetch} />
      )}
    </>
  )
}
export function Administrators() {
  const data = useData<{ items: AdminIdentity[] }>('/admin-users')
  return (
    <>
      <PageTitle title="管理员" lead="平台管理员使用独立账号登录，与组织角色分开管理。" />
      {data.data ? (
        <section className="panel table-wrap">
          <table>
            <thead>
              <tr>
                <th>管理员</th>
                <th>账号标识</th>
                <th>创建时间</th>
              </tr>
            </thead>
            <tbody>
              {data.data.items.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div className="identity">
                      <span className="avatar">{a.displayName[0]}</span>
                      <div>
                        <b>{a.displayName}</b>
                        <small>{a.emailHint}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <code>{a.id}</code>
                  </td>
                  <td>{dateTime(a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <Loading error={data.error} retry={data.refetch} />
      )}
    </>
  )
}

const actions: Record<string, string> = {
  'admin.bootstrap': '管理员引导',
  'admin.login': '管理员登录',
  'admin.logout': '管理员退出',
  'admin.settings.update': '修改平台设置',
  'admin.org.create': '创建组织',
  'admin.org.update': '修改组织设置',
  'admin.member.add': '平台添加成员',
  'admin.member.role': '平台修改角色',
  'admin.member.remove': '平台移除成员',
  'member.add': '组织添加成员',
  'member.role': '组织修改角色',
  'member.remove': '组织移除成员',
  'auth.login': '用户登录',
  'submission.create': '提交审批',
  'submission.approve': '审批通过',
  'submission.reject': '拒绝审批',
  'submission.merge': '合并主线',
  'lock.create': '锁定文件',
  'lock.delete': '解除文件锁',
  'release.publish': '资源发行',
  'release.token.create': '签发构建凭据',
  'release.token.revoke': '撤销构建凭据',
  'product.save': '保存编排',
  'product.archive': '归档成品',
}
export function Audit({ org }: { org?: string }) {
  const orgs = useData<{ items: AdminOrg[] }>('/orgs')
  const [filters, setFilters] = useState(() => new URLSearchParams(org ? { org } : {}).toString())
  const [offset, setOffset] = useState(0)
  const size = 25
  const result = useData<AuditPage>(
    '/audit-logs?limit=' + size + '&offset=' + offset + (filters ? '&' + filters : ''),
  )
  const page = result.data
  return (
    <>
      {org && (
        <a className="back" href={'#orgs/' + org}>
          <ArrowLeft size={14} />
          返回 /{org}
        </a>
      )}
      <PageTitle title="审计日志" lead="按组织、操作与时间追溯平台和仓库的关键变更。" />
      <section className="panel">
        <form
          className="filter-grid"
          onSubmit={(e) => {
            e.preventDefault()
            const params = new URLSearchParams()
            for (const [key, val] of new FormData(e.currentTarget)) {
              const text = String(val).trim()
              if (text)
                params.set(
                  key,
                  key === 'from' || key === 'until' ? new Date(text).toISOString() : text,
                )
            }
            setFilters(params.toString())
            setOffset(0)
          }}
          onReset={() => {
            setFilters(org ? 'org=' + org : '')
            setOffset(0)
          }}
        >
          <label>
            组织
            <select aria-label="组织" name="org" defaultValue={org ?? ''}>
              <option value="">全部组织及平台</option>
              {org && <option value={org}>/{org}</option>}
              {orgs.data?.items
                .filter((o) => o.slug !== org)
                .map((o) => (
                  <option key={o.id} value={o.slug}>
                    {o.name} /{o.slug}
                  </option>
                ))}
            </select>
          </label>
          <label>
            操作类型
            <select aria-label="操作类型" name="action">
              <option value="">全部操作</option>
              {Object.entries(actions).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            结果
            <select aria-label="结果" name="result">
              <option value="">全部结果</option>
              <option value="success">成功</option>
              <option value="failure">失败</option>
            </select>
          </label>
          <label>
            操作者
            <Input name="actor" placeholder="名称或账号标识" maxLength={128} />
          </label>
          <label>
            目标标识
            <Input name="target" placeholder="标识片段" maxLength={128} />
          </label>
          <label>
            起始时间
            <Input name="from" type="datetime-local" />
          </label>
          <label>
            结束时间（不含）
            <Input name="until" type="datetime-local" />
          </label>
          <div className="actions">
            <Button variant="outline" type="reset">
              重置
            </Button>
            <Button>
              <Search />
              查询
            </Button>
          </div>
        </form>
        {!page ? (
          <Loading error={result.error} retry={result.refetch} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="log">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>操作者</th>
                    <th>范围</th>
                    <th>操作与目标</th>
                    <th>结果</th>
                    <th>详情</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((row) => (
                    <tr key={row.id}>
                      <td>{dateTime(row.createdAt)}</td>
                      <td>
                        {row.actorName}
                        <small title={row.actor}>
                          {row.actor === 'anonymous' ? '' : row.actor.slice(-6)}
                        </small>
                      </td>
                      <td>{row.org ? '/' + row.org : '平台'}</td>
                      <td>
                        {actions[row.action] ?? row.action}
                        <small title={row.target ?? ''}>
                          {row.target === 'settings' ? '平台设置' : row.target?.slice(-8)}
                        </small>
                      </td>
                      <td>
                        <span className={'pill ' + row.result}>
                          {row.result === 'success' ? '成功' : '失败'}
                        </span>
                      </td>
                      <td>{row.detail ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!page.items.length && <div className="empty">暂无符合条件的操作记录</div>}
            <div className="pager">
              <small>共 {page.total} 条</small>
              <div className="inline">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!offset}
                  onClick={() => setOffset(offset - size)}
                >
                  <ChevronLeft />
                  上一页
                </Button>
                <span>{1 + offset / size}</span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={offset + size >= page.total}
                  onClick={() => setOffset(offset + size)}
                >
                  下一页
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  )
}
