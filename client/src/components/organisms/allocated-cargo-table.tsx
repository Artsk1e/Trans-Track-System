import { forwardRef, useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table'

export interface AllocatedCargo {
  waybillNo: string
  clientName: string
  spaceUsedSqft: number
  status?: string
  paymentMode?: string
  paymentStatus?: string
  paymentStatusCode?: string
}

export interface AllocatedCargoSelection {
  selected: string[]
  onToggle: (waybillNo: string) => void
  isSelectable?: (allocation: AllocatedCargo) => boolean
}

export interface AllocatedCargoTableProps {
  allocations: AllocatedCargo[]
  loading?: boolean
  emptyMessage?: string
  onWaybillClick?: (waybillNo: string) => void
  selection?: AllocatedCargoSelection
  pagination?: {
    currentPage: number
    totalPages: number
    onPageChange: (page: number) => void
  }
  className?: string
}

export const AllocatedCargoTable = forwardRef<HTMLDivElement, AllocatedCargoTableProps>(
  ({ className, allocations, loading = false, emptyMessage = 'No allocated cargo.', onWaybillClick, selection, pagination, ...props }, ref) => {
    const columnCount = selection ? 6 : 5
    const selectableAllocations = selection
      ? allocations.filter((allocation) =>
          selection.isSelectable ? selection.isSelectable(allocation) : true
        )
      : []
    const selectedCount = selection
      ? selectableAllocations.filter((allocation) => selection.selected.includes(allocation.waybillNo)).length
      : 0
    const allSelected = selectableAllocations.length > 0 && selectedCount === selectableAllocations.length
    const someSelected = selectedCount > 0 && !allSelected
    const selectAllRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
      if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected
    }, [someSelected])

    const handleToggleAll = () => {
      if (!selection) return
      selectableAllocations.forEach((allocation) => {
        const alreadySelected = selection.selected.includes(allocation.waybillNo)
        if (allSelected ? alreadySelected : !alreadySelected) {
          selection.onToggle(allocation.waybillNo)
        }
      })
    }

    return (
      <div
        ref={ref}
        className={cn(
          'card-base overflow-hidden border border-gray-200',
          className
        )}
        {...props}
      >
        <Table className="responsive-table">
          <TableHeader>
            <TableRow className="border-b-0 hover:bg-transparent">
              {selection && (
                <TableHead className="w-10">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    className="h-4 w-4 accent-brandYellow"
                    checked={allSelected}
                    onChange={handleToggleAll}
                    disabled={selectableAllocations.length === 0}
                    aria-label="Select all loadable waybills"
                  />
                </TableHead>
              )}
              <TableHead className="w-[140px]">Waybill No</TableHead>
              <TableHead className="text-center">Shipper</TableHead>
              <TableHead className="text-center">Status</TableHead>
              <TableHead className="text-center">Payment</TableHead>
              <TableHead className="text-right">Space Used (sq.ft)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={columnCount} className="h-32 text-center">
                  <div className="flex items-center justify-center gap-2 text-textMuted">
                    <svg className="animate-spin h-5 w-5 text-brandYellow" viewBox="0 0 24 24" aria-hidden="true">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Loading allocations...
                  </div>
                </TableCell>
              </TableRow>
            ) : allocations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columnCount} className="h-32 text-center text-textMuted">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              allocations.map((allocation, index) => (
                <TableRow key={`${allocation.waybillNo}-${index}`} className="table-row-hover">
                  {selection && (
                    <TableCell data-label="Select">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-brandYellow"
                        checked={selection.selected.includes(allocation.waybillNo)}
                        onChange={() => selection.onToggle(allocation.waybillNo)}
                        disabled={selection.isSelectable ? !selection.isSelectable(allocation) : false}
                        aria-label={`Select waybill ${allocation.waybillNo}`}
                      />
                    </TableCell>
                  )}
                  <TableCell data-label="Waybill No" className="font-mono">
                    <button
                      type="button"
                      onClick={() => onWaybillClick?.(allocation.waybillNo)}
                      className="hover:text-brandYellow underline focus:outline-none focus:ring-2 focus:ring-brandYellow focus:ring-offset-1 rounded"
                    >
                      {allocation.waybillNo}
                    </button>
                  </TableCell>
                  <TableCell data-label="Shipper" className="text-center">{allocation.clientName}</TableCell>
                  <TableCell data-label="Status" className="text-center">
                    {allocation.status ? (
                      <StatusBadge
                        variant={
                          allocation.status === 'Loaded' || allocation.status === 'Delivered'
                            ? 'success'
                            : allocation.status === 'En Route'
                              ? 'warning'
                              : allocation.status === 'Gate Checked In' || allocation.status === 'Staged' || allocation.status === 'In Transit'
                                ? 'info'
                                : 'default'
                        }
                        className="whitespace-nowrap"
                      >
                        {allocation.status}
                      </StatusBadge>
                    ) : '—'}
                  </TableCell>
                  <TableCell data-label="Payment" className="text-center">
                    {allocation.paymentStatus ? (
                      <div className="flex flex-col items-center gap-0.5">
                        <StatusBadge
                          variant={
                            allocation.paymentStatusCode === 'PAID'
                              ? 'success'
                              : allocation.paymentStatusCode === 'PARTIAL'
                                ? 'warning'
                                : 'default'
                          }
                          className="whitespace-nowrap"
                        >
                          {allocation.paymentStatus}
                        </StatusBadge>
                        {allocation.paymentMode && (
                          <span className="text-[11px] font-medium uppercase tracking-wide text-textMuted whitespace-nowrap">
                            {allocation.paymentMode}
                          </span>
                        )}
                      </div>
                    ) : '—'}
                  </TableCell>
                  <TableCell data-label="Space Used (sq.ft)" className="text-right font-medium tabular-nums">
                    {allocation.spaceUsedSqft.toLocaleString()}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
            <span className="text-sm text-textMuted">
              Page {pagination.currentPage} of {pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => pagination.onPageChange(pagination.currentPage - 1)}
                disabled={pagination.currentPage === 1}
                aria-label="Previous page"
              >
                <Icon name="ChevronLeft" size="sm" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => pagination.onPageChange(pagination.currentPage + 1)}
                disabled={pagination.currentPage === pagination.totalPages}
                aria-label="Next page"
              >
                <Icon name="ChevronRight" size="sm" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </div>
    )
  }
)

AllocatedCargoTable.displayName = 'AllocatedCargoTable'