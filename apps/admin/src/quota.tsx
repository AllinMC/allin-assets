import { useState } from 'react'
import { Button, Input, Switch } from '@allin-assets/ui'
import { Save } from 'lucide-react'
import type { AdminOrg, AdminSettings } from '@allin-assets/protocol'
import { bytes, ErrorLine, useWrite } from './console'

const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
function limit(value: number | null) {
  let unit = 0
  if (value) while (unit < units.length - 1 && value % 1024 ** (unit + 1) === 0) unit++
  return {
    unlimited: value === null,
    amount: value === null ? '' : String(value / 1024 ** unit),
    unit,
  }
}
type Limit = ReturnType<typeof limit>
function asBytes(v: Limit) {
  if (v.unlimited) return null
  const n = Number(v.amount) * 1024 ** v.unit
  return /^\d+$/.test(v.amount) && Number.isSafeInteger(n) ? n : NaN
}
function LimitField({
  label,
  value,
  onChange,
}: {
  label: string
  value: Limit
  onChange: (v: Limit) => void
}) {
  const n = asBytes(value)
  return (
    <div className="limit-field">
      <div className="line">
        <b>{label}</b>
        <label className="inline">
          不限
          <Switch
            checked={value.unlimited}
            aria-label={label + '不限'}
            onCheckedChange={(unlimited) => onChange({ ...value, unlimited })}
          />
        </label>
      </div>
      <div className="inline">
        <Input
          type="text"
          aria-label={label}
          inputMode="numeric"
          disabled={value.unlimited}
          value={value.amount}
          onChange={(e) => onChange({ ...value, amount: e.target.value })}
          placeholder={value.unlimited ? '不限' : '非负整数'}
        />
        <select
          aria-label={label + '单位'}
          value={value.unit}
          disabled={value.unlimited}
          onChange={(e) => onChange({ ...value, unit: Number(e.target.value) })}
        >
          {units.map((unit, i) => (
            <option value={i} key={unit}>
              {unit}
            </option>
          ))}
        </select>
      </div>
      <small>
        {n === null
          ? '未设置上限'
          : Number.isNaN(n)
            ? '请输入有效的非负整数'
            : n === 0
              ? '0 B，仅允许零字节'
              : n.toLocaleString() + ' 字节'}
      </small>
    </div>
  )
}
export function QuotaForm(props: { org: AdminOrg } | { settings: AdminSettings }) {
  const org = 'org' in props ? props.org : undefined
  const defaults = 'settings' in props ? props.settings : undefined
  const [name, setName] = useState(org?.name ?? '')
  const [registration, setRegistration] = useState(defaults?.registrationEnabled ?? false)
  const [file, setFile] = useState(() =>
    limit(org ? org.quotaObjectSize : defaults!.defaultQuotaObjectSize),
  )
  const [space, setSpace] = useState(() =>
    limit(org ? org.quotaStorage : defaults!.defaultQuotaStorage),
  )
  const object = asBytes(file),
    total = asBytes(space)
  const blocked = org && total !== null && total < org.usage.storageUsed
  const { save, busy, error } = useWrite()
  const patch: Record<string, unknown> = {}
  if (org) {
    if (name.trim() !== org.name) patch.name = name.trim()
    if (object !== org.quotaObjectSize) patch.quotaObjectSize = object
    if (total !== org.quotaStorage) patch.quotaStorage = total
  } else if (defaults) {
    if (registration !== defaults.registrationEnabled) patch.registrationEnabled = registration
    if (object !== defaults.defaultQuotaObjectSize) patch.defaultQuotaObjectSize = object
    if (total !== defaults.defaultQuotaStorage) patch.defaultQuotaStorage = total
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (blocked && !confirm('限制低于当前用量，新写入会被拒绝。仍要保存吗？')) return
        void save(
          org ? '/orgs/' + org.slug : '/settings',
          'PATCH',
          patch,
          org ? '已保存组织设置' : '已保存平台设置',
        )
      }}
    >
      {org ? (
        <div className="panel form-box">
          <h2>组织信息</h2>
          <label>
            组织名称
            <Input
              value={name}
              required
              maxLength={128}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p>组织标识 /{org.slug} 固定不变，已有仓库地址仍然有效。</p>
        </div>
      ) : (
        <div className="panel form-box line">
          <div>
            <h2>公开注册</h2>
            <p>关闭后仅阻止新用户注册，已有账号仍可登录。</p>
          </div>
          <Switch aria-label="公开注册" checked={registration} onCheckedChange={setRegistration} />
        </div>
      )}
      <div className="panel form-box">
        <h2>{org ? '组织配额' : '新组织默认配额'}</h2>
        <p>
          {org
            ? '仅调整当前组织。已用容量包含去重后的对象和个人暂存，共 ' +
              bytes(org.usage.storageUsed) +
              '。'
            : '新组织在创建时继承这两个值，已有组织不受影响。'}
        </p>
        <div className="pair">
          <LimitField label="单对象上限" value={file} onChange={setFile} />
          <LimitField label="总容量" value={space} onChange={setSpace} />
        </div>
        {blocked && (
          <div className="warning">
            上限低于当前用量。已有资源不会被删除，仍可清理草稿，但新增写入会受限。
          </div>
        )}
      </div>
      <ErrorLine message={error} />
      <div className="actions">
        <Button
          disabled={
            busy ||
            !Object.keys(patch).length ||
            Number.isNaN(total) ||
            Number.isNaN(object) ||
            (!!org && !name.trim())
          }
        >
          <Save />
          {busy ? '正在保存…' : org ? '保存组织设置' : '保存平台设置'}
        </Button>
      </div>
    </form>
  )
}
