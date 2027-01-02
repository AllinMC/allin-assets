import { useState } from 'react'
import { Button, Input } from '@allin-assets/ui'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Database,
  Plus,
  Search,
  UsersRound,
  ScrollText,
} from 'lucide-react'
import type { AdminOrg, AdminMember } from '@allin-assets/protocol'
import { Loading, PageTitle, bytes, useData, Modal, ErrorLine, useWrite } from './console'
import { QuotaForm } from './quota'
import { Members, type RoleInfo } from './members'

import { UserPicker } from './user-picker'
function NewOrg({ close }: { close: () => void }) {
  const { save, error, busy } = useWrite()
  const [invalid, setInvalid] = useState('')
  return (
    <Modal
      title="新建组织"
      description="为已有用户建立组织，新组织将继承平台默认配额。"
      close={close}
      busy={busy}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const slug = String(data.get('slug')).trim(),
            name = String(data.get('name')).trim()
          if (!data.get('user') || !name) {
            setInvalid('请填写名称并选择组织所有者')
            return
          }
          setInvalid('')
          void save(
            '/orgs',
            'POST',
            { name, slug, ownerId: data.get('user') },
            '组织已创建',
            () => {
              close()
              location.hash = 'orgs/' + slug
            },
          )
        }}
      >
        <label>
          组织名称
          <Input name="name" maxLength={128} required />
        </label>
        <label>
          组织标识
          <Input
            name="slug"
            required
            pattern="[a-z0-9][a-z0-9\-]{1,31}"
            placeholder="2–32 位小写字母、数字、连字符"
          />
        </label>
        <UserPicker label="首位所有者" />
        <ErrorLine message={invalid || error} />
        <div className="actions">
          <Button type="button" variant="outline" disabled={busy} onClick={close}>
            取消
          </Button>
          <Button disabled={busy}>创建组织</Button>
        </div>
      </form>
    </Modal>
  )
}
function Usage({ org }: { org: AdminOrg }) {
  const n = org.usage.storageUsed,
    limit = org.quotaStorage
  const pct = limit ? (n * 100) / limit : n ? 100 : 0
  return (
    <div className="usage" title={n + ' B / ' + (limit === null ? '不限' : limit + ' B')}>
      <span>
        {bytes(n)} <small> / {bytes(limit)}</small>
      </span>
      {limit !== null && (
        <div className={'meter ' + (pct >= 90 ? 'high' : '')}>
          <i style={{ width: Math.min(pct, 100) + '%' }} />
        </div>
      )}
    </div>
  )
}
export function Organizations() {
  const result = useData<{ items: AdminOrg[] }>('/orgs')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  if (!result.data) return <Loading error={result.error} retry={result.refetch} />
  const all = result.data.items
  const visible = all.filter((x) =>
    (x.name + ' ' + x.slug).toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <>
      <PageTitle title="组织管理" lead="管理组织成员、访问权限与存储配额。">
        <Button onClick={() => setOpen(true)}>
          <Plus />
          新建组织
        </Button>
      </PageTitle>
      <div className="stats">
        <div>
          <Building2 />
          <span>组织数量</span>
          <b>{all.length}</b>
        </div>
        <div>
          <UsersRound />
          <span>成员席位</span>
          <b>{all.reduce((n, o) => n + o.memberCount, 0)}</b>
        </div>
        <div>
          <Database />
          <span>已用存储</span>
          <b>{bytes(all.reduce((n, o) => n + o.usage.storageUsed, 0))}</b>
        </div>
      </div>
      <section className="panel">
        <div className="toolbar">
          <h2>
            全部组织 <small>{visible.length}</small>
          </h2>
          <label className="search">
            <Search size={15} />
            <Input
              type="search"
              aria-label="搜索组织"
              placeholder="搜索名称或标识"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>组织</th>
                <th>成员</th>
                <th>单对象上限</th>
                <th>存储用量</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((o) => (
                <tr key={o.id}>
                  <td>
                    <a className="identity" href={'#orgs/' + o.slug}>
                      <span className="tile">{o.name.slice(0, 1)}</span>
                      <div>
                        <b>{o.name}</b>
                        <small>/{o.slug}</small>
                      </div>
                    </a>
                  </td>
                  <td>{o.memberCount}</td>
                  <td>{bytes(o.quotaObjectSize)}</td>
                  <td>
                    <Usage org={o} />
                  </td>
                  <td>
                    <a className="text-link" href={'#orgs/' + o.slug}>
                      管理
                      <ArrowRight size={14} />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && (
          <div className="empty">{q ? '未找到匹配的组织' : '暂无组织，点击「新建组织」开始。'}</div>
        )}
      </section>
      {open && <NewOrg close={() => setOpen(false)} />}
    </>
  )
}

export function OrgDetail({ slug }: { slug: string }) {
  const result = useData<{ org: AdminOrg; roles: RoleInfo[] }>('/orgs/' + slug)
  const people = useData<{ items: AdminMember[] }>('/orgs/' + slug + '/members')
  const [settings, setSettings] = useState(false)
  const org = result.data?.org
  return (
    <>
      <a href="#orgs" className="back">
        <ArrowLeft size={14} />
        全部组织
      </a>
      {!org || !people.data ? (
        <Loading
          error={result.error || people.error}
          retry={() => {
            void result.refetch()
            void people.refetch()
          }}
        />
      ) : (
        <>
          <PageTitle
            title={org.name}
            lead={
              '/' +
              slug +
              '  ·  ' +
              org.memberCount +
              ' 位成员  ·  ' +
              org.usage.objectCount +
              ' 个对象'
            }
          >
            <a href={'#audit/' + slug} className="text-link">
              <ScrollText size={16} />
              查看组织审计
            </a>
          </PageTitle>
          <div className="tabs">
            <button aria-pressed={!settings} onClick={() => setSettings(false)}>
              成员与角色
            </button>
            <button aria-pressed={settings} onClick={() => setSettings(true)}>
              配额与设置
            </button>
          </div>
          {settings ? (
            <QuotaForm key={JSON.stringify(org)} org={org} />
          ) : (
            <Members members={people.data.items} roles={result.data!.roles} slug={slug} />
          )}
        </>
      )}
    </>
  )
}
