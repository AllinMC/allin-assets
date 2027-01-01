import { useState } from 'react'
import { Copy, Download, KeyRound } from 'lucide-react'
import { releaseLockText, type ReleaseInfo } from '@allin-assets/api-client'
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
  const lock = releaseLockText(release)
  return (
    <DialogContent className="min-w-0 max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>接入 Gradle · {release.version}</DialogTitle>
        <DialogDescription className="break-all">
          {release.group}:{release.artifact}:{release.version}@zip · 修订 r{release.revision}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-w-0 gap-2">
        <strong>1 · 保存到同一个 Java 模块根目录</strong>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => save('allin-assets.gradle', script)}>
            <Download />
            allin-assets.gradle
          </Button>
          <Button size="sm" variant="outline" onClick={() => save('allin-assets.properties', lock)}>
            <Download />
            allin-assets.properties
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          先审阅脚本再提交。升级和回退只需替换版本锁。已有 AllinGame 接入时只更新
          standalone-assets.properties。
        </p>
        <details className="min-w-0 text-xs">
          <summary className="cursor-pointer text-[var(--ide-link)]">查看版本锁与 SHA-256</summary>
          <pre className="mt-2 break-all whitespace-pre-wrap">{lock}</pre>
        </details>
      </div>
      <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>2 · 在 Java 插件之后引入脚本</strong>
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
            kotlin ? 'apply(from = "allin-assets.gradle")' : 'apply from: "allin-assets.gradle"'
          }
        />
      </div>
      <div className="grid min-w-0 gap-2">
        <strong>3 · 在本机或 CI 配置环境变量</strong>
        <Snippet value={'ALLIN_ASSETS_URL=' + location.origin} />
        <p className="break-words text-xs text-muted-foreground">
          请使用 HTTPS，本机调试可用回环地址。将仓库只读密钥存为
          ALLIN_ASSETS_TOKEN，切勿写入代码、链接或锁文件。
        </p>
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
          脚本使用项目级 Maven 仓库，校验 ZIP
          后将运行贴图加入主资源。正式构建可离线复用已缓存的版本。
        </p>
      </div>
    </DialogContent>
  )
}
