import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import {
  BlurFade,
  BorderBeam,
  Button,
  Input,
  Label,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@allin-assets/ui'
import { api, ApiError } from '@allin-assets/api-client'

const loginSchema = z.object({
  email: z.string().email('请输入有效邮箱'),
  password: z.string().min(1, '请输入密码'),
})
type LoginValues = z.infer<typeof loginSchema>

const registerSchema = z.object({
  displayName: z.string().min(1, '请输入昵称').max(64, '最多 64 个字符'),
  email: z.string().email('请输入有效邮箱'),
  password: z.string().min(8, '密码至少 8 位').max(128, '最多 128 位'),
})
type RegisterValues = z.infer<typeof registerSchema>

/** 登录 / 注册页（IDE 外壳之外的单页） */
export function LoginPage() {
  const navigate = useNavigate()
  const from: unknown = useLocation().state?.from
  const destination =
    typeof from === 'string' && /^\/[a-z0-9-]/.test(from) && !from.includes('\\') ? from : '/'
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'login' | 'register'>('login')

  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, retry: false })

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })
  const registerForm = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { displayName: '', email: '', password: '' },
  })

  const login = useMutation({
    mutationFn: (values: LoginValues) => api.login(values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      toast.success('登录成功')
      navigate(destination, { replace: true })
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const register = useMutation({
    mutationFn: async (values: RegisterValues) => {
      await api.register(values)
      await api.login({ email: values.email, password: values.password })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      toast.success('注册成功，已自动登录')
      navigate(destination, { replace: true })
    },
    onError: (error: Error) => {
      if (error instanceof ApiError && error.code === 'REGISTRATION_DISABLED') {
        toast.error('公开注册已关闭，请联系管理员开启')
        return
      }
      toast.error(error.message)
    },
  })

  if (meQuery.isSuccess) return <Navigate to={destination} replace />

  return (
    <div className="ide-login">
      <BlurFade className="w-full max-w-[380px]">
        <div className="ide-login-card relative overflow-hidden">
          <BorderBeam size={160} duration={12} colorFrom="#3871e1" colorTo="#71a1fe" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <img
              className="ide-logo"
              src="/allin-assets.png"
              alt=""
              style={{ width: 38, height: 38 }}
            />
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>AllinAssets</div>
              <div className="ide-hint">集中式 · 多租户 · 可审计的游戏美术资产库</div>
            </div>
          </div>

          <Tabs
            value={tab}
            onValueChange={(value) => setTab(value as 'login' | 'register')}
            className="mb-4"
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="login">登录</TabsTrigger>
              <TabsTrigger value="register">注册</TabsTrigger>
            </TabsList>
          </Tabs>

          {tab === 'login' ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={loginForm.handleSubmit((values) => login.mutate(values))}
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="login-email">邮箱</Label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  {...loginForm.register('email')}
                />
                {loginForm.formState.errors.email && (
                  <p className="text-xs text-destructive">
                    {loginForm.formState.errors.email.message}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="login-password">密码</Label>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  {...loginForm.register('password')}
                />
                {loginForm.formState.errors.password && (
                  <p className="text-xs text-destructive">
                    {loginForm.formState.errors.password.message}
                  </p>
                )}
              </div>
              <Button type="submit" disabled={login.isPending} className="mt-1 w-full">
                {login.isPending ? '登录中…' : '登录'}
              </Button>
            </form>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={registerForm.handleSubmit((values) => register.mutate(values))}
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="register-name">昵称</Label>
                <Input
                  id="register-name"
                  autoComplete="nickname"
                  placeholder="你的显示名称"
                  {...registerForm.register('displayName')}
                />
                {registerForm.formState.errors.displayName && (
                  <p className="text-xs text-destructive">
                    {registerForm.formState.errors.displayName.message}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="register-email">邮箱</Label>
                <Input
                  id="register-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  {...registerForm.register('email')}
                />
                {registerForm.formState.errors.email && (
                  <p className="text-xs text-destructive">
                    {registerForm.formState.errors.email.message}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="register-password">密码</Label>
                <Input
                  id="register-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="至少 8 位"
                  {...registerForm.register('password')}
                />
                {registerForm.formState.errors.password && (
                  <p className="text-xs text-destructive">
                    {registerForm.formState.errors.password.message}
                  </p>
                )}
              </div>
              <Button type="submit" disabled={register.isPending} className="mt-1 w-full">
                {register.isPending ? '注册中…' : '注册并登录'}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                公开注册由管理员开关控制；若已关闭请联系管理员。
              </p>
            </form>
          )}

          <div className="ide-hint" style={{ marginTop: 16, textAlign: 'center' }}>
            快捷键：双击 Shift 唤起 Search Everywhere
          </div>
        </div>
      </BlurFade>
    </div>
  )
}
