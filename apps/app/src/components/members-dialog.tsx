import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2, UserPlus, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api, type Role } from '@allin-assets/api-client'
import { ROLE_LABEL } from '@/lib/permissions'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@allin-assets/ui'

const ROLES: Role[] = ['owner', 'admin', 'reviewer', 'artist']

/** 组织成员管理弹窗：查看成员、添加成员、调整角色、移除成员 */
export function MembersDialog({
  open,
  onOpenChange,
  org,
  canManage,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  org: string
  canManage: boolean
}) {
  const queryClient = useQueryClient()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('artist')

  const membersQuery = useQuery({
    queryKey: ['members', org],
    queryFn: () => api.members(org),
    enabled: open && !!org,
  })
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me, enabled: open })
  const members = membersQuery.data?.items ?? []
  const me = meQuery.data?.user
  const owner = members.some((m) => m.userId === me?.id && m.role === 'owner')
  const assignable = owner ? ROLES : ROLES.filter((r) => r !== 'owner')

  const addMember = useMutation({
    mutationFn: () => api.addMember(org, { email: email.trim(), role }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['members', org] })
      toast.success(`已添加成员 ${email.trim()}`)
      setEmail('')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const updateMember = useMutation({
    mutationFn: (input: { userId: string; role: Role }) =>
      api.updateMember(org, input.userId, { role: input.role }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['members', org] })
      toast.success('已更新成员角色')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const removeMember = useMutation({
    mutationFn: (userId: string) => api.removeMember(org, userId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['members', org] })
      toast.success('已移除成员')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  function handleAdd(event: FormEvent) {
    event.preventDefault()
    if (!email.trim() || addMember.isPending) return
    addMember.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users size={16} /> 组织成员
          </DialogTitle>
          <DialogDescription>
            成员按组织内角色共享权限；只有所有者和管理员可以管理成员。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          {membersQuery.isLoading ? (
            <div className="py-6 text-center text-xs text-muted-foreground">正在加载成员…</div>
          ) : members.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">还没有成员</div>
          ) : (
            members.map((member) => (
              <div
                key={member.userId}
                className="flex items-center gap-2 rounded-md border bg-background/60 px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">{member.displayName}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{member.email}</div>
                </div>
                {canManage && member.userId !== me?.id && (owner || member.role !== 'owner') ? (
                  <>
                    <Select
                      value={member.role}
                      onValueChange={(next) =>
                        updateMember.mutate({ userId: member.userId, role: next as Role })
                      }
                      disabled={updateMember.isPending}
                    >
                      <SelectTrigger className="h-7 w-[92px] text-[11px]" aria-label="成员角色">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {assignable.map((item) => (
                          <SelectItem key={item} value={item}>
                            {ROLE_LABEL[item]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`移除成员 ${member.displayName}`}
                      disabled={removeMember.isPending}
                      onClick={() => removeMember.mutate(member.userId)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </>
                ) : (
                  <Badge variant="outline" className="ide-rev-chip">
                    {ROLE_LABEL[member.role]}
                  </Badge>
                )}
              </div>
            ))
          )}
        </div>

        {canManage ? (
          <form onSubmit={handleAdd} className="flex flex-col gap-2 border-t pt-3">
            <Label htmlFor="member-email" className="flex items-center gap-1.5">
              <UserPlus size={13} /> 添加成员
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                className="basis-full sm:flex-1"
                id="member-email"
                type="email"
                placeholder="用户邮箱"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <Select value={role} onValueChange={(next) => setRole(next as Role)}>
                <SelectTrigger className="w-[96px]" aria-label="新成员角色">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {assignable.map((item) => (
                    <SelectItem key={item} value={item}>
                      {ROLE_LABEL[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="submit" disabled={!email.trim() || addMember.isPending}>
                {addMember.isPending ? '添加中…' : '添加'}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              只能添加已注册用户；添加后立即获得该组织对应角色权限。
            </p>
          </form>
        ) : (
          <p className="border-t pt-3 text-[11px] text-muted-foreground">
            你的角色只能查看成员列表。
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
