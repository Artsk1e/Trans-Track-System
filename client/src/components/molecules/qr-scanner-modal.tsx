import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { Camera, Upload } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

export interface QrScannerModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onScanSuccess: (waybillNumber: string) => void
}

function extractWaybillNumber(rawText: string): string {
  const trimmed = rawText.trim()
  if (!trimmed) return ''
  // If QR encodes a URL containing ?waybill=... or /track/..., extract the number cleanly
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed)
      const param = url.searchParams.get('waybill') || url.searchParams.get('code')
      if (param) return param.trim()
      const segments = url.pathname.split('/').filter(Boolean)
      if (segments.length > 0) return segments[segments.length - 1].trim()
    }
  } catch {
    // Not a URL — treat raw text directly as the waybill number
  }
  return trimmed
}

export function QrScannerModal({ open, onOpenChange, onScanSuccess }: QrScannerModalProps) {
  const rawId = useId()
  const readerElementId = `qr-reader-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const handledScanRef = useRef(false)

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'unavailable'>('starting')
  const [errorMessage, setErrorMessage] = useState('')
  const [uploading, setUploading] = useState(false)

  const stopCamera = async () => {
    const scanner = scannerRef.current
    scannerRef.current = null
    if (!scanner) return
    try {
      if (scanner.isScanning) {
        await scanner.stop()
      }
    } catch {
      // Ignore stop errors if stream was already released
    }
    try {
      scanner.clear()
    } catch {
      // Ignore clear errors if DOM already unmounted
    }
  }

  useEffect(() => {
    if (!open) {
      void stopCamera()
      return
    }

    handledScanRef.current = false
    setCameraState('starting')
    setErrorMessage('')

    let cancelled = false

    const startCamera = async () => {
      // Allow DialogPortal DOM to mount the reader container
      await new Promise((resolve) => setTimeout(resolve, 120))
      if (cancelled) return
      const container = document.getElementById(readerElementId)
      if (!container) return

      const scanner = new Html5Qrcode(readerElementId)
      scannerRef.current = scanner

      const onDecoded = (decodedText: string) => {
        if (handledScanRef.current) return
        const code = extractWaybillNumber(decodedText)
        if (!code) return
        handledScanRef.current = true
        void stopCamera().then(() => {
          onScanSuccess(code)
          onOpenChange(false)
        })
      }

      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          onDecoded,
          () => {
            // Ignore per-frame decode misses while camera searches for a QR code
          }
        )
        if (!cancelled) setCameraState('active')
      } catch {
        // Fallback: try any available camera before reporting unavailable
        try {
          const cameras = await Html5Qrcode.getCameras()
          if (!cancelled && cameras.length > 0) {
            await scanner.start(
              cameras[0].id,
              { fps: 10, qrbox: { width: 220, height: 220 } },
              onDecoded,
              () => {}
            )
            if (!cancelled) setCameraState('active')
            return
          }
        } catch {
          // Fall through to unavailable state
        }
        if (!cancelled) {
          setCameraState('unavailable')
          setErrorMessage('Camera access is unavailable or blocked. You can still upload a photo of the waybill QR code below.')
        }
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      void stopCamera()
    }
  }, [open, onOpenChange, onScanSuccess, readerElementId])

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setUploading(true)
    setErrorMessage('')
    try {
      await stopCamera()
      const fileScanner = new Html5Qrcode(readerElementId)
      const decodedText = await fileScanner.scanFile(file, false)
      try {
        fileScanner.clear()
      } catch {
        // Ignore clear errors
      }
      const code = extractWaybillNumber(decodedText)
      if (!code) {
        setErrorMessage('QR code was empty. Please try another image.')
        return
      }
      onScanSuccess(code)
      onOpenChange(false)
    } catch {
      setErrorMessage('Could not detect a QR code in that image. Make sure the QR code is clear and well-lit.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-6">
        <div className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-h2">
            <Camera className="h-5 w-5 text-navy" aria-hidden="true" />
            Scan Waybill QR Code
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-slate">
            Point your camera at the QR code printed on the paper waybill receipt, or upload a photo of it.
          </DialogDescription>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-gold-line bg-black/90">
          <div id={readerElementId} className="min-h-[240px] w-full" />
        </div>

        {cameraState === 'starting' && (
          <p className="mt-2 text-center text-xs text-slate" role="status">
            Starting camera…
          </p>
        )}

        {errorMessage && (
          <p className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-heading" role="alert">
            {errorMessage}
          </p>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleFileUpload(e)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload QR Image
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
