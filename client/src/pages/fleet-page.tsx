import { AppPage } from '@/layouts/app-page'
import { CardHeader } from '@/components/molecules/card-header'

export function FleetPage() {
  return (
    <AppPage>
      <div className="card-base p-6">
        <CardHeader icon="Ship" title="Fleet Registry" />
        <p className="text-white/60">Registry content coming soon...</p>
      </div>
    </AppPage>
  )
}
