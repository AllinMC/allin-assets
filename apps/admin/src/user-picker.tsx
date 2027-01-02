import { useState } from 'react'
import { Input } from '@allin-assets/ui'
import type { AccountSummary } from '@allin-assets/protocol'
import { Loading, useData } from './console'
export function UserPicker({ label, exclude = [] }: { label: string; exclude?: string[] }) {
  const [q, setQ] = useState('')
  const result = useData<{ items: AccountSummary[] }>('/users/search', { query: q })
  const users = result.data?.items.filter((u) => !exclude.includes(u.id)) ?? []
  return (
    <div className="picker">
      <label>
        {label}
        <Input
          placeholder="搜索名称或输入完整邮箱"
          value={q}
          maxLength={254}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {!result.data ? (
        <Loading error={result.error} retry={result.refetch} />
      ) : users.length ? (
        <select key={q} required name="user" aria-label="选择用户" defaultValue="">
          <option disabled value="">
            选择已注册用户
          </option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.displayName} · {u.emailHint} · {u.id.slice(-6)}
            </option>
          ))}
        </select>
      ) : (
        <p>没有匹配的可选用户，请确认账号已注册。</p>
      )}
    </div>
  )
}
