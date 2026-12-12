// Saves text as a file in the browser, for example a CSV report.
export function downloadTextFile(filename: string, text: string, mimeType = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
