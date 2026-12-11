import { forwardRef } from 'react'
import { useState, useRef, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { Avatar } from '@/components/ui/avatar'
import { NotificationBell } from '@/components/ui/notification-bell'
import { Icon } from '@/components/ui/icon'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { BackendRole } from '@/types/auth'

export interface TopBarProps {
  title: string
  role: BackendRole
  userName: string
  unreadNotifications?: number
  onNotificationClick?: () => void
  onProfileClick?: () => void
  onLogout?: () => void
  className?: string
}

export const TopBar = forwardRef<HTMLDivElement, TopBarProps>(
  ({ className, title, role, userName, unreadNotifications = 0, onNotificationClick, onProfileClick, onLogout }, ref) => {
    const [menuOpen, setMenuOpen] = useState(false)
    const [contactAdminOpen, setContactAdminOpen] = useState(false)
    const menuRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
      function handleClickOutside(event: MouseEvent) {
        if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
          setMenuOpen(false)
        }
      }
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    useEffect(() => {
      if (menuOpen) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    }, [menuOpen])

    const handleMenuKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        menuRef.current?.querySelector('button')?.focus()
      }
    }

    return (
      <>
        <header
          ref={ref}
          className={cn(
            'flex items-center justify-between',
            'h-[var(--header-height)] px-5',
            'bg-transparent',
            className
          )}
          role="banner"
        >
          <div className="flex-1">
            <h1 className="text-h1">{title}</h1>
          </div>

          <div className="flex items-center gap-4">
            <NotificationBell
              unreadCount={unreadNotifications}
              onClick={onNotificationClick}
            />

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                onKeyDown={handleMenuKeyDown}
                className="flex items-center gap-2 p-1.5 rounded-full hover:bg-page transition-colors touch-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandYellow focus-visible:ring-offset-2 focus-visible:ring-offset-white"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label={`Account menu for ${userName}`}
              >
                <Avatar size="md" src="/assets/icons/user.png" alt="" />
                <span className="hidden sm:block text-sm font-medium text-heading">{userName}</span>
                <Icon
                  name="ChevronDown"
                  size="sm"
                  className={cn('text-textMuted transition-transform duration-200', menuOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </button>

              {menuOpen && (
                <div
                  className="absolute right-0 mt-2 w-56 bg-surface rounded-xl border border-gray-100 shadow-xl py-1 z-50 animate-in fade-in-0 zoom-in-95 duration-150"
                  role="menu"
                  onKeyDown={handleMenuKeyDown}
                >
                  <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
                    <Avatar size="sm" src="/assets/icons/user.png" alt="" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-heading">{userName}</p>
                      <p className="text-xs font-medium text-slate uppercase tracking-wider">{role}</p>
                    </div>
                  </div>

                  <div className="p-1">
                    <button
                      type="button"
                      onClick={() => { onProfileClick?.(); setMenuOpen(false); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm text-textPrimary hover:bg-page transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brandYellow focus-visible:ring-inset focus:bg-page"
                      role="menuitem"
                    >
                      <Icon name="UserCircle" size="sm" className="text-textMuted" aria-hidden="true" />
                      <span>Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setContactAdminOpen(true); setMenuOpen(false); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm text-textPrimary hover:bg-page transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brandYellow focus-visible:ring-inset focus:bg-page"
                      role="menuitem"
                    >
                      <Icon name="Key" size="sm" className="text-textMuted" aria-hidden="true" />
                      <span>Reset Password</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { onLogout?.(); setMenuOpen(false); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm text-error hover:bg-error/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brandYellow focus-visible:ring-inset focus:bg-error/5"
                      role="menuitem"
                    >
                      <Icon name="LogOut" size="sm" className="text-error" aria-hidden="true" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Password Reset Dialog */}
        <Dialog open={contactAdminOpen} onOpenChange={setContactAdminOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reset Password</DialogTitle>
              <DialogDescription>
                No email-based reset is available. Please contact your system administrator.
              </DialogDescription>
            </DialogHeader>
            <div className="mb-4">
              <p className="text-sm text-slate">
                To reset your password:</p>
              <ol className="list-decimal list-inside text-sm text-slate mt-2 space-y-1">
                <li>Tell your supervisor or admin</li>
                <li>They can reset it via Admin → Users page</li>
                <li>They will set a temporary password for you</li>
              </ol>
            </div>
            <Button onClick={() => setContactAdminOpen(false)} variant="outline">Close</Button>
          </DialogContent>
        </Dialog>
      </>
    )
  }
)

TopBar.displayName = 'TopBar'