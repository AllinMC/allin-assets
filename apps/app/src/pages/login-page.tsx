import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { GitMerge, Image as ImageIcon, ShieldCheck, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { AnimatedGradientText } from '@/components/ui/animated-gradient-text'
import { BlurFade } from '@/components/ui/blur-fade'
import { BorderBeam } from '@/components/ui/border-beam'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { DotPattern } from '@/components/ui/dot-pattern'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ShimmerButton } from '@/components/ui/shimmer-button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, ApiError } from '@/lib/api'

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

const FEATURES = [
  {
    icon: ImageIcon,
    title: '内容寻址 · 即时预览',
    desc: '按 sha256 去重存储，图片、bbmodel 模型与音频在浏览器里直接看。',
  },
  {
    icon: GitMerge,
    title: '提交与审批',
    desc: '每次提交是一张审批单，评审通过后合入主线并生成新修订。',
  },
  {
    icon: ShieldCheck,
    title: '组织级权限',
    desc: '多租户隔离，角色与权限点由服务端统一判定，跨组织一律 404。',
  },
]

export function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'login' | 'register'>('login')

  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, retry: false })
  if (meQuery.isSuccess) return <Navigate to="/" replace />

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
      navigate('/', { replace: true })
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
      navigate('/', { replace: true })
    },
    onError: (error: Error) => {
      if (error instanceof ApiError && error.code === 'REGISTRATION_DISABLED') {
        toast.error('公开注册已关闭，请联系管理员开启')
        return
      }
      toast.error(error.message)
    },
  })

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <DotPattern className="absolute inset-0 size-full text-foreground/[0.07] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <div className="absolute -top-32 -left-24 size-[460px] rounded-full bg-violet-600/25 blur-3xl" />
        <div className="absolute -right-24 -bottom-32 size-[460px] rounded-full bg-fuchsia-500/20 blur-3xl" />
      </div>

      <div className="grid w-full max-w-5xl items-center gap-12 lg:grid-cols-2">
        {/* 品牌区 */}
        <div className="hidden flex-col gap-8 lg:flex">
          <BlurFade delay={0.05}>
            <span className="inline-flex items-center gap-2 rounded-full border bg-background/50 px-3 py-1 text-xs text-muted-foreground backdrop-blur">
              <Sparkles className="size-3.5 text-violet-400" />
              集中式 · 多租户 · 可审计
            </span>
          </BlurFade>
          <BlurFade delay={0.12}>
            <h1 className="text-4xl font-semibold tracking-tight xl:text-5xl">
              <AnimatedGradientText colorFrom="#c4b5fd" colorTo="#f0abfc" speed={1.2}>
                AllinAssets
              </AnimatedGradientText>
              <br />
              <span className="text-foreground">游戏美术资产的家</span>
            </h1>
          </BlurFade>
          <BlurFade delay={0.18}>
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
              服务端是唯一真源：像用 Git
              一样提交资产、发起审批、合并修订；图片、模型与音频在浏览器里直接预览。
            </p>
          </BlurFade>
          <div className="flex flex-col gap-4">
            {FEATURES.map((feature, index) => (
              <BlurFade key={feature.title} delay={0.22 + index * 0.08}>
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background/50">
                    <feature.icon className="size-4 text-violet-400" />
                  </span>
                  <div>
                    <div className="text-sm font-medium">{feature.title}</div>
                    <div className="text-xs text-muted-foreground">{feature.desc}</div>
                  </div>
                </div>
              </BlurFade>
            ))}
          </div>
        </div>

        {/* 表单区 */}
        <BlurFade delay={0.1} className="w-full">
          <Card className="relative overflow-hidden border-border/60 bg-card/70 py-0 shadow-2xl shadow-violet-950/20 backdrop-blur-xl">
            <BorderBeam size={220} duration={12} colorFrom="#a78bfa" colorTo="#f0abfc" />
            <CardHeader className="gap-1 px-6 pt-6">
              <span className="text-xs font-medium text-violet-400 lg:hidden">AllinAssets</span>
              <CardTitle className="text-xl">欢迎使用 AllinAssets</CardTitle>
              <CardDescription>登录你的账号，开始管理组织与美术资产。</CardDescription>
            </CardHeader>
            <CardContent className="px-6 pb-6">
              <Tabs
                value={tab}
                onValueChange={(value) => setTab(value as 'login' | 'register')}
                className="mb-5"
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
                  <ShimmerButton
                    type="submit"
                    disabled={login.isPending}
                    borderRadius="0.6rem"
                    background="oklch(0.55 0.22 285)"
                    shimmerColor="#ede9fe"
                    className="mt-2 w-full text-sm font-medium disabled:opacity-60"
                  >
                    {login.isPending ? '登录中…' : '登录'}
                  </ShimmerButton>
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
                  <ShimmerButton
                    type="submit"
                    disabled={register.isPending}
                    borderRadius="0.6rem"
                    background="oklch(0.55 0.22 285)"
                    shimmerColor="#ede9fe"
                    className="mt-2 w-full text-sm font-medium disabled:opacity-60"
                  >
                    {register.isPending ? '注册中…' : '注册并登录'}
                  </ShimmerButton>
                  <p className="text-center text-[11px] text-muted-foreground">
                    公开注册由管理员开关控制；若已关闭请联系管理员。
                  </p>
                </form>
              )}
            </CardContent>
          </Card>
        </BlurFade>
      </div>
    </div>
  )
}
