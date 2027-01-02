import { useState } from 'react'
import { Copy, Download, KeyRound } from 'lucide-react'
import { useQueries, useQuery } from '@tanstack/react-query'
import {
  api,
  multiReleaseLockText,
  releaseAlias,
  releaseLockText,
  type ReleaseInfo,
} from '@allin-assets/api-client'
import {
  Button,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@allin-assets/ui'
import script from '@/lib/allin-assets.gradle?raw'
import { copyText } from '../secret-actions'

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

function Snippet({ value }: { value: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 rounded-md border bg-muted/40 p-2">
      <code className="min-w-0 select-all break-all text-xs">{value}</code>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={'复制 ' + value}
        onClick={() => void copyText(value)}
      >
        <Copy />
      </Button>
    </div>
  )
}

export function GradleGuide({ release, manage }: { release: ReleaseInfo; manage?: () => void }) {
  const [kotlin, setKotlin] = useState(true)
  const [plugin, setPlugin] = useState(false)
  const [expanded, expand] = useState(false)
  const [selected, setSelected] = useState<Record<string, string>>({})
  const org = release.group.split('.').at(-1)!
  const repos = useQuery({
    queryKey: ['repos', org],
    queryFn: () => api.repos(org),
    enabled: expanded,
  })
  const other = (repos.data?.items ?? []).filter((repo) => repo.slug !== release.artifact)
  const versions = useQueries({
    queries: other.map((repo) => ({
      queryKey: ['releases', org, repo.slug],
      queryFn: () => api.releases(org, repo.slug),
      enabled: expanded,
    })),
  })
  const available = versions.map((q) => q.data?.items ?? []).filter((items) => items.length)
  const chosen = [
    release,
    ...available.flatMap((list) => list.filter((r) => selected[r.artifact] === r.version)),
  ]
  const many = chosen.length > 1
  const lock = many ? multiReleaseLockText(chosen) : releaseLockText(release)
  const pending = repos.isLoading || versions.some((q) => q.isLoading)
  const missing = Object.keys(selected).filter((k) => selected[k]).length !== chosen.length - 1
  return (
    <DialogContent className="min-w-0 max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>接入 Gradle · {release.version}</DialogTitle>
        <DialogDescription className="break-all">
          {release.group}:{release.artifact}:{release.version}@zip · 修订 r{release.revision}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-2 rounded-md border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>
            已选 {chosen.length} 个仓库 · {chosen.reduce((n, r) => n + r.files, 0)} 个文件
          </strong>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            {expanded ? '收起仓库' : '添加其他仓库'}
          </Button>
        </div>
        {expanded && (
          <>
            {pending ? (
              <span>正在加载本组织的发行版本…</span>
            ) : available.length === 0 ? (
              <span>没有其他已发行仓库。</span>
            ) : (
              <div className="grid min-w-0 gap-2">
                <div className="flex flex-wrap gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setSelected(
                        Object.fromEntries(
                          available.map((list) => [list[0]!.artifact, list[0]!.version]),
                        ),
                      )
                    }
                  >
                    全选最近发行
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelected({})}>
                    仅保留当前仓库
                  </Button>
                </div>
                <div className="max-h-48 divide-y overflow-y-auto">
                  {available.map((list) => {
                    const latest = list[0]!
                    const key = latest.artifact
                    const value = selected[key] ?? ''
                    return (
                      <div key={key} className="flex min-w-0 flex-wrap items-center gap-2 py-2">
                        <label className="flex min-w-0 flex-1 items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={!!value}
                            onChange={(e) =>
                              setSelected({
                                ...selected,
                                [key]: e.target.checked ? latest.version : '',
                              })
                            }
                          />
                          <span className="truncate">{key}</span>
                        </label>
                        <select
                          disabled={!value}
                          className="max-w-44 rounded border bg-background p-1 text-xs"
                          aria-label={key + ' 版本'}
                          value={value || latest.version}
                          onChange={(e) => setSelected({ ...selected, [key]: e.target.value })}
                        >
                          {list.map((item) => (
                            <option key={item.version} value={item.version}>
                              {item.version} · r{item.revision} · {item.files} 个文件
                            </option>
                          ))}
                        </select>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            {(repos.isError || versions.some((q) => q.isError)) && (
              <p role="alert">部分仓库版本获取失败，请重新打开后重试。</p>
            )}
          </>
        )}
        {missing && <span role="alert">部分已选版本不可用，请重新选择。</span>}
        {many && (
          <span className="text-xs text-muted-foreground">
            每个仓库独立锁定版本和密钥。相同输出路径会使构建失败，请在发行时调整包内目录。
          </span>
        )}
      </div>
      <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>1 · 保存到模块根目录</strong>
          <div className="flex gap-1" role="group" aria-label="接入方式">
            {[false, true].map((value) => (
              <Button
                key={String(value)}
                size="sm"
                variant={value === plugin ? 'secondary' : 'ghost'}
                aria-pressed={value === plugin}
                onClick={() => setPlugin(value)}
              >
                {value ? '二进制插件' : '本地脚本'}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!plugin && (
            <Button size="sm" variant="outline" onClick={() => save('allin-assets.gradle', script)}>
              <Download />
              allin-assets.gradle
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={missing}
            onClick={() => save('allin-assets.properties', lock)}
          >
            <Download />
            allin-assets.properties
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {plugin
            ? '请先在 pluginManagement 中配置已安装插件的 Maven 仓库。已有项目移除旧脚本引用，保留版本锁和密钥配置。'
            : '先审阅脚本再提交，升级和回退只需替换版本锁。已有项目请按自身资源集配置接入。'}
        </p>
        <details className="min-w-0 text-xs">
          <summary className="cursor-pointer text-[var(--ide-link)]">查看版本锁与 SHA-256</summary>
          <pre className="mt-2 max-h-48 overflow-auto break-all whitespace-pre-wrap">{lock}</pre>
        </details>
      </div>
      <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>2 · {plugin ? '加入 plugins 块' : '在 Java 插件之后引入脚本'}</strong>
          <div className="flex gap-1">
            {[true, false].map((k) => (
              <Button
                key={String(k)}
                size="sm"
                variant={k === kotlin ? 'secondary' : 'ghost'}
                aria-pressed={k === kotlin}
                onClick={() => setKotlin(k)}
              >
                {k ? 'Kotlin DSL' : 'Groovy'}
              </Button>
            ))}
          </div>
        </div>
        <p className="font-mono text-xs text-muted-foreground">
          {kotlin ? 'build.gradle.kts' : 'build.gradle'}
        </p>
        <Snippet
          value={
            plugin
              ? kotlin
                ? 'id("top.wcpe.allinassets") version "0.1.0"'
                : "id 'top.wcpe.allinassets' version '0.1.0'"
              : kotlin
                ? 'apply(from = "allin-assets.gradle")'
                : 'apply from: "allin-assets.gradle"'
          }
        />
      </div>
      <div className="grid min-w-0 gap-2">
        <strong>3 · 在本机或 CI 配置环境变量</strong>
        <Snippet value={'ALLIN_ASSETS_URL=' + location.origin} />
        <p className="break-words text-xs text-muted-foreground">
          请使用 HTTPS，本机调试可用回环地址。按下列变量名在 CI
          分别保存仓库只读密钥，切勿将密钥写入代码或版本锁。
        </p>
        <div className="grid max-h-44 gap-1 overflow-auto" aria-label="构建密钥变量">
          {chosen.map((r) => (
            <Snippet
              key={r.artifact}
              value={many ? 'ALLIN_ASSETS_TOKEN_' + releaseAlias(r) : 'ALLIN_ASSETS_TOKEN'}
            />
          ))}
        </div>
        {manage ? (
          <Button className="justify-self-start" size="sm" variant="outline" onClick={manage}>
            <KeyRound />
            管理构建密钥
          </Button>
        ) : (
          <span className="text-xs">请联系组织管理员为构建环境创建密钥。</span>
        )}
      </div>
      <div className="grid min-w-0 gap-2">
        <strong>4 · 验证并打包</strong>
        <Snippet value="./gradlew syncAllinAssets jar" />
        <p className="text-xs text-muted-foreground">
          默认校验 ZIP 和逐文件摘要后加入 Java 主资源集。离线构建用
          --offline，保留服务地址并确保本地已有对应缓存。
        </p>
      </div>
    </DialogContent>
  )
}
