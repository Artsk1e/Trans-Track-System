import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'

export function AuditPage() {
  return (
    <AppPage>
      <div className="card-base p-6">
        <CardHeader icon="Shield" title="Audit Logs" />
        <p className="text-white/60">Audit trail exploration coming soon...</p>
      </div>
    </AppPage>
  )
}
